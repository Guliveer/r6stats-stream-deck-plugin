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
import { buildRankPresentation, type RankPresentation } from "../render/rank-feedback";
import { ensureInfobarLayout } from "../render/infobar-layout";
import { cycleSeconds, DEFAULT_RANK_SETTINGS, normalizeRankSettings } from "../settings/rank-settings";
import type { NormalizedRankSettings, RankInfobarSettings } from "../settings/rank-settings";
import { effectiveRefreshSeconds, effectiveTarget, normalizeGlobalSettings } from "../settings/normalize";
import {
	DEFAULT_GLOBAL_SETTINGS,
	MAX_REFRESH_SECONDS,
	type GlobalSettings,
	type NormalizedGlobalSettings,
} from "../settings/types";
import { MATCH_FIELD_LABELS, matchLine, summarizeMatch, type MatchSummary } from "../statistics/last-match";
import type { StatisticsService } from "../statistics/service";
import type { CurrentRank } from "../statistics/ranks";
import { createSharedService, sharedClient } from "../shared";
import { RANK_INFOBAR_UUID } from "./ids";
import { parsePiRequest } from "./pi-messages";
import { handleCommonPiRequest, respondPiError, respondToInspector } from "./pi-common";

interface RankRuntime {
	action: NeoInfobarAction<RankInfobarSettings>;
	settings: NormalizedRankSettings;
	timer: ReturnType<typeof setTimeout> | undefined;
	cycleTimer: ReturnType<typeof setTimeout> | undefined;
	layout: string | undefined;
	lastFeedback: string | undefined;
	busy: boolean;
	pending: boolean;
	generation: number;
	/** Index of the field currently rotated into the match line. */
	matchIndex: number;
	/** Latest data, so rotation repaints without another request. */
	summary?: MatchSummary;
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
 * rank, its artwork and rank points, plus an optional last-match line, with the
 * user's colours, toggles and text position.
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
			cycleTimer: undefined,
			layout: undefined,
			lastFeedback: undefined,
			busy: false,
			pending: false,
			generation: 0,
			matchIndex: 0,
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
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<RankInfobarSettings>): Promise<void> {
		const id = ev.action.id;
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		runtime.settings = normalizeRankSettings(ev.payload.settings);
		runtime.matchIndex = 0;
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
		const shortest = intervals.length > 0 ? Math.min(...intervals) : effectiveRefreshSeconds(0, this.globals);
		this.service.setCacheTtlMs(shortest * 1000);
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

	/** Rotates the last-match field without refetching anything. */
	private scheduleCycle(id: string): void {
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		if (runtime.cycleTimer) {
			clearTimeout(runtime.cycleTimer);
			runtime.cycleTimer = undefined;
		}
		const { settings } = runtime;
		if (!settings.matchEnabled || !settings.matchCycle || settings.matchFields.length < 2) return;

		runtime.cycleTimer = setTimeout(
			() => {
				runtime.cycleTimer = undefined;
				void this.rotateMatch(id);
			},
			cycleSeconds(settings) * 1000,
		);
		runtime.cycleTimer.unref?.();
	}

	private async rotateMatch(id: string): Promise<void> {
		const runtime = this.runtimes.get(id);
		if (!runtime || !runtime.summary || !runtime.rank) {
			this.scheduleCycle(id);
			return;
		}
		runtime.matchIndex += 1;
		const presentation = buildRankPresentation({
			settings: runtime.settings,
			state: "ready",
			rank: runtime.rank,
			matchText: this.matchTextFor(runtime),
			pluginAccent: this.globals.accentColor,
		});
		await this.paint(runtime, presentation);
		this.scheduleCycle(id);
	}

	private matchTextFor(runtime: RankRuntime): string {
		const { settings } = runtime;
		if (!runtime.summary) return "No match data";
		const fields = settings.matchFields;
		if (settings.matchCycle && fields.length > 1) {
			const field = fields[runtime.matchIndex % fields.length] ?? fields[0];
			if (!field) return "No match data";
			return `${MATCH_FIELD_LABELS[field]} ${runtime.summary.values[field]}`;
		}
		return matchLine(runtime.summary, fields);
	}

	private async runAndSchedule(id: string, showLoading: boolean): Promise<void> {
		const outcome = await this.renderInfobar(id, showLoading);
		this.schedule(id, outcome.retryAfterSeconds);
		this.scheduleCycle(id);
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

			const rank = await this.service.getCurrentRank(target.profileId);
			if (generation !== runtime.generation) return { ok: false };

			let summary: MatchSummary | undefined;
			if (settings.matchEnabled) {
				try {
					const [match, config] = await Promise.all([
						this.service.getLastMatch(target.profileId, settings.matchPlaylist),
						this.service.getConfig(),
					]);
					if (match) summary = summarizeMatch(match, config);
				} catch {
					// A missing match only costs the second line.
				}
			}
			if (generation !== runtime.generation) return { ok: false };

			runtime.summary = summary;
			runtime.rank = rank;
			await this.paint(
				runtime,
				buildRankPresentation({
					settings,
					state: "ready",
					rank,
					matchText: settings.matchEnabled ? this.matchTextFor(runtime) : undefined,
					pluginAccent: globals.accentColor,
				}),
			);
			return { ok: true };
		} catch (error) {
			if (generation !== runtime.generation) return { ok: false };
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
