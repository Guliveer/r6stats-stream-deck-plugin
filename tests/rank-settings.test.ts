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
				line1: "rp",
				line2: "rank",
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
			line1: "rp",
			line2: "rank",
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

	it("keeps a known playlist and falls back to Ranked Flex", () => {
		expect(normalizeRankSettings({ playlist: "any-ranked" }).playlist).toBe("any-ranked");
		expect(normalizeRankSettings({ playlist: "quick-match" as never }).playlist).toBe("ranked");
		expect(normalizeRankSettings({}).playlist).toBe("ranked");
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

	it("keeps known line contents and falls back on unknown ones per line", () => {
		expect(normalizeRankSettings({ line1: "rp", line2: "rank" })).toMatchObject({
			line1: "rp",
			line2: "rank",
		});
		expect(normalizeRankSettings({ line2: "bogus" as never })).toMatchObject({
			line1: "rank",
			line2: "rp",
		});
	});

	it("drops the removed third line", () => {
		expect(normalizeRankSettings({ line3: "rp" } as never)).toEqual(DEFAULT_RANK_SETTINGS);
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
