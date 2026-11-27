import { describe, expect, it } from "vitest";

import { buildMatchUrl, buildProfileUrl, LINK_SITES, trackerPlatform } from "../src/statistics/profile-links";
import type { MatchLinkTarget } from "../src/statistics/profile-links";
import type { LastMatchOnPress } from "../src/statistics/profile-links";

const PROFILE = {
	profileId: "f67508fb-fd32-414e-8c8c-e1dff7b2eb92",
	profileName: "King George",
	platform: "pc",
};

describe("trackerPlatform", () => {
	it("maps Stats.CC platform slugs to Tracker slugs", () => {
		expect(trackerPlatform("pc")).toBe("ubi");
		expect(trackerPlatform("playstation")).toBe("psn");
		expect(trackerPlatform("psn")).toBe("psn");
		expect(trackerPlatform("xbox")).toBe("xbl");
		expect(trackerPlatform("xbl")).toBe("xbl");
		expect(trackerPlatform("PC")).toBe("ubi");
		expect(trackerPlatform(undefined)).toBe("ubi");
	});
});

describe("buildProfileUrl", () => {
	it("builds the Stats.CC profile URL from the name and id", () => {
		expect(buildProfileUrl("statscc", PROFILE)).toBe(
			"https://stats.cc/siege/King%20George/f67508fb-fd32-414e-8c8c-e1dff7b2eb92",
		);
	});

	it("falls back to the id when the name is unknown", () => {
		expect(buildProfileUrl("statscc", { profileId: "abc" })).toBe("https://stats.cc/siege/abc/abc");
	});

	it("needs a profile id for Stats.CC but not for Tracker", () => {
		expect(buildProfileUrl("statscc", {})).toBeNull();
		expect(buildProfileUrl("tracker", { profileName: "Player" })).toBe(
			"https://r6.tracker.network/r6siege/profile/ubi/Player/overview",
		);
	});

	it("builds the Tracker URL with the mapped platform", () => {
		expect(buildProfileUrl("tracker", { ...PROFILE, platform: "playstation" })).toBe(
			"https://r6.tracker.network/r6siege/profile/psn/King%20George/overview",
		);
		expect(buildProfileUrl("tracker", { ...PROFILE, platform: "xbox" })).toBe(
			"https://r6.tracker.network/r6siege/profile/xbl/King%20George/overview",
		);
	});

	it("returns null without a configured player", () => {
		expect(buildProfileUrl("tracker", {})).toBeNull();
	});

	it("points at bundled icons", () => {
		expect(LINK_SITES.statscc.icon).toBe("imgs/links/statscc.png");
		expect(LINK_SITES.tracker.icon).toBe("imgs/links/tracker.png");
	});
});

describe("buildMatchUrl", () => {
	it("builds match page URLs for the chosen site", () => {
		const id = "499df586-83d2-4b71-bad5-a82e6e6ac681";
		expect(buildMatchUrl("statscc" as MatchLinkTarget, id)).toBe(`https://stats.cc/siege/matches/${id}`);
		expect(buildMatchUrl("tracker" as MatchLinkTarget, id)).toBe(`https://r6.tracker.network/r6siege/matches/${id}`);
	});

	it("opens nothing when the press should keep its job", () => {
		expect(buildMatchUrl("off" as MatchLinkTarget, undefined as unknown as string)).toBeNull();
		expect(buildMatchUrl("refresh" as LastMatchOnPress, undefined as unknown as string)).toBeNull();
		expect(buildMatchUrl("step" as LastMatchOnPress, undefined as unknown as string)).toBeNull();
		expect(buildMatchUrl("statscc" as MatchLinkTarget, undefined as unknown as string)).toBeNull();
		expect(buildMatchUrl("tracker" as MatchLinkTarget, undefined as unknown as string)).toBeNull();
	});
});
