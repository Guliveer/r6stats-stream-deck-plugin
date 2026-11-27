import { describe, expect, it } from "vitest";

import { configFixture, makeMatch } from "./fixtures/stats-cc";
import {
	matchCaption,
	matchLine,
	normalizeMatchFields,
	MATCH_FIELDS,
	summarizeMatch,
} from "../src/statistics/last-match";
import { normalizeMatchSettings } from "../src/settings/match-settings";

describe("summarizeMatch", () => {
	it("turns a match into display values", () => {
		const summary = summarizeMatch(makeMatch({ kills: 8, deaths: 5, headshots: 4 }), configFixture);
		expect(summary.result).toBe("win");
		expect(summary.resultLabel).toBe("WIN");
		expect(summary.values.kda).toBe("8/5/2");
		expect(summary.values.kd).toBe("1.60");
		expect(summary.values.score).toBe("4:2");
		expect(summary.values.rp).toBe("+87");
		expect(summary.values.map).toBe("Club House");
		expect(summary.values.mode).toBe("Ranked Bomb");
		// Rounds won/lost is the same data as the score, so it is not a separate field.
		expect("rounds" in summary.values).toBe(false);
		expect(summary.caption).toBe("Club House · WIN");
	});

	it("uses the kill count for K/D without deaths", () => {
		const summary = summarizeMatch(makeMatch({ kills: 7, deaths: 0 }), configFixture);
		expect(summary.values.kd).toBe("7");
	});

	it("reports missing values instead of inventing numbers", () => {
		const match = makeMatch();
		match.ranked_session = null;
		const summary = summarizeMatch(match, configFixture);
		expect(summary.values.rp).toBe("—");
	});

	it("humanizes unknown slugs", () => {
		const match = makeMatch();
		match.map = "fortress";
		match.mode = "unknown-mode";
		const summary = summarizeMatch(match, configFixture);
		expect(summary.values.map).toBe("Fortress");
		expect(summary.values.mode).toBe("Unknown Mode");
	});
});

describe("matchLine", () => {
	it("joins the selected fields and skips missing values", () => {
		const summary = summarizeMatch(makeMatch(), configFixture);
		expect(matchLine(summary, ["kda", "rp"])).toBe("8/5/2 · +87");
	});

	it("truncates a long line", () => {
		const summary = summarizeMatch(makeMatch(), configFixture);
		const line = matchLine(summary, MATCH_FIELDS, 12);
		expect(line.length).toBeLessThanOrEqual(12);
		expect(line.endsWith("…")).toBe(true);
	});

	it("never splits a surrogate pair when truncating", () => {
		const summary = summarizeMatch(makeMatch(), configFixture);
		summary.values.kda = "😀".repeat(20);
		const line = matchLine(summary, ["kda"], 5);
		// A split surrogate pair would leave a high surrogate without its low half.
		expect(line).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
		expect([...line].length).toBeLessThanOrEqual(5);
		expect(line.endsWith("…")).toBe(true);
	});
});

describe("matchCaption", () => {
	it("describes the map, mode and result", () => {
		const summary = summarizeMatch(makeMatch(), configFixture);
		expect(matchCaption(summary, "kills")).toBe("CLUB HOUSE · WIN");
		expect(matchCaption(summary, "map")).toBe("WIN");
		expect(matchCaption(summary, "rp")).toBe("RANKED");
	});
});

describe("match settings", () => {
	it("normalises the field selection", () => {
		expect(normalizeMatchFields(["kda", "nope", "kda", "rp"], ["kda"])).toEqual(["kda", "rp"]);
		expect(normalizeMatchFields(undefined, ["score"])).toEqual(["score"]);
		expect(normalizeMatchFields([], ["score"])).toEqual(["score"]);
	});

	it("applies defaults and clamps the cycle", () => {
		const settings = normalizeMatchSettings(undefined);
		expect(settings.fields).toEqual(["kda", "rp", "score"]);
		expect(settings.onPress).toBe("refresh");
		expect(settings.playlist).toBe("all");
		expect(normalizeMatchSettings({ onPress: "true" } as never).onPress).toBe("refresh");
		expect(normalizeMatchSettings({ onPress: "statscc" }).onPress).toBe("statscc");
		expect(normalizeMatchSettings({ onPress: "tracker" }).onPress).toBe("tracker");
		expect(normalizeMatchSettings({ onPress: "nope" as never }).onPress).toBe("refresh");
		expect(normalizeMatchSettings({ onPress: "step" }).onPress).toBe("step");
		expect(normalizeMatchSettings({ onPress: "auto" }).onPress).toBe("auto");
		expect(normalizeMatchSettings({ onPress: "refresh" }).onPress).toBe("refresh");
		// Older auto-cycle settings are migrated into the single On click choice.
		expect(normalizeMatchSettings({ cycle: true } as never).onPress).toBe("auto");
		expect(normalizeMatchSettings({ cycleSeconds: 1 }).cycleSeconds).toBe(3);
		expect(normalizeMatchSettings({ playlist: "quick-match" }).playlist).toBe("quick-match");
		expect(normalizeMatchSettings({ playlist: "casual" as never }).playlist).toBe("all");
	});
});
