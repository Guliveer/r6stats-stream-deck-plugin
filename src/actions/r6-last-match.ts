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

import type { StatsApiClient } from "../api/client";
import { apiErrorLogMessage, isStatsApiError } from "../api/errors";
import { buildKeySvg, toImageDataUrl } from "../render/key-image";
import { buildMatchKeyView } from "../render/match-view";
import { KeyAnimator } from "../render/animation";
import { planTransition } from "../render/motion";
import { nextScrollPhase, scrollFrame, scrollable } from "../render/scroll";
import type { KeyView } from "../render/view";
import { DEFAULT_MATCH_SETTINGS, normalizeMatchSettings } from "../settings/match-settings";
import type { LastMatchSettings, NormalizedMatchSettings } from "../settings/match-settings";
import {
	effectiveRefreshSeconds,
	effectiveTarget,
	normalizeGlobalSettings,
	systemTimeZone,
} from "../settings/normalize";
import {
	DEFAULT_GLOBAL_SETTINGS,
	gaugePresetFor,
	MAX_REFRESH_SECONDS,
	type GlobalSettings,
	type MetricId,
	type NormalizedGlobalSettings,
} from "../settings/types";
import type { MetricBounds } from "../statistics/extremes";
import { MATCH_FIELD_METRICS, summarizeMatch, type MatchSummary } from "../statistics/last-match";
import { buildMatchUrl } from "../statistics/profile-links";
import type { StatisticsService } from "../statistics/service";
import { clearSharedCacheTtl, createSharedService, setSharedCacheTtl, sharedClient } from "../shared";
import { LAST_MATCH_UUID } from "./ids";
import { parsePiRequest } from "./pi-messages";
import { handleCommonPiRequest, respondPiError, respondToInspector } from "./pi-common";

interface MatchRuntime {
	action: KeyAction<LastMatchSettings>;
	settings: NormalizedMatchSettings;
	timer: ReturnType<typeof setTimeout> | undefined;
	cycleTimer: ReturnType<typeof setTimeout> | undefined;
	lastImage: string | undefined;
	busy: boolean;
	pending: boolean;
	generation: number;
	fieldIndex: number;
	summary?: MatchSummary;
	/** Gauge ends per statistic, so rotating fields needs no further request. */
	bounds?: Partial<Record<MetricId, MetricBounds>>;
	/** Marquee animation for text that does not fit the key. */
	scrollTimer: ReturnType<typeof setInterval> | undefined;
	scrollPhase: number;
	/** Set when the key disappeared; late async results must not paint or animate. */
	disposed?: boolean;
	/** One flipbook at a time for this key. */
	animator: KeyAnimator;
	/** View currently on the key; animations start from what the user can see. */
	displayed?: KeyView;
}

interface RenderOutcome {
	ok: boolean;
	retryAfterSeconds?: number;
}

export interface R6LastMatchActionOptions {
	client?: StatsApiClient;
	service?: StatisticsService;
}

/** One key per last-match metric: shows a field of the most recent match (K/D/A, RP change, score, …). */
@action({ UUID: LAST_MATCH_UUID })
export class R6LastMatchAction extends SingletonAction<LastMatchSettings> {
	private readonly client: StatsApiClient;
	private readonly service: StatisticsService;
	private readonly runtimes = new Map<string, MatchRuntime>();
	private globals: NormalizedGlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
	private globalsLoaded = false;

	constructor(options: R6LastMatchActionOptions = {}) {
		super();
		this.client = options.client ?? sharedClient;
		this.service = options.service ?? createSharedService();
	}

	override async onWillAppear(ev: WillAppearEvent<LastMatchSettings>): Promise<void> {
		if (!ev.action.isKey()) return;
		this.runtimes.get(ev.action.id)?.animator.cancel();
		this.stopTimers(ev.action.id);
		this.runtimes.set(ev.action.id, {
			action: ev.action,
			settings: normalizeMatchSettings(ev.payload.settings),
			timer: undefined,
			cycleTimer: undefined,
			lastImage: undefined,
			busy: false,
			pending: false,
			generation: 0,
			fieldIndex: 0,
			scrollTimer: undefined,
			scrollPhase: 0,
			animator: new KeyAnimator(),
		});
		try {
			await this.ensureGlobals();
		} catch {
			// The key still renders its "set up" state.
		}
		this.syncCacheTtl();
		await this.runAndSchedule(ev.action.id, true);
	}

	override onWillDisappear(ev: WillDisappearEvent<LastMatchSettings>): void {
		const runtime = this.runtimes.get(ev.action.id);
		if (runtime) runtime.disposed = true;
		runtime?.animator.cancel();
		this.stopTimers(ev.action.id);
		this.runtimes.delete(ev.action.id);
		this.syncCacheTtl();
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<LastMatchSettings>): Promise<void> {
		const runtime = this.runtimes.get(ev.action.id);
		if (!runtime) return;
		runtime.settings = normalizeMatchSettings(ev.payload.settings);
		runtime.fieldIndex = 0;
		runtime.generation += 1;
		this.syncCacheTtl();
		await this.runAndSchedule(ev.action.id, true);
	}

	override async onKeyDown(ev: KeyDownEvent<LastMatchSettings>): Promise<void> {
		const id = ev.action.id;
		const runtime = this.runtimes.get(id);
		if (!runtime) return;

		// A press can refresh, open the shown match, or step the field. Matching
		// the match takes priority, then the on-press setting decides the rest.
		const onPress = runtime.settings.onPress;
		const matchUrl = buildMatchUrl(onPress, runtime.summary?.match.id);
		if (matchUrl) {
			try {
				await streamDeck.system.openUrl(matchUrl);
			} catch (error) {
				streamDeck.logger.warn(`Could not open the match page: ${error instanceof Error ? error.message : "unknown"}`);
			}
			return;
		}

		if (onPress === "step") {
			if (runtime.settings.fields.length > 1) {
				runtime.fieldIndex += 1;
				if (runtime.summary) {
					await this.show(runtime, this.viewFor(runtime));
					this.scheduleCycle(id);
					return;
				}
			}
		}

		const target = effectiveTarget(this.globals, runtime.settings);
		if (target.profileId) this.service.invalidateProfile(target.profileId);
		const outcome = await this.renderKey(id, true);
		if (!outcome.ok) await ev.action.showAlert();
		this.schedule(id, outcome.retryAfterSeconds);
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, LastMatchSettings>): Promise<void> {
		const request = parsePiRequest(ev.payload);
		if (!request) return;
		try {
			const handled = await handleCommonPiRequest(request, {
				service: this.service,
				client: this.client,
				globals: () => this.globals,
				reloadGlobals: () => this.ensureGlobals(true),
				applyGlobals: (raw) => this.applyGlobals(raw),
				refreshAll: () => this.refreshAll(),
				respond: respondToInspector,
			});
			if (handled) return;
			if (request.event === "refresh") {
				const outcome = await this.renderKey(ev.action.id, true);
				this.schedule(ev.action.id, outcome.retryAfterSeconds);
			}
		} catch (error) {
			respondPiError(request, error, "Last match");
		}
	}

	async onGlobalSettingsChanged(settings: GlobalSettings): Promise<void> {
		this.applyGlobals(settings);
		await this.refreshAll();
	}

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
		if (intervals.length === 0) {
			clearSharedCacheTtl("last-match");
			return;
		}
		setSharedCacheTtl("last-match", Math.min(...intervals) * 1000);
	}

	private stopTimers(id: string): void {
		const runtime = this.runtimes.get(id);
		if (runtime?.timer) {
			clearTimeout(runtime.timer);
			runtime.timer = undefined;
		}
		if (runtime?.cycleTimer) {
			clearTimeout(runtime.cycleTimer);
			runtime.cycleTimer = undefined;
		}
		if (runtime) this.stopScroll(runtime);
	}

	private schedule(id: string, retryAfterSeconds?: number): void {
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		if (runtime.timer) {
			clearTimeout(runtime.timer);
			runtime.timer = undefined;
		}
		const interval = effectiveRefreshSeconds(runtime.settings.refreshInterval, this.globals);
		const delaySeconds =
			retryAfterSeconds !== undefined && retryAfterSeconds > 0
				? Math.min(retryAfterSeconds, MAX_REFRESH_SECONDS)
				: interval;
		runtime.timer = setTimeout(
			() => {
				runtime.timer = undefined;
				void this.runAndSchedule(id, false);
			},
			Math.max(1, delaySeconds) * 1000,
		);
		runtime.timer.unref?.();
	}

	private scheduleCycle(id: string): void {
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		if (runtime.cycleTimer) {
			clearTimeout(runtime.cycleTimer);
			runtime.cycleTimer = undefined;
		}
		if (!runtime.settings.autoCycle || runtime.settings.fields.length < 2) return;
		runtime.cycleTimer = setTimeout(() => {
			runtime.cycleTimer = undefined;
			runtime.fieldIndex += 1;
			if (runtime.summary) {
				void this.show(runtime, this.viewFor(runtime));
			}
			this.scheduleCycle(id);
		}, runtime.settings.cycleSeconds * 1000);
		runtime.cycleTimer.unref?.();
	}

	private viewFor(runtime: MatchRuntime): KeyView {
		const summary = runtime.summary;
		if (!summary) {
			return {
				label: "LAST MATCH",
				value: "—",
				caption: "No matches",
				period: "",
				tone: "muted",
				style: "label-value",
				backgroundColor: runtime.settings.backgroundColor,
			};
		}
		const fields = runtime.settings.fields;
		const field = fields[runtime.fieldIndex % fields.length] ?? fields[0] ?? "kda";
		const metric = MATCH_FIELD_METRICS[field];
		return buildMatchKeyView({
			summary,
			field,
			settings: runtime.settings,
			bounds: metric ? (runtime.bounds?.[metric] ?? null) : null,
		});
	}

	/**
	 * Gauge ends for the numeric fields of this key, and only when it draws rings.
	 * The range's match history is shared between the fields through the service
	 * cache, so a ring costs one history paging run, not one per field.
	 */
	private async loadGaugeBounds(
		profileId: string,
		settings: NormalizedMatchSettings,
	): Promise<Partial<Record<MetricId, MetricBounds>>> {
		if (settings.displayStyle !== "gauge") return {};
		const range = gaugePresetFor(settings);
		if (!range) return {};

		const metrics = new Set<MetricId>();
		for (const field of settings.fields) {
			const metric = MATCH_FIELD_METRICS[field];
			if (metric) metrics.add(metric);
		}
		if (metrics.size === 0) return {};

		const timezone = systemTimeZone();
		const bounds: Partial<Record<MetricId, MetricBounds>> = {};
		try {
			const entries = await Promise.all(
				[...metrics].map(
					async (metric) =>
						[
							metric,
							await this.service.getMetricBounds(profileId, metric, settings.playlist, range, timezone),
						] as const,
				),
			);
			for (const [metric, value] of entries) if (value) bounds[metric] = value;
		} catch (error) {
			// A missing range only costs the ring's ends; the value still paints.
			streamDeck.logger.debug(`Could not load the gauge range: ${error instanceof Error ? error.message : "unknown"}`);
		}
		return bounds;
	}

	private async runAndSchedule(id: string, showLoading: boolean): Promise<void> {
		const outcome = await this.renderKey(id, showLoading);
		this.schedule(id, outcome.retryAfterSeconds);
		this.scheduleCycle(id);
	}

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
				await this.show(runtime, {
					label: "LAST MATCH",
					value: "SET UP",
					caption: "Choose a player",
					period: "",
					tone: "warning",
					style: "label-value",
					backgroundColor: settings.backgroundColor,
				});
				runtime.summary = undefined;
				return { ok: false };
			}

			if (showLoading && runtime.lastImage === undefined) {
				await this.show(runtime, {
					label: "LAST MATCH",
					value: "…",
					caption: "Loading",
					period: "",
					tone: "muted",
					style: "label-value",
					backgroundColor: settings.backgroundColor,
				});
			}

			const [match, config] = await Promise.all([
				this.service.getLastMatch(target.profileId, settings.playlist),
				this.service.getConfig(),
			]);
			if (generation !== runtime.generation) return { ok: false };

			runtime.summary = match ? summarizeMatch(match, config) : undefined;
			runtime.bounds = await this.loadGaugeBounds(target.profileId, settings);
			if (generation !== runtime.generation) return { ok: false };
			await this.show(runtime, this.viewFor(runtime));
			return { ok: Boolean(match) };
		} catch (error) {
			if (generation !== runtime.generation) return { ok: false };
			const message = isStatsApiError(error) ? error.message : "Unexpected error.";
			streamDeck.logger.warn(`Last match refresh failed: ${apiErrorLogMessage(error)}`);
			await this.show(runtime, {
				label: "LAST MATCH",
				value: "ERROR",
				caption: "Press to retry",
				period: "",
				tone: "error",
				style: "label-value",
				backgroundColor: settings.backgroundColor,
			});
			const retry = isStatsApiError(error) && error.kind === "rate_limited" ? error.retryAfterSeconds : undefined;
			return retry === undefined ? { ok: false } : { ok: false, retryAfterSeconds: retry };
		} finally {
			runtime.busy = false;
			if (runtime.pending && !runtime.disposed) {
				runtime.pending = false;
				void this.runAndSchedule(id, false);
			}
		}
	}

	private async show(runtime: MatchRuntime, view: KeyView): Promise<void> {
		if (runtime.disposed) return;
		const plan = planTransition(runtime.displayed, view, this.globals.animationMode, runtime.action.id);
		if (!plan) {
			runtime.animator.cancel();
			runtime.displayed = view;
			await this.paint(runtime, view);
			return;
		}
		runtime.animator.play(plan, (frame, index) => {
			if (runtime.disposed) return;
			runtime.displayed = frame;
			void this.paint(runtime, frame, index === plan.frames.length - 1);
		});
	}

	private async paint(runtime: MatchRuntime, view: KeyView, finish = true): Promise<void> {
		if (runtime.disposed) return;
		this.stopScroll(runtime);
		const image = toImageDataUrl(buildKeySvg(view));
		if (image !== runtime.lastImage) {
			try {
				await runtime.action.setImage(image);
				runtime.lastImage = image;
			} catch (error) {
				streamDeck.logger.debug(`Could not set key image: ${error instanceof Error ? error.message : "unknown"}`);
			}
		}
		if (finish && scrollable(view)) this.startScroll(runtime, view);
	}

	private startScroll(runtime: MatchRuntime, view: KeyView): void {
		if (runtime.disposed) return;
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

	private stopScroll(runtime: MatchRuntime): void {
		if (!runtime.scrollTimer) return;
		clearInterval(runtime.scrollTimer);
		runtime.scrollTimer = undefined;
	}
}

/** Defaults exposed for the property inspector preview. */
export const LAST_MATCH_DEFAULTS = DEFAULT_MATCH_SETTINGS;
