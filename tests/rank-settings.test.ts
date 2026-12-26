import { describe, expect, it } from "vitest";

import {
	DEFAULT_RANK_SETTINGS,
	isSupportedColor,
	normalizeRankSettings,
	resolveAccentColor,
} from "../src/settings/rank-settings";

describe("normalizeRankSettings", () => {
	it("applies documented defaults", () => {
		expect(normalizeRankSettings(undefined)).toEqual(DEFAULT_RANK_SETTINGS);
		expect(normalizeRankSettings("nope" as never)).toEqual(DEFAULT_RANK_SETTINGS);
	});

	it("keeps valid values from the property inspector", () => {
		expect(
			normalizeRankSettings({
				backgroundColor: "#112233",
				textColor: "#FFFFFF",
				accentMode: "custom",
				accentColor: "#00ff00",
				showIcon: false,
				stats: ["rp-change", "kd"],
				kdPeriod: "7d",
				winRatePeriod: "24h",
				rpChangePeriod: "30d",
				align: "right",
				titleOffsetX: 12,
				titleOffsetY: -3,
				refreshInterval: 300,
				playlist: "ranked-solo",
			}),
		).toEqual({
			backgroundColor: "#112233",
			textColor: "#ffffff",
			accentMode: "custom",
			accentColor: "#00ff00",
			showIcon: false,
			stats: ["kd", "rp-change"],
			periods: { kd: "7d", "win-rate": "24h", "rp-change": "30d" },
			align: "right",
			titleOffsetX: 12,
			titleOffsetY: -3,
			refreshInterval: 300,
			playlist: "ranked-solo",
			rotateSeconds: 5,
			overridePlayer: false,
			platform: "",
			profileId: "",
			profileName: "",
		});
	});

	it("accepts the string values the inspector persists", () => {
		const settings = normalizeRankSettings({
			titleOffsetX: "20" as never,
			refreshInterval: "600" as never,
			showIcon: "false" as never,
		});
		expect(settings.titleOffsetX).toBe(20);
		expect(settings.refreshInterval).toBe(600);
		expect(settings.showIcon).toBe(false);
	});

	it("replaces invalid colours and ignores scripts", () => {
		const settings = normalizeRankSettings({
			backgroundColor: "url(javascript:alert(1))",
			textColor: "red",
			accentColor: "chartreuse",
		});
		expect(settings.backgroundColor).toBe(DEFAULT_RANK_SETTINGS.backgroundColor);
		expect(settings.textColor).toBe("red");
		expect(settings.accentColor).toBe("chartreuse");
	});

	it("clamps the text offsets", () => {
		expect(normalizeRankSettings({ titleOffsetX: 400 }).titleOffsetX).toBe(40);
		expect(normalizeRankSettings({ titleOffsetX: -400 }).titleOffsetX).toBe(-40);
		expect(normalizeRankSettings({ titleOffsetY: 400 }).titleOffsetY).toBe(10);
	});

	it("keeps any known playlist, including the casual queues, and falls back to Ranked Flex", () => {
		expect(normalizeRankSettings({ playlist: "any-ranked" }).playlist).toBe("any-ranked");
		expect(normalizeRankSettings({ playlist: "quick-match" }).playlist).toBe("quick-match");
		expect(normalizeRankSettings({ playlist: "all" }).playlist).toBe("all");
		expect(normalizeRankSettings({ playlist: "bogus" as never }).playlist).toBe("ranked");
		expect(normalizeRankSettings({}).playlist).toBe("ranked");
	});

	it("keeps a known period for each statistic line and defaults to the current season", () => {
		expect(normalizeRankSettings({}).periods).toEqual({
			kd: "season",
			"win-rate": "season",
			"rp-change": "season",
		});
		expect(normalizeRankSettings({ kdPeriod: "7d" }).periods).toMatchObject({ kd: "7d", "rp-change": "season" });
		expect(normalizeRankSettings({ rpChangePeriod: "24h" }).periods["rp-change"]).toBe("24h");
		expect(normalizeRankSettings({ period: "7d" }).periods).toEqual({
			kd: "7d",
			"win-rate": "7d",
			"rp-change": "7d",
		});
		expect(normalizeRankSettings({ period: "forever" as never }).periods.kd).toBe("season");
	});

	it("keeps the rotation interval inside 3–60 seconds, defaulting to 5", () => {
		expect(normalizeRankSettings({}).rotateSeconds).toBe(5);
		expect(normalizeRankSettings({ rotateSeconds: 10 }).rotateSeconds).toBe(10);
		expect(normalizeRankSettings({ rotateSeconds: 1 }).rotateSeconds).toBe(3);
		expect(normalizeRankSettings({ rotateSeconds: 600 }).rotateSeconds).toBe(60);
		expect(normalizeRankSettings({ rotateSeconds: "8" as never }).rotateSeconds).toBe(8);
	});

	it("keeps known accent modes and falls back on unknown ones", () => {
		expect(normalizeRankSettings({ accentMode: "plugin" }).accentMode).toBe("plugin");
		expect(normalizeRankSettings({ accentMode: "tier" }).accentMode).toBe("tier");
		expect(normalizeRankSettings({ accentMode: "rainbow" as never }).accentMode).toBe("plugin");
	});

	it("keeps the ticked statistics in a fixed order without duplicates", () => {
		expect(normalizeRankSettings({ stats: ["win-rate", "kd", "win-rate"] }).stats).toEqual(["kd", "win-rate"]);
		expect(normalizeRankSettings({ stats: [] }).stats).toEqual([]);
		expect(normalizeRankSettings({ stats: ["bogus", "rp-change"] as never }).stats).toEqual(["rp-change"]);
		expect(normalizeRankSettings({}).stats).toEqual(["kd"]);
	});

	it("migrates the old line choices into the ticked statistics", () => {
		expect(normalizeRankSettings({ line1: "kd", line2: "win-rate" }).stats).toEqual(["kd", "win-rate"]);
		expect(normalizeRankSettings({ line1: "rank", line2: "rp" }).stats).toEqual([]);
		expect(normalizeRankSettings({ line1: "rp-change" }).stats).toEqual(["rp-change"]);
		expect(normalizeRankSettings({ line2: "bogus" as never }).stats).toEqual([]);
	});

	it("validates colours", () => {
		expect(isSupportedColor("#abc")).toBe(true);
		expect(isSupportedColor("#A1B2C3")).toBe(true);
		expect(isSupportedColor("gold")).toBe(true);
		expect(isSupportedColor("url(#x)")).toBe(false);
		expect(isSupportedColor("")).toBe(false);
	});
});

describe("resolveAccentColor", () => {
	const tier = "#E4B33F";

	it("follows the plugin accent, where rank means the tier colour", () => {
		const settings = normalizeRankSettings({ accentMode: "plugin" });
		expect(resolveAccentColor(settings, tier, "rank")).toBe(tier);
		expect(resolveAccentColor(settings, tier, "#123456")).toBe("#123456");
		expect(resolveAccentColor(settings, tier, undefined)).toBe(tier);
	});

	it("supports the tier colour and an explicit colour", () => {
		expect(resolveAccentColor(normalizeRankSettings({ accentMode: "tier" }), tier, "#123456")).toBe(tier);
		expect(
			resolveAccentColor(normalizeRankSettings({ accentMode: "custom", accentColor: "#0f0f0f" }), tier, "rank"),
		).toBe("#0f0f0f");
	});
});
