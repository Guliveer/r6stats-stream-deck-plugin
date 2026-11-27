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
				label: "  RANK  ",
				showIcon: false,
				showRp: false,
				align: "right",
				titleOffsetX: 12,
				titleOffsetY: -3,
				matchEnabled: true,
				matchFields: ["kda", "rp", "score"],
				matchCycle: true,
				matchCycleSeconds: 10,
				matchPlaylist: "quick-match",
				refreshInterval: 300,
			}),
		).toEqual({
			backgroundColor: "#112233",
			textColor: "#ffffff",
			accentMode: "custom",
			accentColor: "#00ff00",
			label: "RANK",
			showIcon: false,
			showRp: false,
			align: "right",
			titleOffsetX: 12,
			titleOffsetY: -3,
			matchEnabled: true,
			matchFields: ["kda", "rp", "score"],
			matchCycle: true,
			matchCycleSeconds: 10,
			matchPlaylist: "quick-match",
			refreshInterval: 300,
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
			showRp: "true" as never,
			matchEnabled: "true" as never,
		});
		expect(settings.titleOffsetX).toBe(20);
		expect(settings.refreshInterval).toBe(600);
		expect(settings.showIcon).toBe(false);
		expect(settings.showRp).toBe(true);
		expect(settings.matchEnabled).toBe(true);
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

	it("clamps the text offsets and the cycle interval", () => {
		expect(normalizeRankSettings({ titleOffsetX: 400 }).titleOffsetX).toBe(40);
		expect(normalizeRankSettings({ titleOffsetX: -400 }).titleOffsetX).toBe(-40);
		expect(normalizeRankSettings({ titleOffsetY: 400 }).titleOffsetY).toBe(10);
		expect(normalizeRankSettings({ matchCycleSeconds: 1 }).matchCycleSeconds).toBe(3);
		expect(normalizeRankSettings({ matchCycleSeconds: 600 }).matchCycleSeconds).toBe(60);
	});

	it("keeps known accent modes and falls back on unknown ones", () => {
		expect(normalizeRankSettings({ accentMode: "plugin" }).accentMode).toBe("plugin");
		expect(normalizeRankSettings({ accentMode: "tier" }).accentMode).toBe("tier");
		expect(normalizeRankSettings({ accentMode: "rainbow" as never }).accentMode).toBe("plugin");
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
