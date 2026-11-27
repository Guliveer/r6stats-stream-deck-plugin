import type { ProfileMatchEntity } from "../api/types";

/** Headshot data gathered from a profile's match history. */
export interface HeadshotTotals {
	headshots: number;
	kills: number;
	matches: number;
	/** False when the plugin stopped paging before the window was fully covered. */
	complete: boolean;
}

export interface MatchFilterOptions {
	start: Date;
	end: Date;
	/** Restrict to one playlist slug (the API filter is re-applied defensively). */
	playlistSlug?: string;
	/** End reasons excluded from aggregated figures, e.g. cancelled or voided. */
	excludedEndReasons?: readonly string[];
	/** False when the pages fetched do not cover the whole window. */
	complete?: boolean;
}

function toTimestamp(match: ProfileMatchEntity): number | undefined {
	const ended = Date.parse(match.ended_at);
	if (Number.isFinite(ended)) return ended;
	const started = Date.parse(match.started_at);
	return Number.isFinite(started) ? started : undefined;
}

/**
 * Sums headshots and kills over the matches that fall inside the window,
 * ignoring duplicates, matches outside the window, other playlists, excluded end
 * reasons and rows with missing or negative counters.
 */
export function aggregateHeadshots(
	matches: readonly ProfileMatchEntity[],
	options: MatchFilterOptions,
): HeadshotTotals {
	const startMs = options.start.getTime();
	const endMs = options.end.getTime();
	const seen = new Set<string>();
	const excluded = new Set(options.excludedEndReasons ?? []);

	let headshots = 0;
	let kills = 0;
	let counted = 0;

	for (const match of matches) {
		if (!match || typeof match.id !== "string" || seen.has(match.id)) continue;
		seen.add(match.id);

		if (options.playlistSlug && match.playlist !== options.playlistSlug) continue;
		if (excluded.has(match.end_reason)) continue;

		const timestamp = toTimestamp(match);
		if (timestamp === undefined || timestamp < startMs || timestamp >= endMs) continue;

		const summary = match.player_summary;
		if (!summary) continue;
		const matchKills = Number(summary.kills);
		const matchHeadshots = Number(summary.headshots);
		if (!Number.isFinite(matchKills) || !Number.isFinite(matchHeadshots)) continue;
		if (matchKills < 0 || matchHeadshots < 0) continue;

		kills += matchKills;
		headshots += Math.min(matchHeadshots, matchKills);
		counted += 1;
	}

	return { headshots, kills, matches: counted, complete: options.complete ?? true };
}
