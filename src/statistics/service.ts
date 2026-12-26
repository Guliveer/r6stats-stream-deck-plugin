import type { StatsApiClient } from "../api/client";
import { describeApiError, StatsApiError, isStatsApiError } from "../api/errors";
import type {
	ConfigEntity,
	FullProfileEntity,
	ProfileMatchEntity,
	ProfileOperatorStatsEntity,
	ProfileSummaryEntity,
	SearchProfileEntity,
} from "../api/types";
import { MemoryCache } from "../cache/memory-cache";
import { validateGlobalSettings } from "../settings/normalize";
import type { GaugePreset, NormalizedGlobalSettings, MetricId, PeriodId, PlaylistFilter } from "../settings/types";
import { aggregateHeadshots, type HeadshotTotals } from "./aggregate";
import { metricBounds, type MetricBounds } from "./extremes";
import { computeMetric, type MetricResult } from "./metrics";
import { mergeOperatorRecords, topOperator, type OperatorSide, type TopOperator } from "./operators";
import { currentSeason, isRpTracked, playlistSlugs } from "./playlists";
import { currentRankFrom, peakRankFrom, type CurrentRank, type PeakRank } from "./ranks";
import { resolveRangeWindow, resolveWindow, type TimeWindow } from "./periods";

/** Stats.CC documentation: refreshing reference data every 15 minutes is plenty. */
export const CONFIG_TTL_MS = 15 * 60_000;
/** Keep rank/profile data reasonably fresh even when a key refreshes slowly. */
export const PROFILE_TTL_MS = 90_000;
/** The matches endpoint returns at most 20 rows per request. */
export const MATCHES_PAGE_SIZE = 20;
/** 10 pages cover 200 matches, enough for the supported windows in practice. */
export const MAX_MATCH_PAGES = 10;

export interface MetricRequest {
	profileId: string;
	metric: MetricId;
	period: PeriodId;
	playlist: PlaylistFilter;
	/** IANA name or "system". */
	timezone: string;
	/** Return the metric's minimum and maximum over this range preset. */
	boundsRange?: GaugePreset;
}

export interface MetricResponse {
	metric: MetricId;
	period: PeriodId;
	window: TimeWindow | null;
	result: MetricResult;
	/** Bounds of the same period, present when the key asked for them. */
	bounds?: MetricBounds;
	/** Passed through for diagnostics; never contains credentials. */
	reason?: string;
}

export type ValidationStatus =
	"ok" | "invalid-key" | "missing-scope" | "profile-not-found" | "rate-limited" | "network-error" | "invalid-settings";

export interface ValidationResult {
	status: ValidationStatus;
	message: string;
	profile?: { id: string; username: string; platform: string };
	rateLimitRetryAfterSeconds?: number;
}

export interface StatisticsServiceOptions {
	cache?: MemoryCache;
	now?: () => Date;
	maxMatchPages?: number;
	maxMatchPagesForHeadshots?: number;
}

interface MatchPageResult {
	matches: ProfileMatchEntity[];
	/** False when paging stopped at the page cap while matches remained in the window. */
	complete: boolean;
}

interface WindowBounds {
	start: Date;
	end: Date;
}

function windowCacheKey(window: WindowBounds): string {
	return `${window.start.toISOString()}:${window.end.toISOString()}`;
}

function parseTimestamp(value: string | undefined): number | undefined {
	if (!value) return undefined;
	const timestamp = Date.parse(value);
	return Number.isFinite(timestamp) ? timestamp : undefined;
}

/** End of a match, falling back to its start; used to order merged boards. */
function matchTimestamp(match: ProfileMatchEntity): number | undefined {
	return parseTimestamp(match.ended_at) ?? parseTimestamp(match.started_at);
}

/**
 * Fetches reference data and per-window statistics, caches them and turns them
 * into metric results. API access, caching and metric math stay in separate modules.
 */
export class StatisticsService {
	private readonly client: StatsApiClient;
	private readonly cache: MemoryCache;
	private readonly now: () => Date;
	private readonly maxMatchPages: number;
	private cacheTtlMs = 300_000;

	constructor(client: StatsApiClient, options: StatisticsServiceOptions = {}) {
		this.client = client;
		this.cache = options.cache ?? new MemoryCache();
		this.now = options.now ?? (() => new Date());
		this.maxMatchPages = options.maxMatchPages ?? MAX_MATCH_PAGES;
	}

	/** Cache lifetime for per-window data; mirrors the shortest refresh interval. */
	setCacheTtlMs(ttlMs: number): void {
		const nextTtlMs = Math.max(15_000, Math.min(3_600_000, Math.round(ttlMs)));
		if (nextTtlMs === this.cacheTtlMs) return;
		this.cacheTtlMs = nextTtlMs;

		// Existing entries must obey the new cadence too. Prefix overrides also
		// apply to requests that were already in flight when the policy changed.
		for (const prefix of ["summary:", "matches:", "lastmatch:", "operators:"]) {
			this.cache.setTtlForPrefix(prefix, nextTtlMs);
		}
		this.cache.setTtlForPrefix("profile:", Math.min(PROFILE_TTL_MS, nextTtlMs));
	}

	getCacheTtlMs(): number {
		return this.cacheTtlMs;
	}

	invalidateAll(): void {
		this.cache.clear();
	}

	invalidateProfile(profileId: string): void {
		this.cache.invalidate(`summary:${profileId}:`);
		this.cache.invalidate(`matches:${profileId}:`);
		this.cache.invalidate(`lastmatch:${profileId}:`);
		this.cache.invalidate(`operators:${profileId}:`);
		this.cache.invalidate(`profile:${profileId}`);
	}

	/** `GET /v2/config`, cached for 15 minutes as the API documentation recommends. */
	async getConfig(options: { force?: boolean } = {}): Promise<ConfigEntity> {
		const key = "config";
		if (options.force) this.cache.delete(key);
		return this.cache.getOrLoad(key, CONFIG_TTL_MS, () => this.client.getConfig());
	}

	async getProfile(profileId: string, options: { force?: boolean } = {}): Promise<FullProfileEntity> {
		const key = `profile:${profileId}`;
		if (options.force) this.cache.delete(key);
		// Follow the shared refresh cadence, but never let profile/rank data remain
		// stale longer than 90 seconds while active statistic keys refresh faster.
		const ttlMs = Math.min(PROFILE_TTL_MS, this.cacheTtlMs);
		return this.cache.getOrLoad(key, ttlMs, () => this.client.getProfile(profileId));
	}

	/**
	 * Rank of the season Stats.CC marks as current, for the Neo info bar. Uses the
	 * cached profile and config, so several info bars share one request.
	 */
	async getCurrentRank(profileId: string, playlist: PlaylistFilter = "ranked"): Promise<CurrentRank> {
		const [profile, config] = await Promise.all([this.getProfile(profileId), this.getConfig()]);
		return currentRankFrom(profile, config, playlist);
	}

	/** Peak rank of the current season, for the statistic key's rank metrics. */
	async getPeakRank(profileId: string, playlist: PlaylistFilter = "ranked"): Promise<PeakRank> {
		const [profile, config] = await Promise.all([this.getProfile(profileId), this.getConfig()]);
		return peakRankFrom(profile, config, playlist);
	}

	/**
	 * Gauge ends for one statistic. The statistic key asks for them through
	 * `evaluate`; the last-match key needs them for a value that comes from a single
	 * match instead, so it resolves the same range on its own.
	 */
	async getMetricBounds(
		profileId: string,
		metric: MetricId,
		playlist: PlaylistFilter,
		range: GaugePreset,
		timezone: string,
	): Promise<MetricBounds | undefined> {
		const config = await this.getConfig();
		const slugs = playlistSlugs(playlist, config);
		const seasonStart = currentSeason(config)?.started_at;
		return this.loadBounds(
			{ profileId, metric, period: "24h", playlist, timezone, boundsRange: range },
			slugs,
			config.constants.slugs.current_season,
			seasonStart,
			config,
		);
	}

	/**
	 * Most recent match of the selected playlist, for the last-match key and the info
	 * bar's second line. Shares the cache with the statistic keys.
	 */
	async getLastMatch(profileId: string, playlist: PlaylistFilter): Promise<ProfileMatchEntity | null> {
		const config = await this.getConfig();
		const slugs = playlistSlugs(playlist, config);
		if (slugs.length <= 1) return this.loadLastMatch(profileId, slugs[0]);

		// No playlist combines the boards, so each is asked and the newest wins.
		const matches = (await Promise.all(slugs.map((slug) => this.loadLastMatch(profileId, slug)))).filter(
			(match): match is ProfileMatchEntity => match !== null,
		);
		matches.sort((a, b) => (matchTimestamp(b) ?? 0) - (matchTimestamp(a) ?? 0));
		return matches[0] ?? null;
	}

	private async loadLastMatch(profileId: string, playlistSlug: string | undefined): Promise<ProfileMatchEntity | null> {
		const key = `lastmatch:${profileId}:${playlistSlug ?? "*"}`;
		const matches = await this.cache.getOrLoad(key, this.cacheTtlMs, () =>
			this.client.getMatches({ profileId, playlist: playlistSlug, limit: 1 }),
		);
		// The filter is applied again here: a row from another board must never be
		// shown as this board's last match.
		if (!playlistSlug) return matches[0] ?? null;
		return matches.find((match) => match.playlist === playlistSlug) ?? null;
	}

	/**
	 * Summary for one or more boards. Stats.CC accepts a single playlist filter, so
	 * Any Ranked adds the two ranked boards' counters together instead. The streak
	 * is never combined: the merged value follows the board the newest match came
	 * from, because a run can only be read from the history it belongs to.
	 */
	private async summaryFor(
		profileId: string,
		slugs: readonly string[],
		window: TimeWindow,
		withStreak: boolean,
	): Promise<ProfileSummaryEntity> {
		if (slugs.length === 0) return this.getSummary(profileId, undefined, window);
		if (slugs.length === 1) return this.getSummary(profileId, slugs[0], window);

		const summaries = await Promise.all(slugs.map((slug) => this.getSummary(profileId, slug, window)));
		const merged = summaries.reduce<ProfileSummaryEntity>(
			(total, summary) => ({
				matches: total.matches + summary.matches,
				wins: total.wins + summary.wins,
				losses: total.losses + summary.losses,
				abandons: total.abandons + summary.abandons,
				draws: total.draws + summary.draws,
				kills: total.kills + summary.kills,
				deaths: total.deaths + summary.deaths,
				rank_points_delta: total.rank_points_delta + summary.rank_points_delta,
				streak: total.streak,
			}),
			emptySummary(),
		);
		if (withStreak) {
			const streak = await this.newestBoardStreak(profileId, slugs, summaries);
			if (streak === undefined) delete merged.streak;
			else merged.streak = streak;
		}
		return merged;
	}

	/** Streak reported by the board of the most recent ranked match. */
	private async newestBoardStreak(
		profileId: string,
		slugs: readonly string[],
		summaries: readonly ProfileSummaryEntity[],
	): Promise<number | undefined> {
		const matches = await Promise.all(slugs.map((slug) => this.loadLastMatch(profileId, slug)));
		let newest = Number.NEGATIVE_INFINITY;
		let index = 0;
		matches.forEach((match, position) => {
			const timestamp = match ? matchTimestamp(match) : undefined;
			if (timestamp !== undefined && timestamp > newest) {
				newest = timestamp;
				index = position;
			}
		});
		return summaries[index]?.streak;
	}

	/** Match history of one or more boards, newest first and without duplicates. */
	private async matchesFor(
		profileId: string,
		slugs: readonly string[],
		seasonSlug: string | undefined,
		window: WindowBounds,
	): Promise<MatchPageResult> {
		if (slugs.length <= 1) return this.getMatchesForWindow(profileId, slugs[0], seasonSlug, window);

		const pages = await Promise.all(slugs.map((slug) => this.getMatchesForWindow(profileId, slug, seasonSlug, window)));
		const seen = new Set<string>();
		const matches = pages
			.flatMap((page) => page.matches)
			.filter((match) => {
				if (seen.has(match.id)) return false;
				seen.add(match.id);
				return true;
			});
		matches.sort((a, b) => (matchTimestamp(b) ?? 0) - (matchTimestamp(a) ?? 0));
		return { matches, complete: pages.every((page) => page.complete) };
	}

	/** Profile search, used by the property inspector. */
	/**
	 * Per-operator record of the current season on one playlist slug. Shared by the
	 * attack and defence keys so both read from the same cached request.
	 */
	private async getProfileOperators(
		profileId: string,
		season: string | undefined,
		playlist: string | undefined,
	): Promise<ProfileOperatorStatsEntity[]> {
		const key = `operators:${profileId}:${season ?? "*"}:${playlist ?? "*"}`;
		return this.cache.getOrLoad(key, this.cacheTtlMs, () =>
			this.client.getProfileOperators({ profileId, season, playlist }),
		);
	}

	/**
	 * Most played operator on one side this season. The playlist filter selects the
	 * board; Any Ranked and All playlists combine every board they cover, so the
	 * operator with the most rounds across them wins.
	 */
	async getTopOperator(
		profileId: string,
		side: OperatorSide,
		playlist: PlaylistFilter = "ranked",
	): Promise<TopOperator | null> {
		const config = await this.getConfig();
		const season = config.constants.slugs.current_season;
		const slugs = playlistSlugs(playlist, config);
		const lists = await Promise.all(
			(slugs.length > 0 ? slugs : [undefined]).map((slug) => this.getProfileOperators(profileId, season, slug)),
		);
		return topOperator(mergeOperatorRecords(lists.flat()), config, side);
	}

	/**
	 * Gauge ends: the metric's daily minimum and maximum inside the chosen preset.
	 * The preset is independent of the key's displayed period, so a 24-hour key can
	 * still be placed against a whole week, month, season or all-time range.
	 */
	private async loadBounds(
		request: MetricRequest,
		slugs: readonly string[],
		currentSeasonSlug: string,
		seasonStart: string | undefined,
		config: ConfigEntity,
	): Promise<MetricBounds | undefined> {
		const range = request.boundsRange;
		if (!range) return undefined;
		const window = resolveRangeWindow(range, this.now(), request.timezone, seasonStart);
		if (!window) return undefined;
		const history = await this.matchesFor(
			request.profileId,
			slugs,
			range === "season" ? currentSeasonSlug : undefined,
			window,
		);
		return metricBounds(history.matches, {
			start: window.start,
			end: window.end,
			// A merged history already holds only the selected boards.
			playlistSlug: slugs.length === 1 ? slugs[0] : undefined,
			excludedEndReasons: [
				config.constants.slugs.canceled_end_game_reason,
				config.constants.slugs.voided_end_game_reason,
			],
			timezone: request.timezone,
			metric: request.metric,
		});
	}

	async searchProfiles(username: string, platform: string): Promise<SearchProfileEntity[]> {
		const trimmed = username.trim();
		if (trimmed.length === 0) return [];
		return this.client.searchProfiles({ username: trimmed, platform, limit: 10, includeAliases: true });
	}

	/**
	 * Aggregated totals for one window. Every key that asks for the same profile,
	 * playlist and window shares a single request (and a single in-flight promise).
	 */
	async getSummary(
		profileId: string,
		playlistSlug: string | undefined,
		window: TimeWindow,
	): Promise<ProfileSummaryEntity> {
		const key = `summary:${profileId}:${playlistSlug ?? "*"}:${windowCacheKey(window)}`;
		return this.cache.getOrLoad(key, this.cacheTtlMs, () =>
			this.client.getSummary({
				profileId,
				playlist: playlistSlug,
				startDate: window.start.toISOString(),
				endDate: window.end.toISOString(),
			}),
		);
	}

	/**
	 * Match history for a window, newest first. Pages backwards using the `before`
	 * cursor until the window start is reached or the page cap is hit.
	 */
	async getMatchesForWindow(
		profileId: string,
		playlistSlug: string | undefined,
		seasonSlug: string | undefined,
		window: WindowBounds,
	): Promise<MatchPageResult> {
		const key = `matches:${profileId}:${playlistSlug ?? "*"}:${seasonSlug ?? "*"}:${windowCacheKey(window)}`;
		return this.cache.getOrLoad(key, this.cacheTtlMs, () =>
			this.fetchMatches(profileId, playlistSlug, seasonSlug, window),
		);
	}

	private async fetchMatches(
		profileId: string,
		playlistSlug: string | undefined,
		seasonSlug: string | undefined,
		window: WindowBounds,
	): Promise<MatchPageResult> {
		const matches: ProfileMatchEntity[] = [];
		let before: string | undefined;
		let complete = true;

		for (let page = 0; page < this.maxMatchPages; page += 1) {
			let pageResult: { matches: ProfileMatchEntity[]; rawCount: number };
			if (typeof this.client.getMatchesPage === "function") {
				pageResult = await this.client.getMatchesPage({
					profileId,
					playlist: playlistSlug,
					season: seasonSlug,
					before,
					limit: MATCHES_PAGE_SIZE,
				});
			} else {
				const legacyMatches = await this.client.getMatches({
					profileId,
					playlist: playlistSlug,
					season: seasonSlug,
					before,
					limit: MATCHES_PAGE_SIZE,
				});
				pageResult = { matches: legacyMatches, rawCount: legacyMatches.length };
			}
			const batch = pageResult.matches;
			matches.push(...batch);

			if (pageResult.rawCount < MATCHES_PAGE_SIZE) break;

			const oldest = batch[batch.length - 1];
			const oldestEnd = parseTimestamp(oldest?.ended_at) ?? parseTimestamp(oldest?.started_at);
			if (!oldest || oldestEnd === undefined) {
				complete = false;
				break;
			}
			if (oldestEnd < window.start.getTime()) break;

			before = oldest.id;
			if (page === this.maxMatchPages - 1) complete = false;
		}

		const unique = [...new Map(matches.map((match) => [match.id, match])).values()];
		return { matches: unique, complete };
	}

	/**
	 * Resolves the period, fetches what the metric needs and computes it. The
	 * returned window is `null` when the period could not be resolved (for example
	 * an unavailable season), which the UI renders as unavailable.
	 */
	async evaluate(request: MetricRequest): Promise<MetricResponse> {
		const config = await this.getConfig();
		const slugs = playlistSlugs(request.playlist, config);

		const currentSeasonSlug = config.constants.slugs.current_season;
		const seasonStart = currentSeason(config)?.started_at;
		const seasonSlug = request.period === "season" ? currentSeasonSlug : undefined;

		const resolved = resolveWindow(request.period, this.now(), request.timezone, seasonStart);
		if (!resolved.ok) {
			return {
				metric: request.metric,
				period: request.period,
				window: null,
				result: { ok: false, reason: "no-data" },
				reason: resolved.reason,
			};
		}

		const window = resolved.window;

		// The metric payload and the gauge bounds are independent requests: run them
		// together so a gauge key waits for one round trip instead of two.
		const [history, bounds] = await Promise.all([
			request.metric === "headshot-percentage"
				? this.matchesFor(request.profileId, slugs, seasonSlug, window)
				: Promise.resolve(undefined),
			this.loadBounds(request, slugs, currentSeasonSlug, seasonStart, config),
		]);

		if (request.metric === "headshot-percentage") {
			const matches = history?.matches ?? [];
			const complete = history?.complete ?? true;
			const totals = aggregateHeadshots(matches, {
				start: window.start,
				end: window.end,
				playlistSlug: slugs.length === 1 ? slugs[0] : undefined,
				excludedEndReasons: [
					config.constants.slugs.canceled_end_game_reason,
					config.constants.slugs.voided_end_game_reason,
				],
				complete,
			});
			return {
				metric: request.metric,
				period: request.period,
				window,
				result: computeMetric(request.metric, {
					summary: emptySummary(),
					headshots: totals satisfies HeadshotTotals,
					rpSupported: false,
				}),
				...(bounds ? { bounds } : {}),
			};
		}

		const summary = await this.summaryFor(request.profileId, slugs, window, request.metric === "streak");
		return {
			metric: request.metric,
			period: request.period,
			window,
			result: computeMetric(request.metric, {
				summary,
				rpSupported: isRpTracked(request.playlist, config),
			}),
			...(bounds ? { bounds } : {}),
		};
	}

	/**
	 * Live check of the configured profile. Deliberately bypasses the cache so a
	 * freshly entered player is really exercised, and touches both the `profiles`
	 * and `matches` endpoints the plugin relies on.
	 */
	async validateConfiguration(settings: NormalizedGlobalSettings): Promise<ValidationResult> {
		const staticError = validateGlobalSettings(settings).find((issue) => issue.severity === "error");
		if (staticError) {
			return { status: "invalid-settings", message: staticError.message };
		}
		if (!settings.profileId) {
			return { status: "invalid-settings", message: "Search for and select a player profile." };
		}

		try {
			const profile = await this.getProfile(settings.profileId, { force: true });
			await this.client.getMatches({ profileId: settings.profileId, limit: 1 });
			return {
				status: "ok",
				message: `Connected as ${profile.username}.`,
				profile: { id: profile.id, username: profile.username, platform: profile.platform },
			};
		} catch (error) {
			return toValidationResult(error);
		}
	}
}

function emptySummary(): ProfileSummaryEntity {
	return {
		matches: 0,
		wins: 0,
		losses: 0,
		abandons: 0,
		draws: 0,
		kills: 0,
		deaths: 0,
		rank_points_delta: 0,
	};
}

function toValidationResult(error: unknown): ValidationResult {
	if (!isStatsApiError(error)) {
		return { status: "network-error", message: "Could not verify the configuration." };
	}
	switch (error.kind) {
		case "unauthorized":
			return { status: "invalid-key", message: "Stats.CC refused the request (401). Try again later." };
		case "missing_scope":
			return {
				status: "missing-scope",
				message: describeApiError(error),
			};
		case "not_found":
			return { status: "profile-not-found", message: "That profile does not exist on Stats.CC." };
		case "rate_limited": {
			const retryAfterSeconds = error.retryAfterSeconds;
			return {
				status: "rate-limited",
				message: describeApiError(error),
				...(retryAfterSeconds === undefined ? {} : { rateLimitRetryAfterSeconds: retryAfterSeconds }),
			};
		}
		case "validation":
			return { status: "invalid-settings", message: "Stats.CC rejected the request parameters." };
		default:
			return { status: "network-error", message: describeApiError(error) };
	}
}

/** True when a failure means the key or scopes are unusable, not merely transient. */
export function isConfigurationError(error: unknown): boolean {
	return (
		error instanceof StatsApiError &&
		(error.kind === "unauthorized" || error.kind === "missing_scope" || error.kind === "forbidden")
	);
}
