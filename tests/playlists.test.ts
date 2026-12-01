import { describe, expect, it } from "vitest";

import type { ConfigEntity } from "../src/api/types";
import {
	currentSeason,
	isRpTracked,
	playlistDisplayName,
	playlistSlugs,
	resolvePlaylistSlug,
} from "../src/statistics/playlists";
import { configFixture } from "./fixtures/stats-cc";

describe("playlist filters", () => {
	it("resolves Ranked to the Flex board", () => {
		expect(resolvePlaylistSlug("ranked", configFixture)).toBe("ranked");
		expect(playlistDisplayName("ranked", configFixture)).toBe("Ranked");
	});

	it("resolves Ranked Solo/Duo to the board added with Operation Vital Signal", () => {
		expect(resolvePlaylistSlug("ranked-solo", configFixture)).toBe("ranked-solo");
		expect(playlistDisplayName("ranked-solo", configFixture)).toBe("Ranked Solo/Duo");
	});

	it("resolves Legend to its own playlist", () => {
		expect(playlistSlugs("legend-division", configFixture)).toEqual(["legend-division"]);
		expect(playlistDisplayName("legend-division", configFixture)).toBe("Legend Division");
		expect(isRpTracked("legend-division", configFixture)).toBe(true);
	});

	it("queries every ranked board for Any Ranked", () => {
		expect(playlistSlugs("any-ranked", configFixture)).toEqual(["ranked", "ranked-solo", "legend-division"]);
		expect(playlistDisplayName("any-ranked", configFixture)).toBe("Any Ranked");
	});

	it("queries Flex alone for Any Ranked when the config predates the split", () => {
		const playlists = { ...configFixture.playlists };
		delete playlists["ranked-solo"];
		delete playlists["legend-division"];
		const legacy = { ...configFixture, playlists } as ConfigEntity;

		expect(playlistSlugs("any-ranked", legacy)).toEqual(["ranked"]);
	});

	it("falls back to Ranked when the config predates the split", () => {
		const playlists = { ...configFixture.playlists };
		delete playlists["ranked-solo"];
		const legacy = { ...configFixture, playlists } as ConfigEntity;

		expect(resolvePlaylistSlug("ranked-solo", legacy)).toBe("ranked");
		expect(playlistDisplayName("ranked-solo", legacy)).toBe("Ranked Solo/Duo");
	});

	it("tracks rank points on both ranked boards but not on the casual queues", () => {
		expect(isRpTracked("all", configFixture)).toBe(true);
		expect(isRpTracked("ranked", configFixture)).toBe(true);
		expect(isRpTracked("ranked-solo", configFixture)).toBe(true);
		expect(isRpTracked("any-ranked", configFixture)).toBe(true);
		expect(isRpTracked("quick-match", configFixture)).toBe(false);
		expect(isRpTracked("unranked", configFixture)).toBe(false);
	});

	it("sends no playlist for All playlists", () => {
		expect(playlistSlugs("all", configFixture)).toEqual([]);
		expect(resolvePlaylistSlug("all", configFixture)).toBeUndefined();
		expect(playlistDisplayName("all", configFixture)).toBe("All playlists");
	});

	it("finds the season the config marks as current", () => {
		expect(currentSeason(configFixture)?.slug).toBe(configFixture.constants.slugs.current_season);
	});
});
