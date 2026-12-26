import type {
	ConfigEntity,
	FullProfileEntity,
	ProfileMatchEntity,
	ProfileOperatorStatsEntity,
	ProfileSummaryEntity,
	SearchProfileEntity,
} from "../../src/api/types";

const PROFILE_ID = "f67508fb-fd32-414e-8c8c-e1dff7b2eb92";

/**
 * `GET /v2/config`, trimmed to the concepts the plugin resolves. Shapes follow the
 * published OpenAPI document; the values mirror its examples.
 */
export const configFixture: ConfigEntity = {
	constants: {
		slugs: {
			current_season: "system-override",
			ranked_playlist: "ranked",
			quick_match_playlist: "quick-match",
			ranked_bomb_mode: "ranked-bomb",
			unranked_rank: "v7-unranked",
			champion_rank: "v7-champion-i",
			canceled_end_game_reason: "canceled",
			finished_end_game_reason: "finished",
			voided_end_game_reason: "invalid",
			cheating_game_ban_reasons: ["battleye", "cheating"],
			cheating_external_ban_reasons: ["cheating"],
		},
		profile_update: { min_interval_seconds: 900, priority_min_interval_seconds: 60 },
	},
	seasons: {
		"system-override": {
			slug: "system-override",
			display: "System Override",
			year: 10,
			season: 2,
			started_at: "2025-06-03T13:00:00Z",
			ended_at: null,
			is_filterable: true,
			ranks: ["v7-unranked", "v7-gold-ii", "v7-champion-i"],
		},
		"twin-shells": {
			slug: "twin-shells",
			display: "Twin Shells",
			year: 10,
			season: 1,
			started_at: "2025-03-04T13:00:00Z",
			ended_at: "2025-06-03T13:00:00Z",
			is_filterable: true,
			ranks: ["v7-unranked", "v7-gold-ii"],
		},
	},
	platforms: {
		pc: { slug: "pc", display: "PC", family: "pc", icon: "mdi:microsoft-windows" },
		psn: { slug: "psn", display: "PlayStation", family: "console", icon: "mdi:sony-playstation" },
		xbl: { slug: "xbl", display: "Xbox", family: "console", icon: "mdi:microsoft-xbox" },
	},
	playlists: {
		ranked: {
			slug: "ranked",
			display: "Ranked",
			is_filterable: true,
			leaderboard: { board: "top_of_the_ladder", by_region: true, stats: ["position", "rp"] },
		},
		"ranked-solo": {
			slug: "ranked-solo",
			display: "Ranked Solo/Duo",
			is_filterable: true,
			leaderboard: { board: "ranked_solo", by_region: false, stats: ["rp", "wins", "losses"] },
		},
		"quick-match": {
			slug: "quick-match",
			display: "Quick Match",
			is_filterable: true,
			leaderboard: { board: "wins", by_region: false, stats: ["wins"] },
		},
		"legend-division": {
			slug: "legend-division",
			display: "Legend Division",
			is_filterable: true,
			leaderboard: { board: "top_of_the_ladder", by_region: true, stats: ["position", "rp"] },
		},
	},
	modes: {
		"ranked-bomb": {
			slug: "ranked-bomb",
			display: "Ranked Bomb",
			playlist: "ranked",
			is_round_based: true,
			is_team_based: true,
			is_filterable: true,
			leaderboard_stats: ["wins", "kd", "wr"],
			rounds_per_half: 3,
		},
		"quick-match": {
			slug: "quick-match",
			display: "Quick Match",
			playlist: "quick-match",
			is_round_based: true,
			is_team_based: true,
			is_filterable: false,
			leaderboard_stats: [],
		},
	},
	ranks: {
		"v7-gold-ii": { slug: "v7-gold-ii", display: "Gold II", tier: "gold" },
		"v7-champion-i": { slug: "v7-champion-i", display: "Champion I", tier: "champion" },
		"legend-division": { slug: "legend-division", display: "Legend", tier: "champion" },
	},
	operators: {
		thermite: {
			slug: "thermite",
			display: "Thermite",
			color: "#D75B2A",
			ctu: "fbi",
			side: "attacker",
			position: "attacker-core",
			difficulty: "low",
			playstyles: ["attacker-breacher"],
		},
		ace: {
			slug: "ace",
			display: "Ace",
			color: "#2B7F90",
			ctu: "nighthaven",
			side: "attacker",
			position: "attacker-core",
			difficulty: "low",
			playstyles: ["attacker-breacher"],
		},
		bandit: {
			slug: "bandit",
			display: "Bandit",
			color: "#FBBB3F",
			ctu: "gsg-9",
			side: "defender",
			position: "defender-anchor",
			difficulty: "low",
			playstyles: ["defender-entry-denier"],
		},
		smoke: {
			slug: "smoke",
			display: "Smoke",
			color: "#88666F",
			ctu: "sas",
			side: "defender",
			position: "defender-anchor",
			difficulty: "medium",
			playstyles: ["defender-trapper"],
		},
	},
};

/** `GET /v2/profiles/{id}/summary` for the current season window. */
export const summaryFixture: ProfileSummaryEntity = {
	matches: 20,
	wins: 12,
	losses: 7,
	abandons: 0,
	draws: 1,
	kills: 142,
	deaths: 100,
	rank_points_delta: 124,
	streak: 3,
};

export interface MatchOverrides {
	id?: string;
	endedAt?: string;
	playlist?: string;
	endReason?: string;
	kills?: number;
	deaths?: number;
	headshots?: number;
	/** Legend Division match: that ladder publishes its points in `legend_session`. */
	legendDelta?: number;
	/** Ranked Solo/Duo match: its points live in `ranked_solo_session`. */
	soloDelta?: number;
}

/** One `GET /v2/profiles/{id}/matches` row. */
export function makeMatch(overrides: MatchOverrides = {}): ProfileMatchEntity {
	const endedAt = overrides.endedAt ?? "2025-07-14T18:42:10Z";
	const startedAt = new Date(Date.parse(endedAt) - 20 * 60_000).toISOString();
	return {
		id: overrides.id ?? "7d1faf77-1b21-4ad3-b6df-3368e087a9f4",
		datacenter: "east-us",
		playlist: overrides.playlist ?? "ranked",
		mode: "ranked-bomb",
		map: "club-house",
		end_reason: overrides.endReason ?? "finished",
		scores: [4, 2],
		started_at: startedAt,
		ended_at: endedAt,
		player_summary: {
			profile_id: PROFILE_ID,
			username: "KingGeorge",
			team: 0,
			outcome: "win",
			rounds: 6,
			round_wins: 4,
			round_losses: 2,
			kills: overrides.kills ?? 8,
			deaths: overrides.deaths ?? 5,
			headshots: overrides.headshots ?? 4,
			assists: 2,
		},
		// Each ranked board publishes its own session object.
		...(overrides.legendDelta !== undefined
			? {
					legend_session: {
						created_at: "2025-07-14T18:45:00Z",
						wins: 0,
						losses: 1,
						abandons: 0,
						rank: "legend-division",
						rank_points: 4921,
						rank_points_delta: overrides.legendDelta,
					},
				}
			: overrides.soloDelta !== undefined
				? {
						ranked_solo_session: {
							created_at: "2025-07-14T18:45:00Z",
							wins: 0,
							losses: 1,
							abandons: 0,
							rank: "v7-platinum-iv",
							rank_points: 3100,
							rank_points_delta: overrides.soloDelta,
						},
					}
				: {
						ranked_session: {
							created_at: "2025-07-14T17:10:00Z",
							wins: 2,
							losses: 1,
							abandons: 0,
							rank: "v7-gold-ii",
							rank_points: 3612,
							rank_points_delta: 87,
						},
					}),
	};
}

/** `GET /v2/profiles/{id}/operators` for the current season on one board. */
export const operatorsFixture: ProfileOperatorStatsEntity[] = [
	{
		operator: "thermite",
		rounds_played: 45,
		wins: 24,
		losses: 21,
		kills: 24,
		deaths: 29,
		headshots: 14,
		assists: 7,
	},
	{
		operator: "ace",
		rounds_played: 30,
		wins: 22,
		losses: 8,
		kills: 20,
		deaths: 15,
		headshots: 10,
		assists: 5,
	},
	{
		operator: "bandit",
		rounds_played: 50,
		wins: 32,
		losses: 18,
		kills: 28,
		deaths: 27,
		headshots: 11,
		assists: 10,
	},
	{
		operator: "smoke",
		rounds_played: 10,
		wins: 4,
		losses: 6,
		kills: 5,
		deaths: 8,
		headshots: 2,
		assists: 3,
	},
];

export const matchesFixture: ProfileMatchEntity[] = [
	makeMatch({ id: "match-1", endedAt: "2025-07-14T18:42:10Z", kills: 8, deaths: 5, headshots: 4 }),
	makeMatch({ id: "match-2", endedAt: "2025-07-14T17:05:00Z", kills: 10, deaths: 6, headshots: 6 }),
	makeMatch({ id: "match-3", endedAt: "2025-07-13T20:10:00Z", kills: 6, deaths: 6, headshots: 1 }),
];

/** `GET /v2/profiles/search` rows. */
export const searchFixture: SearchProfileEntity[] = [
	{
		type: "username",
		profile: {
			id: PROFILE_ID,
			user_id: PROFILE_ID,
			username: "KingGeorge",
			platform: "pc",
			level: 412,
			hs: 58.1,
			ranked_season_record: {
				season: "system-override",
				rank: "v7-gold-ii",
				max_rank: "v7-champion-i",
				rank_points: 3612,
				max_rank_points: 4508,
			},
		},
		avatar_url: null,
	},
];

/** `GET /v2/profiles/{id}`. */
export const profileFixture: FullProfileEntity = {
	id: PROFILE_ID,
	user_id: PROFILE_ID,
	username: "KingGeorge",
	platform: "pc",
	level: 412,
	hs: 58.1,
	views: 1200,
	fetched_at: "2025-07-14T19:05:00Z",
	last_played_at: "2025-07-14T18:42:10Z",
	updated_at: "2025-07-14T19:05:03Z",
	username_history: [],
	ranked_season_records: {
		"system-override": {
			season: "system-override",
			rank: "v7-gold-ii",
			max_rank: "v7-champion-i",
			rank_points: 3612,
			max_rank_points: 4508,
		},
	},
	// Ranked Solo/Duo board, added by Operation Vital Signal (Y11S4).
	ranked_solo_season_records: {
		"system-override": {
			season: "system-override",
			rank: "v7-champion-i",
			max_rank: "v7-champion-i",
			rank_points: 1204,
			max_rank_points: 1204,
		},
	},
	// Legend Division: empty for a player outside the solo-queue ladder.
	legend_season_records: {},
};

export const PROFILE_ID_FIXTURE = PROFILE_ID;
