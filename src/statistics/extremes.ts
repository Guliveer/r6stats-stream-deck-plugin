import type { ProfileMatchEntity, ProfileSummaryEntity } from "../api/types";
import type { MetricId } from "../settings/types";
import { matchRankDelta } from "./last-match";
import { computeMetric, numericMetricValue } from "./metrics";

/** Minimum and maximum of a metric across the days of one period. */
export interface MetricBounds {
	min: number;
	max: number;
	/** Number of days that contributed at least one value. */
	days: number;
}

export interface BoundsOptions {
	start: Date;
	end: Date;
	playlistSlug?: string;
	excludedEndReasons?: readonly string[];
	timezone: string;
	metric: MetricId;
}

interface BucketTotals {
	matches: number;
	wins: number;
	losses: number;
	abandons: number;
	draws: number;
	kills: number;
	deaths: number;
	headshots: number;
	rankPoints: number;
	/** Matches whose ranked session reported rank points. */
	rankSamples: number;
}

function emptyBucket(): BucketTotals {
	return {
		matches: 0,
		wins: 0,
		losses: 0,
		abandons: 0,
		draws: 0,
		kills: 0,
		deaths: 0,
		headshots: 0,
		rankPoints: 0,
		rankSamples: 0,
	};
}

function timestampOf(match: ProfileMatchEntity): number | undefined {
	const ended = Date.parse(match.ended_at);
	if (Number.isFinite(ended)) return ended;
	const started = Date.parse(match.started_at);
	return Number.isFinite(started) ? started : undefined;
}

/** Local calendar day of an instant, e.g. `2026-03-09`. */
function dayKeyOf(date: Date, timeZone: string): string {
	try {
		return new Intl.DateTimeFormat("en-CA", {
			timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		}).format(date);
	} catch {
		return date.toISOString().slice(0, 10);
	}
}

function bucketFor(map: Map<string, BucketTotals>, key: string): BucketTotals {
	const existing = map.get(key);
	if (existing) return existing;
	const bucket = emptyBucket();
	map.set(key, bucket);
	return bucket;
}

function summaryOf(totals: BucketTotals): ProfileSummaryEntity {
	return {
		matches: totals.matches,
		wins: totals.wins,
		losses: totals.losses,
		abandons: totals.abandons,
		draws: totals.draws,
		kills: totals.kills,
		deaths: totals.deaths,
		rank_points_delta: totals.rankPoints,
		streak: 0,
	};
}

/**
 * Minimum and maximum of one metric over the days of the requested window.
 *
 * The extremes come from the very same time range as the key: every match in the
 * window is grouped by local calendar day, the metric is recomputed per day, and
 * the bounds span those daily values. Days without usable data are skipped, so a
 * quiet day never drags the minimum to zero.
 */
export function metricBounds(matches: readonly ProfileMatchEntity[], options: BoundsOptions): MetricBounds | undefined {
	const startMs = options.start.getTime();
	const endMs = options.end.getTime();
	const excluded = new Set(options.excludedEndReasons ?? []);
	const seen = new Set<string>();
	const buckets = new Map<string, BucketTotals>();

	for (const match of matches) {
		if (!match || typeof match.id !== "string" || seen.has(match.id)) continue;
		seen.add(match.id);
		if (options.playlistSlug && match.playlist !== options.playlistSlug) continue;
		if (excluded.has(match.end_reason)) continue;

		const timestamp = timestampOf(match);
		if (timestamp === undefined || timestamp < startMs || timestamp >= endMs) continue;

		const player = match.player_summary;
		if (!player) continue;
		const kills = Number(player.kills);
		const deaths = Number(player.deaths);
		const headshots = Number(player.headshots);
		if (!Number.isFinite(kills) || !Number.isFinite(deaths)) continue;
		if (kills < 0 || deaths < 0) continue;

		const bucket = bucketFor(buckets, dayKeyOf(new Date(timestamp), options.timezone));
		bucket.matches += 1;
		bucket.kills += kills;
		bucket.deaths += deaths;
		bucket.headshots += Number.isFinite(headshots) && headshots > 0 ? Math.min(headshots, kills) : 0;

		switch (typeof player.outcome === "string" ? player.outcome.trim().toLowerCase() : "") {
			case "win":
			case "won":
				bucket.wins += 1;
				break;
			case "loss":
			case "lost":
				bucket.losses += 1;
				break;
			case "draw":
			case "tie":
				bucket.draws += 1;
				break;
			case "abandon":
			case "abandoned":
				bucket.abandons += 1;
				break;
			default:
				break;
		}

		// Each ranked board reports its points in its own session object.
		const delta = matchRankDelta(match);
		if (delta !== null) {
			bucket.rankPoints += delta;
			bucket.rankSamples += 1;
		}
	}

	const values: number[] = [];
	for (const totals of buckets.values()) {
		if (totals.matches === 0) continue;
		if (options.metric === "rp-change" && totals.rankSamples === 0) continue;
		const result = computeMetric(options.metric, {
			summary: summaryOf(totals),
			rpSupported: true,
			headshots: {
				headshots: totals.headshots,
				kills: totals.kills,
				matches: totals.matches,
				complete: true,
			},
		});
		if (!result.ok) continue;
		const numeric = numericMetricValue(result.value);
		if (numeric !== null && Number.isFinite(numeric)) values.push(numeric);
	}

	if (values.length === 0) return undefined;
	return { min: Math.min(...values), max: Math.max(...values), days: values.length };
}
