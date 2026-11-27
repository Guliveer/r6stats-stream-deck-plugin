import type { ConfigEntity, FullProfileEntity } from "../api/types";

/** Which generation of rank artwork to render. */
export type RankIconSet = "auto" | "new" | "old";

export const RANK_ICON_SETS: readonly RankIconSet[] = ["auto", "new", "old"];

export const RANK_ICON_DIRECTORY = "imgs/ranks";

const LEGACY_CHAMPION_RE = /^champion(?:-(?:i{1,3}|iv|v|star))?$/;
const V7_CHAMPION_RE = /^v7-champion(?:-(?:i{1,3}|iv|v|star))?$/;
const ANY_CHAMPION_RE = /^(?:v\d+-)?champion(?:-(?:i{1,3}|iv|v|star))?$/;
const V7_PREFIX_RE = /^v\d+-/;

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

export interface CurrentRank {
	/** Raw rank slug of the current season record; `undefined` when unplaced. */
	slug: string | undefined;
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
	display: string;
	points: number | null;
}

/** Best rank reached in the current season, from the season record's `max_rank`. */
export function peakRankFrom(profile: FullProfileEntity, config: ConfigEntity): PeakRank {
	const seasonSlug = config.constants.slugs.current_season;
	const record = seasonSlug ? profile.ranked_season_records?.[seasonSlug] : undefined;
	const rawSlug = typeof record?.max_rank === "string" ? record.max_rank.trim() : "";
	const slug = rawSlug.length > 0 ? rawSlug : undefined;
	const entity = slug ? config.ranks?.[slug] : undefined;
	const points = record?.max_rank_points;
	return {
		slug,
		display: entity?.display ?? (slug ? humanizeRankSlug(slug) : "No Rank"),
		points: typeof points === "number" && Number.isFinite(points) ? points : null,
	};
}

/** Rank of the season Stats.CC marks as in progress, from a profile and the config. */
export function currentRankFrom(profile: FullProfileEntity, config: ConfigEntity): CurrentRank {
	const seasonSlug = config.constants.slugs.current_season;
	const record = seasonSlug ? profile.ranked_season_records?.[seasonSlug] : undefined;
	const rawSlug = typeof record?.rank === "string" ? record.rank.trim() : "";
	const slug = rawSlug.length > 0 ? rawSlug : undefined;
	const entity = slug ? config.ranks?.[slug] : undefined;
	const points = record?.rank_points;
	return {
		slug,
		display: entity?.display ?? (slug ? humanizeRankSlug(slug) : "No Rank"),
		tier: entity?.tier ?? (slug ? rankTierFromSlug(slug) : "unranked"),
		points: typeof points === "number" && Number.isFinite(points) ? points : null,
		season: seasonSlug,
		seasonDisplay: seasonSlug ? config.seasons?.[seasonSlug]?.display : undefined,
	};
}
