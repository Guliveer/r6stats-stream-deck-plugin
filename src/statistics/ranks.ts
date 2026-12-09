import type { ConfigEntity, FullProfileEntity, RankedSeasonRecordEntity } from "../api/types";
import type { PlaylistFilter } from "../settings/types";

/** Which generation of rank artwork to render. */
export type RankIconSet = "auto" | "new" | "old";

export const RANK_ICON_SETS: readonly RankIconSet[] = ["auto", "new", "old"];

export const RANK_ICON_DIRECTORY = "imgs/ranks";

const LEGACY_CHAMPION_RE = /^champion(?:-(?:i{1,3}|iv|v|star))?$/;
const V7_CHAMPION_RE = /^v7-champion(?:-(?:i{1,3}|iv|v|star))?$/;
const ANY_CHAMPION_RE = /^(?:v\d+-)?champion(?:-(?:i{1,3}|iv|v|star))?$/;
const V7_PREFIX_RE = /^v\d+-/;
/** Legend Division publishes one rank slug, backed by one bundled badge. */
const LEGEND_RANK_SLUG = "legend-division";
const LEGEND_ICON_SLUG = "v7-legend-division";

/** Stats.CC rank slugs look like `gold-ii`, `v7-gold-i`, `champion-star`, `unranked`. */
const RANK_SLUG_RE =
	/^(?:v\d+-)?(copper|bronze|silver|gold|platinum|emerald|diamond|champion|legend|unranked)(?:-(i{1,3}|iv|v|star))?$/;

const TIER_NAMES: Record<string, string> = {
	copper: "Copper",
	bronze: "Bronze",
	silver: "Silver",
	gold: "Gold",
	platinum: "Platinum",
	emerald: "Emerald",
	diamond: "Diamond",
	champion: "Champion",
	legend: "Legend",
	unranked: "No Rank",
};

/** Accent colours per tier, used when the user leaves the accent on "tier". */
const TIER_COLORS: Record<string, string> = {
	copper: "#B87333",
	bronze: "#CD7F32",
	silver: "#C7CDD6",
	gold: "#E4B33F",
	platinum: "#4FC9C0",
	emerald: "#39C77B",
	diamond: "#6FB6FF",
	champion: "#F3C74F",
	legend: "#B07CFF",
	unranked: "#7C8795",
};

export function isRankSlug(value: string): boolean {
	return RANK_SLUG_RE.test(value.trim());
}

export function rankTierFromSlug(slug: string): string | undefined {
	const match = RANK_SLUG_RE.exec(slug.trim());
	return match?.[1] ?? undefined;
}

/**
 * Slug-to-label fallback for when `/v2/config` does not know a rank slug, e.g.
 * `v7-gold-ii` becomes `Gold II` and `unranked` becomes `No Rank`.
 */
export function humanizeRankSlug(slug: string): string {
	// The Legend Division slug is a word, not a tier plus division.
	if (slug.trim().toLowerCase() === LEGEND_RANK_SLUG) return "Legend";
	const match = RANK_SLUG_RE.exec(slug.trim());
	if (!match) return slug;
	const tier = TIER_NAMES[match[1] ?? ""] ?? match[1] ?? slug;
	const division = match[2]?.toUpperCase();
	// `star` is a Champion-only artwork variant, not a real division.
	if (!division || division === "STAR" || tier === "No Rank") return tier;
	return `${tier} ${division}`;
}

export function rankTierColor(tier: string | undefined): string {
	return TIER_COLORS[tier ?? ""] ?? TIER_COLORS.unranked!;
}

/**
 * Maps a Stats.CC rank slug to a bundled icon filename (without extension). Mirrors
 * the artwork rules of the Stats.CC extension: the legacy `champion-*` slugs encode
 * leaderboard position rather than divisions, so they use the star badge.
 */
export function resolveRankIconSlug(slug: string, iconSet: RankIconSet = "auto"): string {
	const normalized = slug.trim().toLowerCase();
	if (!normalized) return "v7-unranked";
	// One badge serves every icon set: Legend Division only exists in the current one.
	if (normalized === LEGEND_RANK_SLUG) return LEGEND_ICON_SLUG;
	if (iconSet === "old") {
		return ANY_CHAMPION_RE.test(normalized) ? "champion-star" : normalized.replace(V7_PREFIX_RE, "");
	}
	if (iconSet === "new") {
		if (LEGACY_CHAMPION_RE.test(normalized)) return "v7-champion-i";
		if (V7_CHAMPION_RE.test(normalized) || V7_PREFIX_RE.test(normalized)) return normalized;
		return `v7-${normalized}`;
	}
	return LEGACY_CHAMPION_RE.test(normalized) ? "champion-star" : normalized;
}

/** Path relative to the plugin folder, as expected by layout `pixmap` items. */
export function rankIconRelativePath(slug: string | undefined, iconSet: RankIconSet = "auto"): string | undefined {
	if (!slug) return undefined;
	return `${RANK_ICON_DIRECTORY}/${resolveRankIconSlug(slug, iconSet)}.webp`;
}

/** Ranked board a season record belongs to; used to label the rank on screen. */
export type RankBoard = "flex" | "solo" | "legend";

export interface CurrentRank {
	/** Raw rank slug of the current season record; `undefined` when unplaced. */
	slug: string | undefined;
	/** Ranked board the record came from; `undefined` when the player has no record. */
	board?: RankBoard;
	display: string;
	tier: string | undefined;
	/** Rank points of the current season record. */
	points: number | null;
	season: string | undefined;
	seasonDisplay: string | undefined;
}

export interface PeakRank {
	/** Rank slug of the season's best result; `undefined` when unplaced. */
	slug: string | undefined;
	/** Ranked board the peak came from; `undefined` when the player has no record. */
	board?: RankBoard;
	display: string;
	points: number | null;
}

interface BoardRecord {
	record: RankedSeasonRecordEntity;
	board: RankBoard;
}

function pointsOf(record: RankedSeasonRecordEntity, points: (record: RankedSeasonRecordEntity) => number): number {
	const value = points(record);
	return Number.isFinite(value) ? value : 0;
}

/** Highest placed board record by the RP the caller compares. */
function betterRecord(
	records: ReadonlyArray<{ record: RankedSeasonRecordEntity | undefined; board: RankBoard }>,
	points: (record: RankedSeasonRecordEntity) => number,
): BoardRecord | undefined {
	let best: BoardRecord | undefined;
	for (const entry of records) {
		if (!entry.record) continue;
		if (!best || pointsOf(entry.record, points) > pointsOf(best.record, points)) {
			best = { record: entry.record, board: entry.board };
		}
	}
	return best;
}

/**
 * Season record of the board the playlist filter selects. Operation Vital Signal
 * split Ranked into Ranked (Flex) and Ranked Solo/Duo, each with its own rank:
 * Flex lives in `ranked_season_records`, Solo/Duo in `ranked_solo_season_records`.
 * Every other filter shows Flex, since it is the only rank outside the ranked queues.
 * Any Ranked has no single board, so it shows the better of the two.
 */
function seasonRecordFor(
	profile: FullProfileEntity,
	playlist: PlaylistFilter,
	seasonSlug: string | undefined,
	points: (record: RankedSeasonRecordEntity) => number,
): BoardRecord | undefined {
	if (!seasonSlug) return undefined;
	if (playlist === "ranked-solo") {
		const solo = profile.ranked_solo_season_records?.[seasonSlug];
		return solo ? { record: solo, board: "solo" } : undefined;
	}
	if (playlist === "legend-division") {
		const legend = profile.legend_season_records?.[seasonSlug];
		return legend ? { record: legend, board: "legend" } : undefined;
	}
	if (playlist === "any-ranked") {
		return betterRecord(
			[
				{ record: profile.ranked_season_records?.[seasonSlug], board: "flex" },
				{ record: profile.ranked_solo_season_records?.[seasonSlug], board: "solo" },
				{ record: profile.legend_season_records?.[seasonSlug], board: "legend" },
			],
			points,
		);
	}
	const flex = profile.ranked_season_records?.[seasonSlug];
	return flex ? { record: flex, board: "flex" } : undefined;
}

/** Best rank reached in the current season, from the season record's `max_rank`. */
export function peakRankFrom(
	profile: FullProfileEntity,
	config: ConfigEntity,
	playlist: PlaylistFilter = "ranked",
): PeakRank {
	const seasonSlug = config.constants.slugs.current_season;
	const entry = seasonRecordFor(profile, playlist, seasonSlug, (record) => record.max_rank_points);
	const record = entry?.record;
	const rawSlug = typeof record?.max_rank === "string" ? record.max_rank.trim() : "";
	const slug = rawSlug.length > 0 ? rawSlug : undefined;
	const entity = slug ? config.ranks?.[slug] : undefined;
	const points = record?.max_rank_points;
	return {
		slug,
		board: entry?.board,
		display: entity?.display ?? (slug ? humanizeRankSlug(slug) : "No Rank"),
		points: typeof points === "number" && Number.isFinite(points) ? points : null,
	};
}

/**
 * Ranks an Any Ranked key or info bar rotates through: one per board the player
 * has a record on, in the order they were asked for. With no placed board the
 * first entry stays, so it still explains that the season is unplaced.
 */
export function rankRotation<T extends { slug: string | undefined }>(ranks: readonly T[]): T[] {
	const placed = ranks.filter((rank) => rank.slug !== undefined);
	if (placed.length > 0) return placed;
	return ranks.slice(0, 1);
}

/** Rank of the season Stats.CC marks as in progress, from a profile and the config. */
export function currentRankFrom(
	profile: FullProfileEntity,
	config: ConfigEntity,
	playlist: PlaylistFilter = "ranked",
): CurrentRank {
	const seasonSlug = config.constants.slugs.current_season;
	const entry = seasonRecordFor(profile, playlist, seasonSlug, (record) => record.rank_points);
	const record = entry?.record;
	const rawSlug = typeof record?.rank === "string" ? record.rank.trim() : "";
	const slug = rawSlug.length > 0 ? rawSlug : undefined;
	const entity = slug ? config.ranks?.[slug] : undefined;
	const points = record?.rank_points;
	return {
		slug,
		board: entry?.board,
		display: entity?.display ?? (slug ? humanizeRankSlug(slug) : "No Rank"),
		tier: entity?.tier ?? (slug ? rankTierFromSlug(slug) : "unranked"),
		points: typeof points === "number" && Number.isFinite(points) ? points : null,
		season: seasonSlug,
		seasonDisplay: seasonSlug ? config.seasons?.[seasonSlug]?.display : undefined,
	};
}
