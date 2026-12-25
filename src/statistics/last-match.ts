import type { ConfigEntity, ProfileMatchEntity } from "../api/types";
import type { MetricId } from "../settings/types";

/** Metrics a last-match key or the info bar can show. */
export const MATCH_FIELDS = [
	"result",
	"score",
	"kda",
	"kd",
	"kills",
	"deaths",
	"assists",
	"hs",
	"rp",
	"map",
	"mode",
	"duration",
] as const;
// There is no separate "rounds" field: the round score is what `score` shows.

export type MatchField = (typeof MATCH_FIELDS)[number];

export const MATCH_FIELD_LABELS: Record<MatchField, string> = {
	result: "RESULT",
	score: "SCORE",
	kda: "K/D/A",
	kd: "K/D",
	kills: "KILLS",
	deaths: "DEATHS",
	assists: "ASSISTS",
	hs: "HS",
	rp: "RP",
	map: "MAP",
	mode: "MODE",
	duration: "DURATION",
};

/** Longer labels used in the property inspector. */
export const MATCH_FIELD_NAMES: Record<MatchField, string> = {
	result: "Result (win / loss)",
	score: "Match score",
	kda: "Kills / deaths / assists",
	kd: "K/D ratio",
	kills: "Kills",
	deaths: "Deaths",
	assists: "Assists",
	hs: "Headshots",
	rp: "RP change",
	map: "Map",
	mode: "Mode",
	duration: "Match duration",
};

export const MATCH_RESULTS = ["win", "loss", "draw", "abandon", "unknown"] as const;

export type MatchResult = (typeof MATCH_RESULTS)[number];

const RESULT_LABELS: Record<MatchResult, string> = {
	win: "WIN",
	loss: "LOSS",
	draw: "DRAW",
	abandon: "ABANDON",
	unknown: "—",
};

export function isMatchField(value: unknown): value is MatchField {
	return typeof value === "string" && (MATCH_FIELDS as readonly string[]).includes(value);
}

/** Normalised, ordered field list: unknown entries dropped, duplicates removed. */
export function normalizeMatchFields(value: unknown, fallback: readonly MatchField[]): MatchField[] {
	if (!Array.isArray(value)) return [...fallback];
	const seen = new Set<MatchField>();
	for (const entry of value) {
		if (isMatchField(entry)) seen.add(entry);
	}
	return seen.size > 0 ? [...seen] : [...fallback];
}

/** `club-house` → `Club House`. */
export function humanizeSlug(slug: string | undefined): string {
	if (!slug) return "—";
	return slug
		.split(/[-_]/)
		.filter((part) => part.length > 0)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

function normalizeResult(outcome: unknown, config: ConfigEntity | undefined): MatchResult {
	const slug = typeof outcome === "string" ? outcome.trim() : "";
	const configured = slug ? config?.profile_match_outcomes?.[slug] : undefined;
	// Config is authoritative when present. Keep the known canonical slugs as a
	// compatibility fallback for older cached config fixtures without this map.
	const value = configured?.display.trim().toLowerCase() ?? (config?.profile_match_outcomes ? "" : slug.toLowerCase());
	switch (value) {
		case "win":
		case "won":
			return "win";
		case "loss":
		case "lost":
			return "loss";
		case "draw":
		case "tie":
			return "draw";
		case "abandon":
		case "abandoned":
			return "abandon";
		default:
			return "unknown";
	}
}

function formatScore(scores: number[] | undefined): string {
	if (!Array.isArray(scores) || scores.length < 2) return "—";
	const [first, second] = scores;
	if (typeof first !== "number" || typeof second !== "number") return "—";
	return `${first}:${second}`;
}

function formatDuration(startedAt: string | undefined, endedAt: string | undefined): string {
	if (!startedAt || !endedAt) return "—";
	const start = Date.parse(startedAt);
	const end = Date.parse(endedAt);
	if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "—";
	const totalSeconds = Math.round((end - start) / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatDelta(value: unknown): string {
	if (typeof value !== "number" || !Number.isFinite(value)) return "—";
	const rounded = Math.round(value);
	return rounded > 0 ? `+${rounded}` : String(rounded);
}

/**
 * Rank-point change of a match, read from the ladder it was actually played on.
 * The three ranked boards each publish their own session: `ranked_session` for
 * Ranked (Flex), `ranked_solo_session` for Ranked Solo/Duo and `legend_session`
 * for Legend Division. A match outside a ranked ladder has none of them.
 */
export function matchRankDelta(match: ProfileMatchEntity): number | null {
	const delta =
		match.ranked_session?.rank_points_delta ??
		match.ranked_solo_session?.rank_points_delta ??
		match.legend_session?.rank_points_delta;
	return typeof delta === "number" && Number.isFinite(delta) ? delta : null;
}

/** Board names used as the RP caption, so Flex and Solo/Duo never look alike. */
const RANK_BOARD_CAPTIONS: Record<string, string> = {
	ranked: "FLEX",
	"ranked-solo": "SOLO/DUO",
	"legend-division": "LEGEND",
};

/** Caption naming the ranked board of a match, e.g. `FLEX` or `SOLO/DUO`. */
export function matchRankBoard(playlist: string | undefined): string {
	if (!playlist) return "LAST MATCH";
	return RANK_BOARD_CAPTIONS[playlist] ?? humanizeSlug(playlist).toUpperCase();
}

export interface MatchSummary {
	match: ProfileMatchEntity;
	result: MatchResult;
	resultLabel: string;
	/** Display string per field; `—` when the API does not provide it. */
	values: Record<MatchField, string>;
	/** Secondary description: map, mode and result. */
	caption: string;
	/** Round score, e.g. `4:2`; also what the `score` field shows. */
	rounds: string;
}

/**
 * Turns one `GET /profiles/{id}/matches` row into display strings. Pure: the map
 * and mode labels come from the config payload, nothing is fetched here.
 */
export function summarizeMatch(match: ProfileMatchEntity, config: ConfigEntity | undefined): MatchSummary {
	const player = match.player_summary;
	const result = normalizeResult(player?.outcome, config);
	const map = humanizeSlug(match.map);
	const mode = config?.modes?.[match.mode]?.display ?? humanizeSlug(match.mode);
	const kills = Number.isFinite(player?.kills) ? player.kills : 0;
	const deaths = Number.isFinite(player?.deaths) ? player.deaths : 0;
	const assists = Number.isFinite(player?.assists) ? player.assists : 0;
	const headshots = Number.isFinite(player?.headshots) ? player.headshots : 0;
	const rounds = `${player?.round_wins ?? 0}:${player?.round_losses ?? 0}`;

	return {
		match,
		result,
		resultLabel: RESULT_LABELS[result],
		rounds,
		caption: `${map} · ${RESULT_LABELS[result]}`,
		values: {
			result: RESULT_LABELS[result],
			score: formatScore(match.scores),
			kda: `${kills}/${deaths}/${assists}`,
			kd: deaths === 0 ? `${kills}` : (kills / deaths).toFixed(2),
			kills: String(kills),
			deaths: String(deaths),
			assists: String(assists),
			hs: `${headshots}`,
			rp: formatDelta(matchRankDelta(match)),
			map,
			mode,
			duration: formatDuration(match.started_at, match.ended_at),
		},
	};
}

/** Compact single line for the info bar, e.g. `WIN · 4:2 · 8/5/2`. */
export function matchLine(summary: MatchSummary, fields: readonly MatchField[], limit = 34): string {
	const parts: string[] = [];
	for (const field of fields) {
		const value = summary.values[field];
		if (!value || value === "—") continue;
		parts.push(value);
	}
	if (parts.length === 0) return "No match data";
	const line = parts.join(" · ");
	// Count code points, not UTF-16 units, so an emoji is never split in half.
	const characters = [...line];
	if (characters.length <= limit) return line;
	return `${characters.slice(0, Math.max(1, limit - 1)).join("")}…`;
}

/**
 * Last-match fields a gauge ring can place: they are a single number with the
 * same meaning as a statistic, so the statistic's range ends fit them.
 */
export const MATCH_FIELD_METRICS: Partial<Record<MatchField, MetricId>> = {
	kd: "kd",
	kills: "kills",
	deaths: "deaths",
};

/** The statistic whose gauge range belongs to a field, when it has one. */
export function matchFieldMetric(field: MatchField): MetricId | undefined {
	return MATCH_FIELD_METRICS[field];
}

/** Numeric value of a field, or `null` for text fields (`—`, map, score, K/D/A). */
export function matchFieldNumber(summary: MatchSummary, field: MatchField): number | null {
	const raw = summary.values[field];
	if (!raw || raw === "—") return null;
	const numeric = Number(raw);
	return Number.isFinite(numeric) ? numeric : null;
}

/** Key caption for one match field. */
export function matchCaption(summary: MatchSummary, field: MatchField): string {
	switch (field) {
		case "map":
			return summary.resultLabel;
		case "mode":
			return summary.rounds === "0:0" ? summary.resultLabel : `${summary.resultLabel} · ${summary.rounds}`;
		case "rp":
			return matchRankBoard(summary.match.playlist);
		default:
			return summary.caption.toUpperCase();
	}
}
