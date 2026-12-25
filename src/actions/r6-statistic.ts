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
import { apiErrorLogMessage, isStatsApiError, type ApiErrorKind } from "../api/errors";
import { bundledIconDataUri } from "../render/bundled-icons";
import { formatCount } from "../render/format";
import { toImageDataUrl, buildKeySvg } from "../render/key-image";
import { KeyAnimator } from "../render/animation";
import { planTransition } from "../render/motion";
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
	gaugePresetFor,
	isGaugeMetric,
	MAX_REFRESH_SECONDS,
	METRIC_LABELS,
	PERIOD_LABELS,
	PLAYLIST_CAPTIONS,
	type GaugePreset,
	type GlobalSettings,
	type KeySettings,
	type MetricId,
	type NormalizedGlobalSettings,
	type NormalizedKeySettings,
	type PlaylistFilter,
} from "../settings/types";
import { cycledSettings } from "../settings/cycle-settings";
import {
	rankIconRelativePath,
	rankRotation,
	type CurrentRank,
	type PeakRank,
	type RankBoard,
} from "../statistics/ranks";
import type { MetricResponse, StatisticsService } from "../statistics/service";
import { clearSharedCacheTtl, createSharedService, setSharedCacheTtl, sharedClient } from "../shared";
import { ACTION_UUID } from "./ids";
import { handleCommonPiRequest, respondPiError, respondToInspector } from "./pi-common";
import { parsePiRequest } from "./pi-messages";

const RANK_METRICS: readonly MetricId[] = ["rank", "peak-rank"];
/** Season points of the same records the rank badges read, shown as plain numbers. */
const RP_METRICS: readonly MetricId[] = ["current-rp", "peak-rp"];
const UNRANKED_ARTWORK = "imgs/ranks/v7-unranked.webp";

/** Short board names used as the caption of a rotating value. */
const BOARD_CAPTIONS: Record<RankBoard, string> = { flex: "FLEX", solo: "SOLO/DUO", legend: "LEGEND" };
/** Even shorter names for the gauge ring's corner, where the caption line is gone. */
const BOARD_CORNERS: Record<RankBoard, string> = { flex: "FLEX", solo: "S/D", legend: "LEGEND" };

/** Boards an Any Ranked key cycles through, in the order it shows them. */
const RANKED_BOARDS: readonly PlaylistFilter[] = ["ranked", "ranked-solo", "legend-division"];

/** Board a playlist filter reads, used to label a rotating statistic by its ladder. */
const PLAYLIST_BOARDS: Partial<Record<PlaylistFilter, RankBoard>> = {
	ranked: "flex",
	"ranked-solo": "solo",
	"legend-division": "legend",
};

function isRankMetric(metric: MetricId): boolean {
	return RANK_METRICS.includes(metric);
}

function isRpMetric(metric: MetricId): boolean {
	return RP_METRICS.includes(metric);
}

function isPeakMetric(metric: MetricId): boolean {
	return metric === "peak-rank" || metric === "peak-rp";
}

/** One board's face while Any Ranked flips a rank or RP key. */
interface RankSlide {
	board: RankBoard | undefined;
	slug: string | undefined;
	display: string;
	points: number | null;
}

function currentSlide(rank: CurrentRank): RankSlide {
	return { board: rank.board, slug: rank.slug, display: rank.display, points: rank.points };
}

function peakSlide(rank: PeakRank): RankSlide {
	return { board: rank.board, slug: rank.slug, display: rank.display, points: rank.points };
}

/** One face of an Any Ranked key: a board's rank record, or a board's statistic value. */
type RotationSlide = { kind: "rank"; slide: RankSlide } | { kind: "metric"; view: KeyView };

/** Caption under an RP number: on Any Ranked the board it came from, else the playlist. */
function rpCaption(playlist: PlaylistFilter, slide: RankSlide): string {
	if (playlist === "any-ranked" && slide.board) return BOARD_CAPTIONS[slide.board];
	return PLAYLIST_CAPTIONS[playlist] || "RANKED";
}

/**
 * Board name an Any Ranked slide belongs to. Any Ranked has no ladder of its own,
 * so every face names the board it came from instead.
 */
function boardName(playlist: PlaylistFilter, board: RankBoard | undefined): string | undefined {
	if (playlist !== "any-ranked" || !board) return undefined;
	return BOARD_CAPTIONS[board];
}

/** Caption of a rotating statistic: the period plus the board, never "Any Ranked". */
function boardCaption(settings: NormalizedKeySettings, playlist: PlaylistFilter): string | undefined {
	const board = PLAYLIST_BOARDS[playlist];
	return board ? `${PERIOD_LABELS[settings.period]} · ${BOARD_CAPTIONS[board]}` : undefined;
}

/** Board of a rotating statistic for the gauge corner, where `SOLO/DUO` is too wide. */
function boardCorner(playlist: PlaylistFilter): string | undefined {
	const board = PLAYLIST_BOARDS[playlist];
	return board ? BOARD_CORNERS[board] : undefined;
}

/**
 * Range preset the ring's ends come from. A custom range without both values
 * would leave the ring without ends, so it falls back to the week preset instead
 * of painting a ring that cannot be filled.
 */
function gaugeRangeFor(settings: NormalizedKeySettings): GaugePreset | undefined {
	if (settings.displayStyle !== "gauge" || !isGaugeMetric(settings.metric)) return undefined;
	return gaugePresetFor(settings);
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
	/** Faces an Any Ranked key flips through; empty for other playlists. */
	rotationSlides: RotationSlide[] | undefined;
	rotationIndex: number;
	rotationTimer: ReturnType<typeof setInterval> | undefined;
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
		this.client = options.client ?? sharedClient;
		this.service = options.service ?? createSharedService();
	}

	override async onWillAppear(ev: WillAppearEvent<KeySettings>): Promise<void> {
		if (!ev.action.isKey()) return;
		this.runtimes.get(ev.action.id)?.animator.cancel();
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
			rotationSlides: undefined,
			rotationIndex: 0,
			rotationTimer: undefined,
			animator: new KeyAnimator(),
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
		const runtime = this.runtimes.get(ev.action.id);
		if (runtime) runtime.disposed = true;
		runtime?.animator.cancel();
		if (runtime) this.resetRotation(runtime);
		this.stopTimer(ev.action.id);
		this.runtimes.delete(ev.action.id);
		this.syncCacheTtl();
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
				if (!outcome.ok) {
					respondToInspector({ event: "error", message: "Refresh failed. Check the key for details." });
				}
				this.schedule(ev.action.id, outcome.retryAfterSeconds);
			}
		} catch (error) {
			respondPiError(request, error, "Statistic");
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
		if (intervals.length === 0) {
			clearSharedCacheTtl("statistic");
			return;
		}
		setSharedCacheTtl("statistic", Math.min(...intervals) * 1000);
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
				this.resetRotation(runtime);
				await this.clearTitle(runtime);
				await this.show(runtime, buildKeyView({ profileSelected: false, settings, loading: false }));
				return { ok: false };
			}
			// Locals keep the narrowing inside the callbacks below.
			const profileId = target.profileId;

			// A loading view is only useful before the key has shown anything; repainting
			// it on every refresh would flash the key and defeat the change check below.
			if (showLoading && runtime.lastImage === undefined) {
				await this.show(runtime, buildKeyView({ profileSelected: true, settings, loading: true }));
			}

			// Rank metrics do not go through the statistics service: they read the
			// profile's season record and paint the badge instead of an SVG metric.
			if (isRankMetric(settings.metric)) {
				await this.renderRank(runtime, settings.metric, target.profileId, generation);
				return { ok: true };
			}

			if (isRpMetric(settings.metric)) {
				await this.renderRank(runtime, settings.metric, target.profileId, generation);
				return { ok: true };
			}

			// Any other metric owns the key image only: a rank title would go stale.
			this.resetRotation(runtime);
			await this.clearTitle(runtime);

			const boundsRange = gaugeRangeFor(settings);
			// Stats.CC has no combined ranked board: Any Ranked reads each one and the
			// key flips through them, the way the rank metrics above do.
			const playlists = settings.playlist === "any-ranked" ? RANKED_BOARDS : [settings.playlist];
			const responses = await Promise.all(
				playlists.map((playlist) =>
					this.service.evaluate({
						profileId,
						metric: settings.metric,
						period: settings.period,
						playlist,
						timezone: systemTimeZone(),
						...(boundsRange ? { boundsRange } : {}),
					}),
				),
			);

			if (generation !== runtime.generation) return { ok: false };

			const slides = this.metricSlides(settings, playlists, responses);
			const first = slides[0];
			if (!first) return { ok: false };
			runtime.rotationSlides = slides;
			runtime.rotationIndex = 0;
			await this.show(runtime, first.view);
			this.startRotation(runtime);
			return { ok: responses.some((response) => response.result.ok) };
		} catch (error) {
			if (generation !== runtime.generation) return { ok: false };
			this.resetRotation(runtime);
			const info = toKeyError(error);
			await this.clearTitle(runtime);
			await this.show(runtime, buildKeyView({ profileSelected: true, settings, loading: false, error: info }));
			const retry =
				info.kind === "rate_limited" && info.retryAfterSeconds !== undefined ? info.retryAfterSeconds : undefined;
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
	 * Rank and RP metrics: the badge (or the number) of one board, plus the Title for
	 * the rank badges. Any Ranked has no single board, so the key collects every
	 * board the player has a record on and flips through them like the info bar.
	 */
	private async renderRank(
		runtime: ActionRuntime,
		metric: MetricId,
		profileId: string,
		generation: number,
	): Promise<void> {
		this.stopRotation(runtime);
		const settings = runtime.settings;
		const slides = await this.rankSlides(metric, profileId, settings.playlist);
		if (generation !== runtime.generation) return;
		const first = slides[0];
		if (!first) return;

		// A rank badge is a bitmap, not an SVG frame: stop any value flipbook and
		// forget the old view so switching boards does not animate from stale data.
		runtime.animator.cancel();
		runtime.displayed = undefined;
		runtime.rotationSlides = slides.map((slide) => ({ kind: "rank" as const, slide }));
		runtime.rotationIndex = 0;
		await this.paintRank(runtime, metric, first);
		this.startRotation(runtime);
	}

	/** Reads the rank or RP record of each board Any Ranked would flip through. */
	private async rankSlides(metric: MetricId, profileId: string, playlist: PlaylistFilter): Promise<RankSlide[]> {
		const peak = isPeakMetric(metric);
		if (playlist !== "any-ranked") {
			return [
				peak
					? peakSlide(await this.service.getPeakRank(profileId, playlist))
					: currentSlide(await this.service.getCurrentRank(profileId, playlist)),
			];
		}

		// Stats.CC has no combined ranked board: each one is read and rotated.
		if (peak) {
			const peaks = await Promise.all([
				this.service.getPeakRank(profileId, "ranked"),
				this.service.getPeakRank(profileId, "ranked-solo"),
				this.service.getPeakRank(profileId, "legend-division"),
			]);
			return rankRotation(peaks).map(peakSlide);
		}
		const ranks = await Promise.all([
			this.service.getCurrentRank(profileId, "ranked"),
			this.service.getCurrentRank(profileId, "ranked-solo"),
			this.service.getCurrentRank(profileId, "legend-division"),
		]);
		return rankRotation(ranks).map(currentSlide);
	}

	/**
	 * Views of the boards Any Ranked flips through. A board the statistic has no data
	 * for is skipped, the way an unplaced rank is; with no data anywhere the first
	 * board stays, so the key still explains the empty window.
	 */
	private metricSlides(
		settings: NormalizedKeySettings,
		playlists: readonly PlaylistFilter[],
		responses: readonly MetricResponse[],
	): { kind: "metric"; view: KeyView }[] {
		const entries = responses.map((response, index) => ({
			playlist: playlists[index] ?? settings.playlist,
			response,
		}));
		const withData = entries.filter((entry) => entry.response.result.ok);
		const shown = withData.length > 0 ? withData : entries.slice(0, 1);
		return shown.map(({ playlist, response }) => ({
			kind: "metric" as const,
			view: buildKeyView({
				profileSelected: true,
				settings: { ...settings, playlist },
				loading: false,
				metricResult: response.result,
				bounds: response.bounds ?? null,
				...(playlists.length > 1
					? { captionOverride: boardCaption(settings, playlist), boardLabel: boardCorner(playlist) }
					: {}),
			}),
		}));
	}

	/** Paints one board's rank badge, or its RP number, onto the key. */
	private async paintRank(runtime: ActionRuntime, metric: MetricId, slide: RankSlide): Promise<void> {
		const settings = runtime.settings;
		if (isRpMetric(metric)) {
			// A number has no use for a stale rank title from an earlier metric.
			await this.clearTitle(runtime);
			const points = slide.points;
			const view: KeyView = {
				label: METRIC_LABELS[metric],
				value: points === null ? "—" : formatCount(points),
				caption: points === null ? "No rank" : rpCaption(settings.playlist, slide),
				period: "SEASON",
				tone: points === null ? "muted" : "default",
				style: settings.displayStyle,
				backgroundColor: settings.backgroundColor,
			};
			if (points !== null) view.numeric = { value: points, kind: "count" };
			await this.show(runtime, view);
			return;
		}

		// A rank badge is only artwork: the Title is the one place that can say which
		// ladder the badge belongs to while Any Ranked flips the boards.
		const board = boardName(settings.playlist, slide.board);
		const artwork = bundledIconDataUri(rankIconRelativePath(slide.slug) ?? UNRANKED_ARTWORK);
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
			const points = slide.points === null ? "THIS SEASON" : `${formatCount(slide.points)} RP`;
			await this.show(runtime, {
				label: metric === "peak-rank" ? "PEAK RANK" : "CURRENT RANK",
				value: slide.display,
				caption: board ? `${board} · ${points}` : points,
				period: "",
				tone: slide.slug ? "default" : "muted",
				style: settings.displayStyle,
				backgroundColor: settings.backgroundColor,
			});
		}

		const title = rankTitle(slide.display, slide.points);
		await this.paintTitle(runtime, board ? `${board} · ${title}` : title);
	}

	/** Drops the rotating boards so a later repaint cannot reuse a stale set. */
	private resetRotation(runtime: ActionRuntime): void {
		this.stopRotation(runtime);
		runtime.rotationSlides = undefined;
		runtime.rotationIndex = 0;
	}

	private stopRotation(runtime: ActionRuntime): void {
		if (!runtime.rotationTimer) return;
		clearInterval(runtime.rotationTimer);
		runtime.rotationTimer = undefined;
	}

	/** Paints one board's face, whichever kind of statistic the key shows. */
	private async paintSlide(runtime: ActionRuntime, slide: RotationSlide): Promise<void> {
		if (slide.kind === "rank") {
			await this.paintRank(runtime, runtime.settings.metric, slide.slide);
			return;
		}
		await this.show(runtime, slide.view);
	}

	/**
	 * Any Ranked alternates the boards from data the key already holds: a flip costs
	 * no request. The key's own interval drives it; a single board never starts one.
	 */
	private startRotation(runtime: ActionRuntime): void {
		this.stopRotation(runtime);
		if (runtime.settings.playlist !== "any-ranked") return;
		if ((runtime.rotationSlides?.length ?? 0) < 2) return;
		runtime.rotationTimer = setInterval(() => {
			const slides = runtime.rotationSlides;
			if (runtime.disposed || runtime.busy || !slides || slides.length < 2) return;
			runtime.rotationIndex = (runtime.rotationIndex + 1) % slides.length;
			const slide = slides[runtime.rotationIndex];
			if (!slide) return;
			// Another board's value is not a change of this one: paint it plainly.
			runtime.animator.cancel();
			runtime.displayed = undefined;
			void this.paintSlide(runtime, slide);
		}, runtime.settings.rotateSeconds * 1000);
		runtime.rotationTimer.unref?.();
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
	private async show(runtime: ActionRuntime, view: KeyView): Promise<void> {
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

	private async paint(runtime: ActionRuntime, view: KeyView, finish = true): Promise<void> {
		if (runtime.disposed) return;
		this.stopScroll(runtime);
		const image = toImageDataUrl(buildKeySvg(view));
		if (image !== runtime.lastImage) {
			try {
				await runtime.action.setImage(image);
				// Only remember images Stream Deck actually accepted, so a failed call retries.
				runtime.lastImage = image;
			} catch (error) {
				streamDeck.logger.debug(`Could not set key image: ${error instanceof Error ? error.message : "unknown"}`);
			}
		}
		if (finish && scrollable(view)) this.startScroll(runtime, view);
	}

	/** Paints successive marquee frames until the next full repaint stops it. */
	private startScroll(runtime: ActionRuntime, view: KeyView): void {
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

	private stopScroll(runtime: ActionRuntime): void {
		if (!runtime.scrollTimer) return;
		clearInterval(runtime.scrollTimer);
		runtime.scrollTimer = undefined;
	}
}

function toKeyError(error: unknown): KeyErrorInfo {
	if (isStatsApiError(error)) {
		streamDeck.logger.warn(`Statistic refresh failed: ${apiErrorLogMessage(error)}`);
		const kind: ApiErrorKind = error.kind;
		return error.retryAfterSeconds === undefined ? { kind } : { kind, retryAfterSeconds: error.retryAfterSeconds };
	}
	return { kind: "unknown" };
}
