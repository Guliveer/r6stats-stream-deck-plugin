import { describe, expect, it } from "vitest";

import type { ConfigEntity, FullProfileEntity } from "../src/api/types";
import {
	currentRankFrom,
	humanizeRankSlug,
	peakRankFrom,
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

	it("falls back to the slug when the config has no entry", () => {
		const config = { ...configFixture, ranks: {} } as ConfigEntity;
		const rank = currentRankFrom(profileFixture, config);
		expect(rank.display).toBe("Gold II");
		expect(rank.tier).toBe("gold");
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
			display: "No Rank",
			points: null,
		});
	});

	it("falls back to the slug when the config has no entry", () => {
		const config = { ...configFixture, ranks: {} } as ConfigEntity;
		expect(peakRankFrom(profileFixture, config).display).toBe("Champion I");
	});
});
