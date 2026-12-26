/**
 * Types for the Stats.CC Siege API, derived from the published OpenAPI document
 * at https://r6.stats.cc/docs. Only the fields this plugin reads
 * are modelled; every model keeps the API's snake_case property names.
 */

/** A display string already localized by the API. */
export type LocalizedString = string;

export interface ConfigSlugConstants {
	current_season: string;
	ranked_playlist: string;
	quick_match_playlist: string;
	ranked_bomb_mode: string;
	unranked_rank: string;
	champion_rank: string;
	canceled_end_game_reason: string;
	finished_end_game_reason: string;
	voided_end_game_reason: string;
	cheating_game_ban_reasons: string[];
	cheating_external_ban_reasons: string[];
}

export interface ProfileUpdateConstants {
	min_interval_seconds: number;
	priority_min_interval_seconds: number;
}

export interface SeasonEntity {
	slug: string;
	display: LocalizedString;
	year: number;
	season: number;
	started_at: string;
	/** Absent while the season is the current one. */
	ended_at?: string | null;
	is_filterable: boolean;
	ranks: string[];
	primary_color?: string;
	secondary_color?: string;
}

export interface PlatformEntity {
	slug: string;
	display: string;
	family: string;
	icon: string;
}

export interface PlatformFamilyEntity {
	slug: string;
	display: string;
	icon: string;
}

export interface PlaylistLeaderboardEntity {
	board?: string;
	by_region?: boolean;
	stats: string[];
}

export interface PlaylistEntity {
	slug: string;
	display: string;
	is_filterable: boolean;
	/** Absent when the playlist ranks only its modes' stats. */
	leaderboard?: PlaylistLeaderboardEntity | null;
}

export interface ModeEntity {
	slug: string;
	display: string;
	playlist: string;
	is_round_based: boolean;
	is_team_based: boolean;
	is_filterable: boolean;
	leaderboard_stats: string[];
	rounds_per_half?: number | null;
}

export interface RankEntity {
	slug: string;
	display: string;
	tier?: string;
}

/** One playable operator from `GET /v2/config`. */
export interface OperatorEntity {
	slug: string;
	display: LocalizedString;
	color: string;
	ctu: string;
	/** `attacker` or `defender`, keyed in `operator_sides`. */
	side: string;
	position: string;
	difficulty: string;
	playstyles: string[];
}

/** One operator's record from `GET /v2/profiles/{profile_id}/operators`. */
export interface ProfileOperatorStatsEntity {
	operator: string;
	rounds_played: number;
	wins: number;
	losses: number;
	kills: number;
	deaths: number;
	headshots: number;
	assists: number;
}

/** `GET /v2/config` — reference data every other payload refers to by slug. */
export interface ConfigEntity {
	constants: {
		slugs: ConfigSlugConstants;
		profile_update?: ProfileUpdateConstants;
	};
	seasons: Record<string, SeasonEntity>;
	platforms: Record<string, PlatformEntity>;
	platform_families?: Record<string, PlatformFamilyEntity>;
	ranks?: Record<string, RankEntity>;
	/** Operator catalogue, keyed by slug; absent from older cached fixtures. */
	operators?: Record<string, OperatorEntity>;
	playlists: Record<string, PlaylistEntity>;
	profile_match_outcomes?: Record<string, { slug: string; display: string }>;
	modes: Record<string, ModeEntity>;
}

/** `GET /v2/profiles/{profile_id}/summary` — totals over a time window. */
export interface ProfileSummaryEntity {
	/** Matches won, lost, abandoned or drawn. */
	matches: number;
	wins: number;
	losses: number;
	abandons: number;
	draws: number;
	kills: number;
	deaths: number;
	/**
	 * Rank points gained (positive) or lost (negative) across the sessions that
	 * started in the window on the filtered playlist's board.
	 */
	rank_points_delta: number;
	/** Run of wins (positive) or losses and abandons (negative) the window ends on. */
	streak?: number;
}

/** `GET /v2/profiles/{profile_id}/matches` — one match with the profile's totals. */
export interface BaseMatchEntity {
	id: string;
	datacenter: string;
	playlist: string;
	mode: string;
	map: string;
	end_reason: string;
	scores: number[];
	started_at: string;
	ended_at: string;
}

export interface MatchPlayerSummaryEntity {
	profile_id: string;
	username: string;
	team: number;
	/** Key into `profile_match_outcomes` in the config. */
	outcome: string;
	rounds: number;
	round_wins: number;
	round_losses: number;
	kills: number;
	deaths: number;
	headshots: number;
	assists: number;
	hidden?: boolean | null;
}

export interface RankedSeasonSessionEntity {
	created_at: string;
	wins: number;
	losses: number;
	abandons: number;
	rank: string;
	rank_points?: number | null;
	rank_points_delta?: number | null;
	top_rank_position?: number | null;
	top_rank_position_delta?: number | null;
}

/** Ranked season session of a Legend Division match: that ladder keeps its own points. */
export interface LegendSessionEntity {
	created_at?: string;
	wins?: number;
	losses?: number;
	abandons?: number;
	rank?: string;
	rank_points?: number | null;
	rank_points_delta?: number | null;
	position?: number | null;
	position_delta?: number | null;
}

export interface ProfileMatchEntity extends BaseMatchEntity {
	player_summary: MatchPlayerSummaryEntity;
	/** Ranked (Flex) session of the match. */
	ranked_session?: RankedSeasonSessionEntity | null;
	/** Ranked Solo/Duo session: the split ladder publishes its own object. */
	ranked_solo_session?: RankedSeasonSessionEntity | null;
	legend_session?: LegendSessionEntity | null;
}

export interface RankedSeasonRecordEntity {
	season: string;
	rank: string;
	max_rank: string;
	rank_points: number;
	max_rank_points: number;
	max_rank_position?: number | null;
	rank_position?: number | null;
}

export interface BaseProfileEntity {
	id: string;
	user_id: string;
	username: string;
	platform: string;
	level: number;
	/** Absolute avatar URL published by Stats.CC, when the profile has one. */
	avatar_url?: string | null;
	/** Lifetime headshot percentage, 0 to 100. */
	hs: number;
	hidden?: boolean | null;
	is_cheating_banned?: boolean | null;
	is_cheating_flagged?: boolean | null;
}

export interface BaseProfileWithRankedSummaryEntity extends BaseProfileEntity {
	ranked_season_record?: RankedSeasonRecordEntity | null;
	ranked_season_mode_record?: {
		season: string;
		mode: string;
		matches: number;
		wins: number;
		losses: number;
		kd: number;
		wr: number;
		kills: number;
		deaths: number;
		hs?: number | null;
	} | null;
}

export interface FullProfileEntity extends BaseProfileEntity {
	views: number;
	fetched_at: string;
	last_played_at?: string | null;
	updated_at?: string | null;
	username_history: Array<{ username: string; first_seen_at?: string | null }>;
	/** Ranked Flex season records, keyed by season slug. */
	ranked_season_records: Record<string, RankedSeasonRecordEntity>;
	/**
	 * Ranked Solo/Duo season records, added with Operation Vital Signal (Y11S4) when
	 * Ranked split into two boards. Absent on responses cached before the split.
	 */
	ranked_solo_season_records?: Record<string, RankedSeasonRecordEntity>;
	/**
	 * Legend Division season records: the solo-queue ladder above Champion keeps its
	 * own points and leaderboard position. Empty for players outside it.
	 */
	legend_season_records?: Record<string, RankedSeasonRecordEntity>;
}

/** `GET /v2/profiles/search` row. */
export interface SearchProfileEntity {
	type: string;
	profile: BaseProfileWithRankedSummaryEntity;
	avatar_url?: string | null;
}

/** The body of every failing request. */
export interface ErrorEntity {
	kind: string;
	message: string;
	request_id?: string;
}

export interface ValidationIssue {
	path?: Array<string | number>;
	kind?: string;
	message?: string;
}

export interface ValidationErrorEntity extends ErrorEntity {
	issues?: ValidationIssue[];
}

/** Rate-limit metadata disclosed on responses to API-key holders. */
export interface RateLimitInfo {
	limit: number | null;
	remaining: number | null;
	/** Seconds until the quota is full again. */
	reset: number | null;
	/** Seconds to wait before retrying, from a 429 response. */
	retryAfter: number | null;
	/** Application quota window disclosed by x-quota-* headers. */
	quotaLimit: number | null;
	quotaRemaining: number | null;
	/** Unix timestamp (seconds) at which the application quota resets. */
	quotaReset: number | null;
}
