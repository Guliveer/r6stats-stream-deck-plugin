import type { ConfigEntity, RankEntity, SeasonEntity } from "../api/types";
import type { PlaylistFilter } from "../settings/types";

/**
 * Operation Vital Signal split Ranked into a Flex board (`ranked`) and this
 * Solo/Duo board. The API publishes it only as a playlist, with no constant slug.
 */
export const RANKED_SOLO_PLAYLIST = "ranked-solo";

/** Solo-queue ladder above Champion; the API publishes it as its own playlist. */
export const LEGEND_PLAYLIST = "legend-division";

/** Flex first, then the boards the config knows: Solo/Duo and Legend Division. */
function rankedBoards(config: ConfigEntity): string[] {
	const boards = [config.constants.slugs.ranked_playlist];
	if (config.playlists?.[RANKED_SOLO_PLAYLIST]) boards.push(RANKED_SOLO_PLAYLIST);
	if (config.playlists?.[LEGEND_PLAYLIST]) boards.push(LEGEND_PLAYLIST);
	return [...new Set(boards)];
}

/**
 * Playlist slugs the filter queries. An empty list means "every playlist", which
 * is how the API expresses no filter. `any-ranked` has no combined playlist, so
 * it returns both ranked boards and the service adds their results together.
 */
export function playlistSlugs(filter: PlaylistFilter, config: ConfigEntity): string[] {
	switch (filter) {
		case "ranked":
			return [config.constants.slugs.ranked_playlist];
		case "ranked-solo":
			// Older config responses predate the split; ranked is then the only board.
			return config.playlists?.[RANKED_SOLO_PLAYLIST]
				? [RANKED_SOLO_PLAYLIST]
				: [config.constants.slugs.ranked_playlist];
		case "legend-division":
			return config.playlists?.[LEGEND_PLAYLIST] ? [LEGEND_PLAYLIST] : [config.constants.slugs.ranked_playlist];
		case "any-ranked":
			return rankedBoards(config);
		case "quick-match":
			return [config.constants.slugs.quick_match_playlist];
		case "unranked":
			// Stats.CC ships an `unranked` playlist when it exists; otherwise quick match
			// is the closest unranked queue and keeps the option useful.
			return [config.playlists?.["unranked"] ? "unranked" : config.constants.slugs.quick_match_playlist];
		case "all":
			return [];
	}
}

/** First slug of a filter, for the callers that handle one board at a time. */
export function resolvePlaylistSlug(filter: PlaylistFilter, config: ConfigEntity): string | undefined {
	return playlistSlugs(filter, config)[0];
}

export function playlistDisplayName(filter: PlaylistFilter, config: ConfigEntity): string {
	switch (filter) {
		case "ranked":
			return config.playlists[config.constants.slugs.ranked_playlist]?.display ?? "Ranked";
		case "ranked-solo":
			return config.playlists?.[RANKED_SOLO_PLAYLIST]?.display ?? "Ranked Solo/Duo";
		case "legend-division":
			return config.playlists?.[LEGEND_PLAYLIST]?.display ?? "Legend Division";
		case "any-ranked":
			// No API playlist backs this filter; it is every ranked board together.
			return "Any Ranked";
		case "quick-match":
			return config.playlists[config.constants.slugs.quick_match_playlist]?.display ?? "Quick match";
		case "unranked":
			return config.playlists?.["unranked"]?.display ?? "Unranked";
		case "all":
			return "All playlists";
	}
}

/**
 * Whether rank points are tracked for the selected filter. Stats.CC publishes
 * `rank_points_delta` per playlist board; a playlist without an `rp` leaderboard
 * stat does not move rank points, so RP change is unsupported rather than zero.
 */
export function isRpTracked(filter: PlaylistFilter, config: ConfigEntity): boolean {
	if (filter === "all") return true;
	const slugs = playlistSlugs(filter, config);
	if (slugs.length === 0) return false;
	// A combined filter only moves rank points when every board it adds does.
	return slugs.every((slug) => config.playlists[slug]?.leaderboard?.stats?.includes("rp") ?? false);
}

/** The season Stats.CC marks as in progress (`constants.slugs.current_season`). */
export function currentSeason(config: ConfigEntity): SeasonEntity | undefined {
	const slug = config.constants.slugs.current_season;
	return slug ? config.seasons[slug] : undefined;
}

/** Lookup label for a rank slug, falling back to the slug itself. */
export function rankDisplayName(
	ranks: Record<string, RankEntity> | undefined,
	rankSlug: string | undefined,
): string | undefined {
	if (!rankSlug) return undefined;
	return ranks?.[rankSlug]?.display ?? rankSlug;
}
