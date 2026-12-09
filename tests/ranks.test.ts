import { describe, expect, it } from "vitest";

import type { ConfigEntity, FullProfileEntity } from "../src/api/types";
import {
	currentRankFrom,
	humanizeRankSlug,
	peakRankFrom,
	rankRotation,
	isRankSlug,
	rankIconRelativePath,
	rankTierColor,
	rankTierFromSlug,
	resolveRankIconSlug,
} from "../src/statistics/ranks";
import { configFixture, profileFixture } from "./fixtures/stats-cc";

describe("rank slugs", () => {
	it("recognises Stats.CC rank slugs", () => {
		expect(isRankSlug("v7-gold-ii")).toBe(true);
		expect(isRankSlug("champion-star")).toBe(true);
		expect(isRankSlug("unranked")).toBe(true);
		expect(isRankSlug("diamond-iv")).toBe(true);
		expect(isRankSlug("gold")).toBe(true);
		expect(isRankSlug("not-a-rank")).toBe(false);
	});

	it("turns slugs into readable labels", () => {
		expect(humanizeRankSlug("v7-gold-ii")).toBe("Gold II");
		expect(humanizeRankSlug("champion-star")).toBe("Champion");
		expect(humanizeRankSlug("unranked")).toBe("No Rank");
		expect(humanizeRankSlug("diamond-iv")).toBe("Diamond IV");
	});

	it("extracts the tier", () => {
		expect(rankTierFromSlug("v7-platinum-iii")).toBe("platinum");
		expect(rankTierFromSlug("nonsense")).toBeUndefined();
	});

	it("falls back to a neutral accent colour", () => {
		expect(rankTierColor("gold")).toBe("#E4B33F");
		expect(rankTierColor("unknown")).toBe("#7C8795");
		expect(rankTierColor(undefined)).toBe("#7C8795");
	});
});

describe("rank artwork", () => {
	it("keeps the slug it was given when matching the artwork", () => {
		expect(resolveRankIconSlug("v7-gold-ii")).toBe("v7-gold-ii");
		expect(resolveRankIconSlug("gold-ii")).toBe("gold-ii");
	});

	it("uses the star badge for legacy champion slugs", () => {
		expect(resolveRankIconSlug("champion")).toBe("champion-star");
		expect(resolveRankIconSlug("champion-iv")).toBe("champion-star");
		expect(resolveRankIconSlug("champion-star")).toBe("champion-star");
		// Current-generation champion divisions keep their own artwork.
		expect(resolveRankIconSlug("v7-champion-ii")).toBe("v7-champion-ii");
	});

	it("upgrades legacy slugs to current artwork when asked", () => {
		expect(resolveRankIconSlug("gold-ii", "new")).toBe("v7-gold-ii");
		expect(resolveRankIconSlug("champion-iv", "new")).toBe("v7-champion-i");
		expect(resolveRankIconSlug("v7-gold-ii", "new")).toBe("v7-gold-ii");
	});

	it("downgrades current slugs to legacy artwork when asked", () => {
		expect(resolveRankIconSlug("v7-gold-ii", "old")).toBe("gold-ii");
		expect(resolveRankIconSlug("v7-champion-ii", "old")).toBe("champion-star");
		expect(resolveRankIconSlug("v7-unranked", "old")).toBe("unranked");
	});

	it("maps a slug to a bundled file", () => {
		expect(rankIconRelativePath("v7-gold-ii")).toBe("imgs/ranks/v7-gold-ii.webp");
		expect(rankIconRelativePath(undefined)).toBeUndefined();
	});

	it("uses one Legend Division badge for every icon set", () => {
		// The ladder only exists in the current artwork generation, so the bundle
		// ships a single file instead of an old and a new variant.
		expect(resolveRankIconSlug("legend-division", "auto")).toBe("v7-legend-division");
		expect(resolveRankIconSlug("legend-division", "new")).toBe("v7-legend-division");
		expect(resolveRankIconSlug("legend-division", "old")).toBe("v7-legend-division");
		expect(rankIconRelativePath("legend-division")).toBe("imgs/ranks/v7-legend-division.webp");
	});
});

describe("currentRankFrom", () => {
	it("reads the rank of the current season", () => {
		const rank = currentRankFrom(profileFixture, configFixture);
		expect(rank.slug).toBe("v7-gold-ii");
		expect(rank.display).toBe("Gold II");
		expect(rank.tier).toBe("gold");
		expect(typeof rank.points).toBe("number");
		expect(rank.season).toBe(configFixture.constants.slugs.current_season);
	});

	it("reports no rank when the player has not placed", () => {
		const profile = { ...profileFixture, ranked_season_records: {} } as FullProfileEntity;
		const rank = currentRankFrom(profile, configFixture);
		expect(rank.slug).toBeUndefined();
		expect(rank.display).toBe("No Rank");
		expect(rank.tier).toBe("unranked");
		expect(rank.points).toBeNull();
	});

	it("reads the Ranked Solo/Duo board when the playlist asks for it", () => {
		const solo = currentRankFrom(profileFixture, configFixture, "ranked-solo");
		expect(solo.slug).toBe("v7-champion-i");
		expect(solo.display).toBe("Champion I");
		expect(solo.tier).toBe("champion");
		expect(solo.points).toBe(1204);
	});

	it("reports no rank when the Solo/Duo board has no record", () => {
		const profile = { ...profileFixture, ranked_solo_season_records: {} } as FullProfileEntity;
		expect(currentRankFrom(profile, configFixture, "ranked-solo").display).toBe("No Rank");
	});

	it("reads the Legend Division board when the playlist asks for it", () => {
		const profile = {
			...profileFixture,
			legend_season_records: {
				"system-override": {
					season: "system-override",
					rank: "legend-division",
					max_rank: "legend-division",
					rank_points: 4921,
					max_rank_points: 5119,
				},
			},
		} as FullProfileEntity;
		const rank = currentRankFrom(profile, configFixture, "legend-division");
		expect(rank.board).toBe("legend");
		expect(rank.slug).toBe("legend-division");
		expect(rank.display).toBe("Legend");
		expect(rank.points).toBe(4921);
	});

	it("shows the better ranked board for Any Ranked", () => {
		// Flex 3,612 RP beats Solo/Duo's 1,204 RP in the fixture.
		expect(currentRankFrom(profileFixture, configFixture, "any-ranked").display).toBe("Gold II");

		const flexRecord = profileFixture.ranked_season_records["system-override"];
		const soloAhead = {
			...profileFixture,
			ranked_season_records: flexRecord ? { "system-override": { ...flexRecord, rank_points: 900 } } : {},
		} as FullProfileEntity;
		expect(currentRankFrom(soloAhead, configFixture, "any-ranked").display).toBe("Champion I");
	});

	it("falls back to the slug when the config has no entry", () => {
		const config = { ...configFixture, ranks: {} } as ConfigEntity;
		const rank = currentRankFrom(profileFixture, config);
		expect(rank.display).toBe("Gold II");
		expect(rank.tier).toBe("gold");
	});
});

describe("rankRotation", () => {
	it("rotates through the boards the player is placed on", () => {
		const flex = currentRankFrom(profileFixture, configFixture, "ranked");
		const solo = currentRankFrom(profileFixture, configFixture, "ranked-solo");
		expect(rankRotation([flex, solo]).map((rank) => rank.board)).toEqual(["flex", "solo"]);
	});

	it("rotates through all three boards when the player is placed on each", () => {
		const profile = {
			...profileFixture,
			legend_season_records: {
				"system-override": {
					season: "system-override",
					rank: "legend-division",
					max_rank: "legend-division",
					rank_points: 4921,
					max_rank_points: 5119,
				},
			},
		} as FullProfileEntity;
		const ranks = [
			currentRankFrom(profile, configFixture, "ranked"),
			currentRankFrom(profile, configFixture, "ranked-solo"),
			currentRankFrom(profile, configFixture, "legend-division"),
		];
		expect(rankRotation(ranks).map((rank) => rank.board)).toEqual(["flex", "solo", "legend"]);
	});

	it("skips a board without a record", () => {
		const flex = currentRankFrom(profileFixture, configFixture, "ranked");
		const unplaced = { ...profileFixture, ranked_solo_season_records: {} } as FullProfileEntity;
		const solo = currentRankFrom(unplaced, configFixture, "ranked-solo");
		expect(rankRotation([flex, solo])).toEqual([flex]);
	});

	it("keeps one unplaced rank when no board has a record", () => {
		const empty = { ...profileFixture, ranked_season_records: {}, ranked_solo_season_records: {} } as FullProfileEntity;
		const flex = currentRankFrom(empty, configFixture, "ranked");
		const solo = currentRankFrom(empty, configFixture, "ranked-solo");
		expect(rankRotation([flex, solo])).toEqual([flex]);
	});
});

describe("peakRankFrom", () => {
	it("reads the season's best rank and its peak RP", () => {
		const rank = peakRankFrom(profileFixture, configFixture);
		expect(rank.slug).toBe("v7-champion-i");
		expect(rank.display).toBe("Champion I");
		expect(rank.points).toBe(4508);
	});

	it("reports no rank when the season record is missing", () => {
		const profile = { ...profileFixture, ranked_season_records: {} } as FullProfileEntity;
		expect(peakRankFrom(profile, configFixture)).toEqual({
			slug: undefined,
			board: undefined,
			display: "No Rank",
			points: null,
		});
	});

	it("reads the Solo/Duo board's peak for that playlist", () => {
		expect(peakRankFrom(profileFixture, configFixture, "ranked-solo")).toEqual({
			slug: "v7-champion-i",
			board: "solo",
			display: "Champion I",
			points: 1204,
		});
	});

	it("falls back to the slug when the config has no entry", () => {
		const config = { ...configFixture, ranks: {} } as ConfigEntity;
		expect(peakRankFrom(profileFixture, config).display).toBe("Champion I");
	});

	it("shows the higher peak of the two boards for Any Ranked", () => {
		// Peak RP: Flex 4,508 against Solo/Duo's 1,204.
		expect(peakRankFrom(profileFixture, configFixture, "any-ranked").points).toBe(4508);
	});
});
