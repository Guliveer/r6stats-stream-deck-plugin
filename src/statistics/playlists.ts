import type { ConfigEntity, RankEntity, SeasonEntity } from "../api/types";
import type { PlaylistFilter } from "../settings/types";

/**
 * Translates the plugin's playlist filter into the `playlist` query parameter.
 * `undefined` means "every playlist", which is how the API expresses no filter.
 */
export function resolvePlaylistSlug(filter: PlaylistFilter, config: ConfigEntity): string | undefined {
	switch (filter) {
		case "ranked":
			return config.constants.slugs.ranked_playlist;
		case "quick-match":
			return config.constants.slugs.quick_match_playlist;
		case "unranked":
			// Stats.CC ships an `unranked` playlist when it exists; otherwise quick match
			// is the closest unranked queue and keeps the option useful.
			return config.playlists?.["unranked"] ? "unranked" : config.constants.slugs.quick_match_playlist;
		case "all":
			return undefined;
	}
}

export function playlistDisplayName(filter: PlaylistFilter, config: ConfigEntity): string {
	switch (filter) {
		case "ranked":
			return config.playlists[config.constants.slugs.ranked_playlist]?.display ?? "Ranked";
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
	const slug = resolvePlaylistSlug(filter, config);
	if (!slug) return false;
	const playlist = config.playlists[slug];
	if (!playlist) return false;
	return playlist.leaderboard?.stats?.includes("rp") ?? false;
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
