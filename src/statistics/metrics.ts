import type { ProfileSummaryEntity } from "../api/types";
import type { MetricId } from "../settings/types";
import type { HeadshotTotals } from "./aggregate";

/**
 * A computed metric, kept as data so formatting and rendering stay separate.
 *
 * - `ratio`   K/D: kills per death, plus the death count for the no-deaths rule.
 * - `percent` Win rate or headshot percentage, 0–100.
 * - `delta`   Signed rank-point change.
 * - `count`   Kills, deaths or matches.
 * - `average` KPM: kills per match.
 * - `streak`  Signed run of wins (positive) or losses and abandons (negative).
 * - `record`  Total wins and losses.
 */
export type MetricValue =
	| { kind: "ratio"; value: number; deaths: number }
	| { kind: "percent"; value: number }
	| { kind: "delta"; value: number }
	| { kind: "count"; value: number }
	| { kind: "average"; value: number }
	| { kind: "streak"; value: number }
	| { kind: "record"; wins: number; losses: number };

export type UnavailableReason =
	/** The selected window holds no matches. */
	| "no-data"
	/** Rank points are not tracked for the selected playlist. */
	| "unsupported-playlist"
	/** The fetched match history does not cover the whole window. */
	| "insufficient-data";

export type MetricResult = { ok: true; value: MetricValue } | { ok: false; reason: UnavailableReason };

/**
 * The single number a value can be placed on a gauge with, or is worth
 * interpolating between refreshes. A W/L record is two numbers; a streak is a run
 * whose sign is the message, so neither is treated as one plain number.
 */
export function numericMetricValue(value: MetricValue): number | null {
	return value.kind === "record" || value.kind === "streak" ? null : value.value;
}

export interface MetricInput {
	summary: ProfileSummaryEntity;
	/** Present only for the headshot metric. */
	headshots?: HeadshotTotals;
	/** Whether the selected playlist moves rank points. */
	rpSupported: boolean;
}

function count(value: unknown): number {
	const numeric = Number(value);
	return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
}

/** Missing or null counters must surface as "no data", never as a real zero. */
function isNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

/**
 * The single source of truth for how each metric is derived. All inputs come from
 * Stats.CC responses; nothing is estimated, interpolated or remembered locally.
 */
export function computeMetric(metric: MetricId, input: MetricInput): MetricResult {
	const summary = input.summary;
	const matches = count(summary.matches);
	const kills = count(summary.kills);
	const deaths = count(summary.deaths);
	const wins = count(summary.wins);
	const losses = count(summary.losses);

	switch (metric) {
		case "kd":
			if (matches === 0 || !isNumber(summary.kills) || !isNumber(summary.deaths)) {
				return { ok: false, reason: "no-data" };
			}
			// Documented Stats.CC convention: with no deaths, K/D is the kill count.
			return { ok: true, value: { kind: "ratio", value: deaths === 0 ? kills : kills / deaths, deaths } };

		case "rp-change": {
			if (!input.rpSupported) return { ok: false, reason: "unsupported-playlist" };
			if (matches === 0 || !isNumber(summary.rank_points_delta)) return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "delta", value: Math.round(summary.rank_points_delta) } };
		}

		case "wl":
			if (matches === 0 || !isNumber(summary.wins) || !isNumber(summary.losses))
				return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "record", wins, losses } };

		case "win-rate":
			// Wins over every counted match (wins, losses, abandons, draws), matching
			// Stats.CC's own `wr` definition.
			if (matches === 0 || !isNumber(summary.wins) || !isNumber(summary.matches)) {
				return { ok: false, reason: "no-data" };
			}
			return { ok: true, value: { kind: "percent", value: (wins / matches) * 100 } };

		case "kills":
			if (matches === 0 || !isNumber(summary.kills)) return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "count", value: kills } };

		case "deaths":
			if (matches === 0 || !isNumber(summary.deaths)) return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "count", value: deaths } };

		case "matches":
			if (matches === 0 || !isNumber(summary.matches)) return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "count", value: matches } };

		case "kpm":
			if (matches === 0 || !isNumber(summary.kills)) return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "average", value: kills / matches } };

		case "streak":
			// Stats.CC's summary reports the run the window ends on: positive for wins,
			// negative for losses and abandons, zero without a run.
			if (matches === 0 || !isNumber(summary.streak)) return { ok: false, reason: "no-data" };
			return { ok: true, value: { kind: "streak", value: Math.trunc(summary.streak) } };

		case "headshot-percentage": {
			const totals = input.headshots;
			if (!totals || totals.matches === 0 || totals.kills === 0) return { ok: false, reason: "no-data" };
			if (!totals.complete) return { ok: false, reason: "insufficient-data" };
			return { ok: true, value: { kind: "percent", value: (totals.headshots / totals.kills) * 100 } };
		}

		// Rank and operator metrics are painted from their own records by the action,
		// never aggregated from the summary, so they carry no summary value.
		case "rank":
		case "peak-rank":
		case "current-rp":
		case "peak-rp":
		case "attack-operator":
		case "defense-operator":
			return { ok: false, reason: "no-data" };
	}
}
