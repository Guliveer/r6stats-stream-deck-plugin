import streamDeck, {
	action,
	SingletonAction,
	type DidReceiveSettingsEvent,
	type NeoInfobarAction,
	type SendToPluginEvent,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";

import type { StatsApiClient } from "../api/client";
import { describeApiError, isStatsApiError } from "../api/errors";
import { buildRankPresentation, formatStatLine, type RankPresentation } from "../render/rank-feedback";
import { ensureInfobarLayout } from "../render/infobar-layout";
import { DEFAULT_RANK_SETTINGS, normalizeRankSettings } from "../settings/rank-settings";
import type { InfobarStatContent, NormalizedRankSettings, RankInfobarSettings } from "../settings/rank-settings";
import {
	effectiveRefreshSeconds,
	effectiveTarget,
	normalizeGlobalSettings,
	systemTimeZone,
} from "../settings/normalize";
import {
	DEFAULT_GLOBAL_SETTINGS,
	MAX_REFRESH_SECONDS,
	type GlobalSettings,
	type NormalizedGlobalSettings,
	type PlaylistFilter,
} from "../settings/types";
import type { StatisticsService } from "../statistics/service";
import { rankRotation, type CurrentRank, type RankBoard } from "../statistics/ranks";
import { clearSharedCacheTtl, createSharedService, setSharedCacheTtl, sharedClient } from "../shared";
import { RANK_INFOBAR_UUID } from "./ids";
import { parsePiRequest } from "./pi-messages";
import { handleCommonPiRequest, respondPiError, respondToInspector } from "./pi-common";

/** One face on the bar: a board's rank and the one statistic line shown under it. */
interface InfobarSlide {
	rank: CurrentRank;
	stats: Partial<Record<InfobarStatContent, string>>;
	/** The statistic on the bottom line; absent when none is ticked. */
	stat?: InfobarStatContent;
}

/** Ranked board the bank of a slide belongs to, as a playlist filter. */
const BOARD_PLAYLISTS: Record<RankBoard, PlaylistFilter> = {
	flex: "ranked",
	solo: "ranked-solo",
	legend: "legend-division",
};

/** Statistic lines ticked for the bottom line. */
function configuredStats(settings: NormalizedRankSettings): InfobarStatContent[] {
	return settings.stats;
}

interface RankRuntime {
	action: NeoInfobarAction<RankInfobarSettings>;
	settings: NormalizedRankSettings;
	timer: ReturnType<typeof setTimeout> | undefined;
	/** Interval that flips between the ranked boards and the ticked statistic lines. */
	rotationTimer: ReturnType<typeof setInterval> | undefined;
	/** Faces the bar rotates through, and the one on the bar now. */
	rotatingSlides: InfobarSlide[] | undefined;
	rotatingIndex: number;
	layout: string | undefined;
	lastFeedback: string | undefined;
	busy: boolean;
	pending: boolean;
	generation: number;
	rank?: CurrentRank;
	/** Set when the info bar disappeared; late async results must not paint. */
	disposed?: boolean;
}

interface RenderOutcome {
	ok: boolean;
	retryAfterSeconds?: number;
}

export interface R6RankInfobarActionOptions {
	client?: StatsApiClient;
	service?: StatisticsService;
}

/**
 * Display-only action for the Stream Deck Neo info bar: renders the current-season
 * rank, its artwork and rank points, with the user's colours, toggles and text
 * position.
 */
@action({ UUID: RANK_INFOBAR_UUID })
export class R6RankInfobarAction extends SingletonAction<RankInfobarSettings> {
	private readonly client: StatsApiClient;
	private readonly service: StatisticsService;
	private readonly runtimes = new Map<string, RankRuntime>();
	private globals: NormalizedGlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
	private globalsLoaded = false;

	constructor(options: R6RankInfobarActionOptions = {}) {
		super();
		this.client = options.client ?? sharedClient;
		this.service = options.service ?? createSharedService();
	}

	override async onWillAppear(ev: WillAppearEvent<RankInfobarSettings>): Promise<void> {
		if (!ev.action.isNeoInfobar()) return;
		this.stopTimers(ev.action.id);
		this.runtimes.set(ev.action.id, {
			action: ev.action,
			settings: normalizeRankSettings(ev.payload.settings),
			timer: undefined,
			rotationTimer: undefined,
			rotatingSlides: undefined,
			rotatingIndex: 0,
			layout: undefined,
			lastFeedback: undefined,
			busy: false,
			pending: false,
			generation: 0,
		});

		try {
			await this.ensureGlobals();
		} catch {
			// Without global settings the info bar still renders its "set up" state.
		}
		this.syncCacheTtl();
		await this.runAndSchedule(ev.action.id, true);
	}

	override onWillDisappear(ev: WillDisappearEvent<RankInfobarSettings>): void {
		const runtime = this.runtimes.get(ev.action.id);
		if (runtime) runtime.disposed = true;
		this.stopTimers(ev.action.id);
		this.runtimes.delete(ev.action.id);
		this.syncCacheTtl();
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<RankInfobarSettings>): Promise<void> {
		const id = ev.action.id;
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		runtime.settings = normalizeRankSettings(ev.payload.settings);
		runtime.generation += 1;
		this.syncCacheTtl();
		await this.runAndSchedule(id, false);
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, RankInfobarSettings>): Promise<void> {
		const request = parsePiRequest(ev.payload);
		if (!request) return;

		try {
			if (
				await handleCommonPiRequest(request, {
					service: this.service,
					client: this.client,
					globals: () => this.globals,
					reloadGlobals: () => this.ensureGlobals(true),
					applyGlobals: (raw) => this.applyGlobals(raw),
					refreshAll: () => this.refreshAll(),
					respond: respondToInspector,
				})
			) {
				return;
			}
			if (request.event === "refresh") {
				const outcome = await this.renderInfobar(ev.action.id, true);
				this.schedule(ev.action.id, outcome.retryAfterSeconds);
			}
		} catch (error) {
			respondPiError(request, error, "Info bar");
		}
	}

	/** Called by the plugin entry point when global settings change in the UI. */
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
			clearSharedCacheTtl("rank-infobar");
			return;
		}
		setSharedCacheTtl("rank-infobar", Math.min(...intervals) * 1000);
	}

	private stopTimers(id: string): void {
		const runtime = this.runtimes.get(id);
		if (runtime?.timer) {
			clearTimeout(runtime.timer);
			runtime.timer = undefined;
		}
		if (runtime) this.stopRotation(runtime);
	}

	private stopRotation(runtime: RankRuntime): void {
		if (!runtime.rotationTimer) return;
		clearInterval(runtime.rotationTimer);
		runtime.rotationTimer = undefined;
	}

	/** Drops the rotating slides so a later repaint cannot reuse a stale board set. */
	private resetRotation(runtime: RankRuntime): void {
		this.stopRotation(runtime);
		runtime.rotatingSlides = undefined;
		runtime.rotatingIndex = 0;
	}

	/**
	 * The bar alternates its faces from data it already holds: Any Ranked has more
	 * than one board, and two or more ticked statistics give more than one face per
	 * board. A flip costs no request and happens every rotate beat.
	 */
	private startRotation(runtime: RankRuntime): void {
		this.stopRotation(runtime);
		const slides = runtime.rotatingSlides;
		if (!slides || slides.length < 2) return;
		runtime.rotationTimer = setInterval(() => {
			if (runtime.disposed || runtime.busy) return;
			runtime.rotatingIndex = (runtime.rotatingIndex + 1) % slides.length;
			const slide = slides[runtime.rotatingIndex];
			if (!slide) return;
			const statLine = slide.stat ? slide.stats[slide.stat] : undefined;
			void this.paint(
				runtime,
				buildRankPresentation({
					settings: runtime.settings,
					state: "ready",
					rank: slide.rank,
					...(statLine !== undefined ? { statLine } : {}),
					pluginAccent: this.globals.accentColor,
				}),
			);
		}, runtime.settings.rotateSeconds * 1000);
		runtime.rotationTimer.unref?.();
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

	private async runAndSchedule(id: string, showLoading: boolean): Promise<void> {
		const outcome = await this.renderInfobar(id, showLoading);
		this.schedule(id, outcome.retryAfterSeconds);
	}

	private async renderInfobar(id: string, showLoading: boolean): Promise<RenderOutcome> {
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
				this.resetRotation(runtime);
				await this.paint(
					runtime,
					buildRankPresentation({
						settings,
						state: "setup",
						pluginAccent: globals.accentColor,
					}),
				);
				return { ok: false };
			}

			if (showLoading && runtime.lastFeedback === undefined) {
				await this.paint(
					runtime,
					buildRankPresentation({ settings, state: "loading", pluginAccent: globals.accentColor }),
				);
			}

			// Any Ranked has no single board: every placed board is fetched and the bar
			// alternates them, starting with Flex. Other playlists have one board.
			let boards: { rank: CurrentRank; stats: Partial<Record<InfobarStatContent, string>> }[];
			if (settings.playlist === "any-ranked") {
				const ranks = rankRotation(
					await Promise.all([
						this.service.getCurrentRank(target.profileId, "ranked"),
						this.service.getCurrentRank(target.profileId, "ranked-solo"),
						this.service.getCurrentRank(target.profileId, "legend-division"),
					]),
				);
				boards = await Promise.all(
					ranks.map(async (rank) => ({
						rank,
						stats: await this.statsFor(target.profileId as string, BOARD_PLAYLISTS[rank.board ?? "flex"], settings),
					})),
				);
			} else {
				const rank = await this.service.getCurrentRank(target.profileId, settings.playlist);
				const stats = await this.statsFor(target.profileId, settings.playlist, settings);
				boards = [{ rank, stats }];
			}
			if (generation !== runtime.generation) return { ok: false };

			// Each ticked statistic gets its own face per board, so two or more cycle.
			const ticked = configuredStats(settings);
			const slides: InfobarSlide[] = [];
			for (const board of boards) {
				if (ticked.length === 0) {
					slides.push({ ...board });
					continue;
				}
				for (const stat of ticked) slides.push({ ...board, stat });
			}

			const first = slides[0];
			if (!first) return { ok: false };
			runtime.rotatingSlides = slides;
			runtime.rotatingIndex = 0;
			runtime.rank = first.rank;
			const statLine = first.stat ? first.stats[first.stat] : undefined;
			await this.paint(
				runtime,
				buildRankPresentation({
					settings,
					state: "ready",
					rank: first.rank,
					...(statLine !== undefined ? { statLine } : {}),
					pluginAccent: globals.accentColor,
				}),
			);
			this.startRotation(runtime);
			return { ok: true };
		} catch (error) {
			if (generation !== runtime.generation) return { ok: false };
			this.resetRotation(runtime);
			const message = isStatsApiError(error) ? describeApiError(error) : "Unexpected error.";
			await this.paint(
				runtime,
				buildRankPresentation({
					settings,
					state: "error",
					message,
					pluginAccent: globals.accentColor,
				}),
			);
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

	/**
	 * Evaluates the statistic lines configured on the bar for one board and period.
	 * With no statistic line configured this costs no request.
	 */
	private async statsFor(
		profileId: string,
		playlist: PlaylistFilter,
		settings: NormalizedRankSettings,
	): Promise<Partial<Record<InfobarStatContent, string>>> {
		const contents = configuredStats(settings);
		if (contents.length === 0) return {};
		const timezone = systemTimeZone();
		const responses = await Promise.all(
			contents.map((content) =>
				this.service.evaluate({
					profileId,
					metric: content,
					period: settings.periods[content],
					playlist,
					timezone,
				}),
			),
		);
		const stats: Partial<Record<InfobarStatContent, string>> = {};
		contents.forEach((content, index) => {
			stats[content] = formatStatLine(content, responses[index]?.result, settings.periods[content]);
		});
		return stats;
	}

	/** Skips the layout and feedback round trip when nothing visible changed. */
	private async paint(runtime: RankRuntime, presentation: RankPresentation): Promise<void> {
		if (runtime.disposed) return;
		const layout = ensureInfobarLayout(presentation.layout) ?? presentation.fallbackLayout;
		try {
			if (runtime.layout !== layout) {
				await runtime.action.setFeedbackLayout(layout);
				// Remember only successful calls so a failed one is retried.
				runtime.layout = layout;
				runtime.lastFeedback = undefined;
			}
			const payload = JSON.stringify(presentation.feedback);
			if (payload === runtime.lastFeedback) return;
			await runtime.action.setFeedback(presentation.feedback as never);
			runtime.lastFeedback = payload;
		} catch (error) {
			streamDeck.logger.debug(`Could not update the info bar: ${error instanceof Error ? error.message : "unknown"}`);
		}
	}

	private async searchProfiles(username: string, platform: string) {
		return this.service.searchProfiles(username, platform);
	}
}

/** Defaults exposed for the property inspector preview; keeps the module importable in tests. */
export const RANK_INFOBAR_DEFAULTS = DEFAULT_RANK_SETTINGS;
