import { describe, expect, it } from "vitest";

import {
	clampRefreshSeconds,
	effectiveTarget,
	normalizeAccentColor,
	normalizeHexColor,
	effectiveRefreshSeconds,
	normalizeGlobalSettings,
	normalizeKeySettings,
	systemTimeZone,
	toSafeGlobalSettings,
	validateGlobalSettings,
} from "../src/settings/normalize";
import { DEFAULT_KEY_SETTINGS, METRIC_IDS } from "../src/settings/types";

describe("normalizeKeySettings", () => {
	it("applies documented defaults", () => {
		expect(normalizeKeySettings(undefined)).toEqual(DEFAULT_KEY_SETTINGS);
		expect(DEFAULT_KEY_SETTINGS).toEqual({
			metric: "kd",
			period: "24h",
			playlist: "ranked",
			rotateSeconds: 5,
			refreshInterval: 0,
			displayStyle: "label-value",
			rankDisplay: "both",
			backgroundColor: "",
			pressCycle: false,
			cycleFields: [],
			metricOrder: [...METRIC_IDS],
			gaugeRange: "week",
			gaugeMin: null,
			gaugeMax: null,
			overridePlayer: false,
			platform: "",
			profileId: "",
			profileName: "",
		});
	});

	it("keeps valid values", () => {
		expect(
			normalizeKeySettings({
				metric: "win-rate",
				period: "season",
				playlist: "all",
				refreshInterval: 60,
				displayStyle: "gauge",
			}),
		).toEqual({
			metric: "win-rate",
			period: "season",
			playlist: "all",
			rotateSeconds: 5,
			refreshInterval: 60,
			displayStyle: "gauge",
			rankDisplay: "both",
			backgroundColor: "",
			pressCycle: false,
			cycleFields: [],
			metricOrder: [...METRIC_IDS],
			gaugeRange: "week",
			gaugeMin: null,
			gaugeMax: null,
			overridePlayer: false,
			platform: "",
			profileId: "",
			profileName: "",
		});
	});

	it("keeps the Ranked Solo/Duo playlist added with Operation Vital Signal", () => {
		expect(normalizeKeySettings({ playlist: "ranked-solo" }).playlist).toBe("ranked-solo");
	});

	it("keeps the Any Ranked rotation interval inside 3–60 seconds, defaulting to 5", () => {
		expect(normalizeKeySettings({}).rotateSeconds).toBe(5);
		expect(normalizeKeySettings({ rotateSeconds: 10 }).rotateSeconds).toBe(10);
		expect(normalizeKeySettings({ rotateSeconds: 1 }).rotateSeconds).toBe(3);
		expect(normalizeKeySettings({ rotateSeconds: 600 }).rotateSeconds).toBe(60);
		expect(normalizeKeySettings({ rotateSeconds: "8" as never }).rotateSeconds).toBe(8);
	});

	it("keeps a valid gauge range and reads its bounds", () => {
		expect(normalizeKeySettings({ gaugeRange: "manual" }).gaugeRange).toBe("manual");
		expect(normalizeKeySettings({ gaugeRange: "all-time" }).gaugeRange).toBe("all-time");
		expect(normalizeKeySettings({ gaugeRange: "nope" as never }).gaugeRange).toBe("week");
		expect(normalizeKeySettings({ gaugeMin: "0.5", gaugeMax: 12 }).gaugeMin).toBe(0.5);
		expect(normalizeKeySettings({ gaugeMin: "0.5", gaugeMax: 12 }).gaugeMax).toBe(12);
		expect(normalizeKeySettings({ gaugeMin: "nope" as never }).gaugeMin).toBeNull();
	});

	it("maps the removed compact style to the default", () => {
		expect(normalizeKeySettings({ displayStyle: "compact" as never }).displayStyle).toBe("label-value");
	});

	it("keeps a valid rank display and falls back on unknown ones", () => {
		expect(normalizeKeySettings({ rankDisplay: "badge" }).rankDisplay).toBe("badge");
		expect(normalizeKeySettings({ rankDisplay: "rank" }).rankDisplay).toBe("rank");
		expect(normalizeKeySettings({ rankDisplay: "rp" }).rankDisplay).toBe("rp");
		expect(normalizeKeySettings({ rankDisplay: "nope" as never }).rankDisplay).toBe("both");
	});

	it("keeps the press-cycle selection in the documented order", () => {
		const normalized = normalizeKeySettings({
			pressCycle: true,
			cycleFields: ["playlist", "metric", "playlist", "nope"],
		});
		expect(normalized.pressCycle).toBe(true);
		expect(normalized.cycleFields).toEqual(["playlist", "metric"]);
	});

	it("accepts checkbox strings for pressCycle", () => {
		expect(normalizeKeySettings({ pressCycle: "true" } as never).pressCycle).toBe(true);
		expect(normalizeKeySettings({ pressCycle: "false" } as never).pressCycle).toBe(false);
	});

	it("keeps the statistic order and appends the statistics it misses", () => {
		const normalized = normalizeKeySettings({ metricOrder: ["kills", "kd", "kills", "nope"] as never });
		expect(normalized.metricOrder.slice(0, 2)).toEqual(["kills", "kd"]);
		expect(new Set(normalized.metricOrder)).toEqual(new Set(METRIC_IDS));
		expect(normalized.metricOrder).toHaveLength(METRIC_IDS.length);
	});

	it("replaces unknown values with defaults", () => {
		const normalized = normalizeKeySettings({
			metric: "kd-ratio" as never,
			period: "5h" as never,
			playlist: "casual" as never,
			displayStyle: "fancy" as never,
		});
		expect(normalized.metric).toBe("kd");
		expect(normalized.period).toBe("24h");
		expect(normalized.playlist).toBe("ranked");
		expect(normalized.displayStyle).toBe("label-value");
	});

	it("ignores non-object settings", () => {
		expect(normalizeKeySettings("nope" as never)).toEqual(DEFAULT_KEY_SETTINGS);
	});
});

describe("refresh intervals", () => {
	it("accepts numeric strings from the property inspector", () => {
		expect(clampRefreshSeconds("60")).toBe(60);
		expect(clampRefreshSeconds("0")).toBe(0);
	});

	it("clamps into the supported range", () => {
		expect(clampRefreshSeconds(5)).toBe(60);
		expect(clampRefreshSeconds(999999)).toBe(3600);
		expect(clampRefreshSeconds("not a number")).toBe(300);
	});

	it("prefers the per-key override, otherwise the plugin default", () => {
		const globals = normalizeGlobalSettings({ refreshInterval: 600 });
		expect(effectiveRefreshSeconds(0, globals)).toBe(600);
		expect(effectiveRefreshSeconds(120, globals)).toBe(120);
	});
});

describe("normalizeHexColor", () => {
	it("normalizes hex colours", () => {
		expect(normalizeHexColor("#ABC")).toBe("#aabbcc");
		expect(normalizeHexColor("  #112233 ")).toBe("#112233");
	});

	it("rejects anything that is not a hex colour", () => {
		expect(normalizeHexColor("red")).toBe("");
		expect(normalizeHexColor("url(#x)")).toBe("");
		expect(normalizeHexColor(undefined)).toBe("");
	});

	it("keeps the custom background through key settings", () => {
		expect(normalizeKeySettings({ backgroundColor: "#102030" }).backgroundColor).toBe("#102030");
	});
});

describe("normalizeAccentColor", () => {
	it("keeps 'rank' and normalises hex colours", () => {
		expect(normalizeAccentColor("rank")).toBe("rank");
		expect(normalizeAccentColor("RANK")).toBe("rank");
		expect(normalizeAccentColor("#ABC")).toBe("#aabbcc");
		expect(normalizeAccentColor("red")).toBe("rank");
		expect(normalizeAccentColor(undefined)).toBe("rank");
	});
});

describe("effectiveTarget", () => {
	const globals = normalizeGlobalSettings({
		platform: "pc",
		profileId: "default-id",
		profileName: "Default",
	});

	it("uses the plugin default player without an override", () => {
		expect(effectiveTarget(globals, undefined)).toEqual({
			profileId: "default-id",
			profileName: "Default",
			platform: "pc",
		});
		expect(
			effectiveTarget(globals, { overridePlayer: false, platform: "xbox", profileId: "x", profileName: "X" }),
		).toEqual({ profileId: "default-id", profileName: "Default", platform: "pc" });
	});

	it("uses the action's own player when the override is enabled", () => {
		expect(
			effectiveTarget(globals, { overridePlayer: true, platform: "xbox", profileId: "other", profileName: "Other" }),
		).toEqual({ profileId: "other", profileName: "Other", platform: "xbox" });
	});

	it("falls back per field when the override is incomplete", () => {
		expect(effectiveTarget(globals, { overridePlayer: true, platform: "", profileId: "", profileName: "" })).toEqual({
			profileId: "default-id",
			profileName: "Default",
			platform: "pc",
		});
	});
});

describe("normalizeGlobalSettings", () => {
	it("applies defaults", () => {
		const globals = normalizeGlobalSettings(undefined);
		expect(globals.platform).toBe("pc");
		expect(globals.refreshInterval).toBe(300);
		expect(globals.profileId).toBeUndefined();
		expect(globals.animationMode).toBe("full");
	});

	it("keeps a valid animation mode and falls back on unknown ones", () => {
		expect(normalizeGlobalSettings({ animationMode: "off" }).animationMode).toBe("off");
		expect(normalizeGlobalSettings({ animationMode: "subtle" }).animationMode).toBe("subtle");
		expect(normalizeGlobalSettings({ animationMode: "cinematic" as never }).animationMode).toBe("full");
	});

	it("drops the removed API key and time zone settings", () => {
		const globals = normalizeGlobalSettings({ apiKey: "abc", timezone: "Europe/Berlin" } as never);
		expect("apiKey" in globals).toBe(false);
		expect("timezone" in globals).toBe(false);
	});

	it("shows the UI-safe view without secrets", () => {
		const safe = toSafeGlobalSettings(normalizeGlobalSettings({ profileId: "p" }));
		expect(safe.profileId).toBe("p");
		expect(JSON.stringify(safe)).not.toContain("apiKey");
	});
});

describe("systemTimeZone", () => {
	it("always resolves to the computer's zone", () => {
		expect(systemTimeZone().length).toBeGreaterThan(0);
	});
});

describe("validateGlobalSettings", () => {
	it("reports a missing profile as a warning", () => {
		const issues = validateGlobalSettings(normalizeGlobalSettings({}));
		expect(issues.map((issue) => issue.field)).toEqual(["profile"]);
		expect(issues[0]?.severity).toBe("warning");
	});

	it("passes a complete configuration", () => {
		const issues = validateGlobalSettings(normalizeGlobalSettings({ profileId: "p", refreshInterval: 60 }));
		expect(issues).toEqual([]);
	});
});
