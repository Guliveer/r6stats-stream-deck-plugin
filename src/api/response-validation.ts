import { StatsApiError } from "./errors";
import type {
	ConfigEntity,
	FullProfileEntity,
	ProfileMatchEntity,
	ProfileOperatorStatsEntity,
	ProfileSummaryEntity,
	RateLimitInfo,
	SearchProfileEntity,
} from "./types";

/**
 * Structural validation of Stats.CC payloads. The API is the source of truth for
 * its schema; these parsers make sure a changed or truncated response produces a
 * clear `invalid_response` error instead of `undefined` math on a Stream Deck key.
 */

function invalid(detail: string): never {
	throw new StatsApiError({ kind: "invalid_response", message: `Unexpected Stats.CC response: ${detail}` });
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) invalid(`${path} must be an object`);
	return value as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string, path: string): string {
	const value = record[key];
	if (typeof value !== "string" || value.length === 0) invalid(`${path}.${key} must be a non-empty string`);
	return value;
}

function requireNumber(record: Record<string, unknown>, key: string, path: string): number {
	const value = record[key];
	if (typeof value !== "number" || !Number.isFinite(value)) invalid(`${path}.${key} must be a finite number`);
	return value;
}

function requireArray(value: unknown, path: string): unknown[] {
	if (!Array.isArray(value)) invalid(`${path} must be an array`);
	return value;
}

/** `GET /v2/config` */
export function parseConfig(payload: unknown): ConfigEntity {
	const config = asRecord(payload, "config");
	const constants = asRecord(config.constants, "config.constants");
	const slugs = asRecord(constants.slugs, "config.constants.slugs");
	requireString(slugs, "current_season", "config.constants.slugs");
	requireString(slugs, "ranked_playlist", "config.constants.slugs");

	const seasons = asRecord(config.seasons, "config.seasons");
	const playlists = asRecord(config.playlists, "config.playlists");
	const platforms = asRecord(config.platforms, "config.platforms");
	if (Object.keys(seasons).length === 0) invalid("config.seasons must not be empty");
	if (Object.keys(platforms).length === 0) invalid("config.platforms must not be empty");

	for (const [slug, season] of Object.entries(seasons)) {
		const entry = asRecord(season, `config.seasons.${slug}`);
		requireString(entry, "started_at", `config.seasons.${slug}`);
	}
	for (const [slug, playlist] of Object.entries(playlists)) {
		asRecord(playlist, `config.playlists.${slug}`);
	}

	return payload as ConfigEntity;
}

/** `GET /v2/profiles/{profile_id}/summary` */
export function parseSummary(payload: unknown): ProfileSummaryEntity {
	const summary = asRecord(payload, "summary");
	for (const key of ["kills", "deaths", "wins", "losses", "abandons", "draws", "rank_points_delta", "matches"]) {
		requireNumber(summary, key, "summary");
	}
	return payload as ProfileSummaryEntity;
}

/**
 * `GET /v2/profiles/{profile_id}/matches`. Keep rows with stable identity and
 * timestamps even when optional player metrics are absent. Consumers validate
 * each metric independently; dropping a row here can truncate cursor pagination.
 */
export function parseMatches(payload: unknown): ProfileMatchEntity[] {
	const rows = requireArray(payload, "matches");
	const matches: ProfileMatchEntity[] = [];
	for (const row of rows) {
		if (typeof row !== "object" || row === null) continue;
		const match = row as Record<string, unknown>;
		if (typeof match.id !== "string" || typeof match.ended_at !== "string") continue;
		matches.push(match as unknown as ProfileMatchEntity);
	}
	return matches;
}

/** `GET /v2/profiles/search` */
export function parseSearchResults(payload: unknown): SearchProfileEntity[] {
	const rows = requireArray(payload, "profiles");
	const results: SearchProfileEntity[] = [];
	for (const row of rows) {
		if (typeof row !== "object" || row === null) continue;
		const candidate = row as Record<string, unknown>;
		const profile = candidate.profile;
		if (typeof profile !== "object" || profile === null) continue;
		const record = profile as Record<string, unknown>;
		if (typeof record.id !== "string" || typeof record.username !== "string") continue;
		results.push({
			type: typeof candidate.type === "string" ? candidate.type : "username",
			profile: record as unknown as SearchProfileEntity["profile"],
			avatar_url: typeof candidate.avatar_url === "string" ? candidate.avatar_url : null,
		});
	}
	return results;
}

/**
 * `GET /v2/profiles/{profile_id}/operators`. Rows without an operator slug are
 * dropped; missing counters count as zero so one omitted field cannot break a key.
 */
export function parseOperators(payload: unknown): ProfileOperatorStatsEntity[] {
	const rows = requireArray(payload, "operators");
	const operators: ProfileOperatorStatsEntity[] = [];
	for (const row of rows) {
		if (typeof row !== "object" || row === null) continue;
		const record = row as Record<string, unknown>;
		if (typeof record.operator !== "string" || record.operator.length === 0) continue;
		const counter = (key: string): number => {
			const value = Number(record[key]);
			return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
		};
		operators.push({
			operator: record.operator,
			rounds_played: counter("rounds_played"),
			wins: counter("wins"),
			losses: counter("losses"),
			kills: counter("kills"),
			deaths: counter("deaths"),
			headshots: counter("headshots"),
			assists: counter("assists"),
		});
	}
	return operators;
}

/** `GET /v2/profiles/{profile_id}` */
export function parseProfile(payload: unknown): FullProfileEntity {
	const profile = asRecord(payload, "profile");
	requireString(profile, "id", "profile");
	requireString(profile, "username", "profile");
	requireString(profile, "platform", "profile");
	if (profile.ranked_season_records !== undefined) {
		asRecord(profile.ranked_season_records, "profile.ranked_season_records");
	}
	return payload as FullProfileEntity;
}

/** Reads per-address rate limits and application quota headers into a plain object. */
export function parseRateLimitHeaders(headers: Headers): RateLimitInfo {
	const read = (name: string): number | null => {
		const raw = headers.get(name);
		if (raw === null) return null;
		const value = Number.parseInt(raw, 10);
		return Number.isFinite(value) && value >= 0 ? value : null;
	};
	return {
		limit: read("RateLimit-Limit"),
		remaining: read("RateLimit-Remaining"),
		reset: read("RateLimit-Reset"),
		retryAfter: read("Retry-After"),
		quotaLimit: read("x-quota-limit"),
		quotaRemaining: read("x-quota-remaining"),
		quotaReset: read("x-quota-reset"),
	};
}

/** Re-exported for tests and the API client. */
export const responseValidators = {
	config: parseConfig,
	summary: parseSummary,
	matches: parseMatches,
	operators: parseOperators,
	search: parseSearchResults,
	profile: parseProfile,
};

export type ParsedProfile = ReturnType<typeof parseProfile>;
