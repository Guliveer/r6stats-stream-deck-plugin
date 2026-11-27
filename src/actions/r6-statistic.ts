import streamDeck, {
	action,
	SingletonAction,
	type DidReceiveSettingsEvent,
	type KeyAction,
	type KeyDownEvent,
	type SendToPluginEvent,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";

import { StatsApiClient } from "../api/client";
import { isStatsApiError, type ApiErrorKind } from "../api/errors";
import type { RankEntity } from "../api/types";
import { bundledIconDataUri } from "../render/bundled-icons";
import { formatCount } from "../render/format";
import { toImageDataUrl, buildKeySvg } from "../render/key-image";
import { nextScrollPhase, scrollFrame, scrollable } from "../render/scroll";
import { buildKeyView, type KeyErrorInfo, type KeyView } from "../render/view";
import {
	effectiveRefreshSeconds,
	effectiveTarget,
	normalizeGlobalSettings,
	normalizeKeySettings,
	systemTimeZone,
} from "../settings/normalize";
import {
	DEFAULT_GLOBAL_SETTINGS,
	isGaugeMetric,
	type GlobalSettings,
	type KeySettings,
	type MetricId,
	type NormalizedGlobalSettings,
	type NormalizedKeySettings,
} from "../settings/types";
import { cycledSettings } from "../settings/cycle-settings";
import { rankDisplayName } from "../statistics/playlists";
import { rankIconRelativePath } from "../statistics/ranks";
import { StatisticsService } from "../statistics/service";
import { ACTION_UUID } from "./ids";
import { parsePiRequest, type PiResponse, type ProfileSearchResult } from "./pi-messages";

const RANK_METRICS: readonly MetricId[] = ["rank", "peak-rank"];
const UNRANKED_ARTWORK = "imgs/ranks/v7-unranked.webp";

function isRankMetric(metric: MetricId): boolean {
	return RANK_METRICS.includes(metric);
}

interface ActionRuntime {
	action: KeyAction<KeySettings>;
	settings: NormalizedKeySettings;
	timer: ReturnType<typeof setTimeout> | undefined;
	/** Last image sent to Stream Deck, used to skip redundant updates. */
	lastImage: string | undefined;
	/** Last title the plugin wrote; `undefined` means it never touched the title. */
	lastTitle: string | undefined;
	busy: boolean;
	pending: boolean;
	/** Bumped when settings change so stale in-flight results are discarded. */
	generation: number;
	/** Marquee animation for text that does not fit the key. */
	scrollTimer: ReturnType<typeof setInterval> | undefined;
	scrollPhase: number;
}

interface RenderOutcome {
	ok: boolean;
	retryAfterSeconds?: number;
}

/** Rank keys always carry both halves of the story: the rank and its RP. */
function rankTitle(display: string, points: number | null): string {
	return points === null ? display : `${display} · ${formatCount(points)} RP`;
}

export interface R6StatisticActionOptions {
	client?: StatsApiClient;
	service?: StatisticsService;
}

/**
 * One universal action: every instance ("key") has its own settings and timer, but
 * they all share one API client, one statistics service and one in-memory cache.
 */
@action({ UUID: ACTION_UUID })
export class R6StatisticAction extends SingletonAction<KeySettings> {
	private readonly client: StatsApiClient;
	private readonly service: StatisticsService;
	private readonly runtimes = new Map<string, ActionRuntime>();
	private globals: NormalizedGlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
	private globalsLoaded = false;

	constructor(options: R6StatisticActionOptions = {}) {
		super();
		this.client = options.client ?? new StatsApiClient();
		this.service = options.service ?? new StatisticsService(this.client);
	}

	override async onWillAppear(ev: WillAppearEvent<KeySettings>): Promise<void> {
		if (!ev.action.isKey()) return;
		this.stopTimer(ev.action.id);
		this.runtimes.set(ev.action.id, {
			action: ev.action,
			settings: normalizeKeySettings(ev.payload.settings),
			timer: undefined,
			lastImage: undefined,
			lastTitle: undefined,
			busy: false,
			pending: false,
			generation: 0,
			scrollTimer: undefined,
			scrollPhase: 0,
		});

		try {
			await this.ensureGlobals();
		} catch {
			// Without global settings the key still renders its "not configured" state.
		}
		this.syncCacheTtl();
		await this.runAndSchedule(ev.action.id, true);
	}

	override onWillDisappear(ev: WillDisappearEvent<KeySettings>): void {
		this.stopTimer(ev.action.id);
		this.runtimes.delete(ev.action.id);
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<KeySettings>): Promise<void> {
		const id = ev.action.id;
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		runtime.settings = normalizeKeySettings(ev.payload.settings);
		runtime.generation += 1;
		this.syncCacheTtl();
		await this.runAndSchedule(id, true);
	}

	override async onKeyDown(ev: KeyDownEvent<KeySettings>): Promise<void> {
		const id = ev.action.id;
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		// Optional press-to-cycle: advance the selected settings instead of refreshing.
		const fields = runtime.settings.cycleFields;
		if (runtime.settings.pressCycle && fields.length > 0) {
			const patch = cycledSettings(runtime.settings, fields);
			runtime.settings = normalizeKeySettings({ ...runtime.settings, ...patch });
			runtime.generation += 1;
			try {
				await ev.action.setSettings(runtime.settings);
			} catch {
				// The in-memory settings still drive this repaint.
			}
			await this.runAndSchedule(id, false);
			return;
		}

		const target = effectiveTarget(this.globals, runtime.settings);
		if (target.profileId) this.service.invalidateProfile(target.profileId);
		const outcome = await this.renderKey(id, true);
		if (!outcome.ok) await ev.action.showAlert();
		this.schedule(id, outcome.retryAfterSeconds);
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, KeySettings>): Promise<void> {
		const request = parsePiRequest(ev.payload);
		if (!request) return;

		try {
			switch (request.event) {
				case "context": {
					const globals = await this.ensureGlobals(true);
					const platforms = await this.loadPlatformOptions();
					this.respond({
						event: "context",
						requestId: request.requestId,
						platform: globals.platform,
						profileId: globals.profileId ?? null,
						profileName: globals.profileName ?? null,
						refreshInterval: globals.refreshInterval,
						platforms,
						accentColor: globals.accentColor,
					});
					return;
				}

				case "search-profiles": {
					const results = await this.searchProfiles(request.username, request.platform);
					this.respond({ event: "profiles", requestId: request.requestId, results });
					return;
				}

				case "validate": {
					const globals = await this.ensureGlobals(true);
					const validation = await this.service.validateConfiguration(globals);
					this.respond({ event: "validation", requestId: request.requestId, ...validation });
					if (validation.status === "ok") {
						await this.refreshAll();
					}
					return;
				}

				case "refresh": {
					const outcome = await this.renderKey(ev.action.id, true);
					if (!outcome.ok) {
						this.respond({ event: "error", message: "Refresh failed. Check the key for details." });
					}
					this.schedule(ev.action.id, outcome.retryAfterSeconds);
					return;
				}
			}
		} catch (error) {
			const kind = isStatsApiError(error) ? error.kind : "unknown";
			const message = isStatsApiError(error) ? error.message : "Unexpected error.";
			streamDeck.logger.warn(`Property inspector request failed: ${message}`);
			this.respond({ event: "error", requestId: request.requestId, message, kind });
		}
	}

	/** Called by the plugin entry point when global settings change in the UI. */
	async onGlobalSettingsChanged(settings: GlobalSettings): Promise<void> {
		this.applyGlobals(settings);
		await this.refreshAll();
	}

	/** Re-renders every visible key, e.g. after global settings changed. */
	async refreshAll(): Promise<void> {
		this.syncCacheTtl();
		await Promise.all([...this.runtimes.keys()].map((id) => this.runAndSchedule(id, false)));
	}

	private async ensureGlobals(force = false): Promise<NormalizedGlobalSettings> {
		if (this.globalsLoaded && !force) return this.globals;
		const raw = await streamDeck.settings.getGlobalSettings<GlobalSettings>();
		this.applyGlobals(raw);
		return this.globals;
	}

	private applyGlobals(raw: GlobalSettings): void {
		this.globals = normalizeGlobalSettings(raw);
		this.globalsLoaded = true;
		for (const runtime of this.runtimes.values()) runtime.generation += 1;
		this.syncCacheTtl();
	}

	private syncCacheTtl(): void {
		const intervals = [...this.runtimes.values()].map((runtime) =>
			effectiveRefreshSeconds(runtime.settings.refreshInterval, this.globals),
		);
		const shortest = intervals.length > 0 ? Math.min(...intervals) : effectiveRefreshSeconds(0, this.globals);
		this.service.setCacheTtlMs(shortest * 1000);
	}

	private stopTimer(id: string): void {
		const runtime = this.runtimes.get(id);
		if (runtime?.timer) {
			clearTimeout(runtime.timer);
			runtime.timer = undefined;
		}
		if (runtime) this.stopScroll(runtime);
	}

	private schedule(id: string, retryAfterSeconds?: number): void {
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		this.stopTimer(id);

		const interval = effectiveRefreshSeconds(runtime.settings.refreshInterval, this.globals);
		// A rate-limited key waits for the announced window instead of hammering the API.
		const delaySeconds =
			retryAfterSeconds !== undefined && retryAfterSeconds > 0 ? Math.min(retryAfterSeconds, 120) : interval;

		runtime.timer = setTimeout(
			() => {
				runtime.timer = undefined;
				void this.runAndSchedule(id, false);
			},
			Math.max(1, delaySeconds) * 1000,
		);
		runtime.timer.unref?.();
	}

	private async runAndSchedule(id: string, showLoading: boolean): Promise<void> {
		const outcome = await this.renderKey(id, showLoading);
		this.schedule(id, outcome.retryAfterSeconds);
	}

	/**
	 * Produces and paints the key's current view. Concurrent calls are coalesced:
	 * while one render is in flight a second request only marks the runtime dirty.
	 */
	private async renderKey(id: string, showLoading: boolean): Promise<RenderOutcome> {
		const runtime = this.runtimes.get(id);
		if (!runtime) return { ok: false };
		if (runtime.busy) {
			runtime.pending = true;
			return { ok: false };
		}

		runtime.busy = true;
		const generation = runtime.generation;
		const settings = runtime.settings;
		const globals = this.globals;
		const target = effectiveTarget(globals, settings);

		try {
			if (!target.profileId) {
				await this.clearTitle(runtime);
				await this.paint(runtime, buildKeyView({ profileSelected: false, settings, loading: false }));
				return { ok: false };
			}

			// A loading view is only useful before the key has shown anything; repainting
			// it on every refresh would flash the key and defeat the change check below.
			if (showLoading && runtime.lastImage === undefined) {
				await this.paint(runtime, buildKeyView({ profileSelected: true, settings, loading: true }));
			}

			// Rank metrics do not go through the statistics service: they read the
			// profile's season record and paint the badge instead of an SVG metric.
			if (isRankMetric(settings.metric)) {
				await this.renderRank(runtime, settings.metric, target.profileId, generation);
				return { ok: true };
			}

			// Any other metric owns the key image only: a rank title would go stale.
			await this.clearTitle(runtime);

			const response = await this.service.evaluate({
				profileId: target.profileId,
				metric: settings.metric,
				period: settings.period,
				playlist: settings.playlist,
				timezone: systemTimeZone(),
				...(settings.displayStyle === "gauge" && isGaugeMetric(settings.metric) && settings.gaugeRange !== "manual"
					? { boundsRange: settings.gaugeRange }
					: {}),
			});

			if (generation !== runtime.generation) return { ok: false };

			await this.paint(
				runtime,
				buildKeyView({
					profileSelected: true,
					settings,
					loading: false,
					metricResult: response.result,
					bounds: response.bounds ?? null,
				}),
			);
			return { ok: response.result.ok };
		} catch (error) {
			if (generation !== runtime.generation) return { ok: false };
			const info = toKeyError(error);
			await this.clearTitle(runtime);
			await this.paint(runtime, buildKeyView({ profileSelected: true, settings, loading: false, error: info }));
			const retry =
				info.kind === "rate_limited" && info.retryAfterSeconds !== undefined ? info.retryAfterSeconds : undefined;
			return retry === undefined ? { ok: false } : { ok: false, retryAfterSeconds: retry };
		} finally {
			runtime.busy = false;
			if (runtime.pending) {
				runtime.pending = false;
				void this.runAndSchedule(id, false);
			}
		}
	}

	/**
	 * Rank metric: the key shows the bundled badge (falling back to an SVG view),
	 * and the key's Title carries the rank name or its RP, as the user chose.
	 */
	private async renderRank(
		runtime: ActionRuntime,
		metric: MetricId,
		profileId: string,
		generation: number,
	): Promise<void> {
		const settings = runtime.settings;
		const peak = metric === "peak-rank";
		const rank = peak ? await this.service.getPeakRank(profileId) : await this.service.getCurrentRank(profileId);
		if (generation !== runtime.generation) return;

		const artwork = bundledIconDataUri(rankIconRelativePath(rank.slug) ?? UNRANKED_ARTWORK);
		if (artwork) {
			this.stopScroll(runtime);
			if (runtime.lastImage !== artwork) {
				runtime.lastImage = artwork;
				try {
					await runtime.action.setImage(artwork);
				} catch (error) {
					streamDeck.logger.debug(
						`Could not set the rank artwork: ${error instanceof Error ? error.message : "unknown"}`,
					);
				}
			}
		} else {
			await this.paint(runtime, {
				label: peak ? "PEAK RANK" : "CURRENT RANK",
				value: rank.display,
				caption: rank.points === null ? "THIS SEASON" : `${formatCount(rank.points)} RP`,
				period: "",
				tone: rank.slug ? "default" : "muted",
				style: settings.displayStyle,
				backgroundColor: settings.backgroundColor,
			});
		}

		await this.paintTitle(runtime, rankTitle(rank.display, rank.points));
	}

	/** Writes the key title only when it changes; the plugin overrides this field. */
	private async paintTitle(runtime: ActionRuntime, title: string): Promise<void> {
		if (runtime.lastTitle === title) return;
		runtime.lastTitle = title;
		try {
			await runtime.action.setTitle(title);
		} catch (error) {
			streamDeck.logger.debug(`Could not set the key title: ${error instanceof Error ? error.message : "unknown"}`);
		}
	}

	/** Removes a title the plugin wrote earlier; keys it never touched stay untouched. */
	private async clearTitle(runtime: ActionRuntime): Promise<void> {
		if (runtime.lastTitle === undefined) return;
		await this.paintTitle(runtime, "");
	}

	/**
	 * Skips the image update when the rendered SVG is identical to the last one and
	 * starts the marquee when some text is wider than its area.
	 */
	private async paint(runtime: ActionRuntime, view: KeyView): Promise<void> {
		this.stopScroll(runtime);
		const image = toImageDataUrl(buildKeySvg(view));
		if (image !== runtime.lastImage) {
			runtime.lastImage = image;
			try {
				await runtime.action.setImage(image);
			} catch (error) {
				streamDeck.logger.debug(`Could not set key image: ${error instanceof Error ? error.message : "unknown"}`);
			}
		}
		if (scrollable(view)) this.startScroll(runtime, view);
	}

	/** Paints successive marquee frames until the next full repaint stops it. */
	private startScroll(runtime: ActionRuntime, view: KeyView): void {
		runtime.scrollPhase = 0;
		runtime.scrollTimer = setInterval(() => {
			runtime.scrollPhase = nextScrollPhase(runtime.scrollPhase);
			const image = scrollFrame(view, runtime.scrollPhase);
			if (image === runtime.lastImage) return;
			runtime.lastImage = image;
			void runtime.action.setImage(image).catch((error: unknown) => {
				streamDeck.logger.debug(`Could not set key image: ${error instanceof Error ? error.message : "unknown"}`);
			});
		}, 120);
		runtime.scrollTimer.unref?.();
	}

	private stopScroll(runtime: ActionRuntime): void {
		if (!runtime.scrollTimer) return;
		clearInterval(runtime.scrollTimer);
		runtime.scrollTimer = undefined;
	}

	private async searchProfiles(username: string, platform: string): Promise<ProfileSearchResult[]> {
		const profiles = await this.service.searchProfiles(username, platform);
		let ranks: Record<string, RankEntity> | undefined;
		try {
			ranks = (await this.service.getConfig()).ranks;
		} catch {
			// A missing config only costs the rank label in the search list.
		}
		return profiles.map((entry) => ({
			id: entry.profile.id,
			username: entry.profile.username,
			platform: entry.profile.platform,
			level: entry.profile.level,
			rank: rankDisplayName(ranks, entry.profile.ranked_season_record?.rank) ?? null,
		}));
	}

	private async loadPlatformOptions(): Promise<Array<{ slug: string; display: string }>> {
		try {
			const config = await this.service.getConfig();
			return Object.values(config.platforms).map((platform) => ({
				slug: platform.slug,
				display: platform.display,
			}));
		} catch {
			// The list is a convenience; the profile search still works without it.
			return [
				{ slug: "pc", display: "PC" },
				{ slug: "playstation", display: "PlayStation" },
				{ slug: "xbox", display: "Xbox" },
			];
		}
	}

	private respond(payload: PiResponse): void {
		void streamDeck.ui.sendToPropertyInspector(payload as unknown as JsonValue).catch(() => {
			// No property inspector is open; nothing to deliver.
		});
	}
}

function toKeyError(error: unknown): KeyErrorInfo {
	if (isStatsApiError(error)) {
		const kind: ApiErrorKind = error.kind;
		return error.retryAfterSeconds === undefined ? { kind } : { kind, retryAfterSeconds: error.retryAfterSeconds };
	}
	return { kind: "unknown" };
}
