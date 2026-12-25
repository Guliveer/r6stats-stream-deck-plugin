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
import { buildKeySvg } from "../src/render/key-image";
import { buildMatchKeyView } from "../src/render/match-view";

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
		expect(summary.values.duration).toBe("20:00");
		// Rounds won/lost is the same data as the score, so it is not a separate field.
		expect("rounds" in summary.values).toBe(false);
		expect(summary.caption).toBe("Club House · WIN");
	});

	it("formats match duration from the API timestamps", () => {
		const match = makeMatch();
		match.started_at = "2025-07-14T18:20:31Z";
		match.ended_at = "2025-07-14T18:42:10Z";
		expect(summarizeMatch(match, configFixture).values.duration).toBe("21:39");
	});

	it("shows a missing duration when API timestamps are invalid", () => {
		const match = makeMatch();
		match.started_at = "not-a-date";
		expect(summarizeMatch(match, configFixture).values.duration).toBe("—");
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

	it("reads the RP of a Solo/Duo match from its own session", () => {
		const summary = summarizeMatch(makeMatch({ playlist: "ranked-solo", soloDelta: -5 }), configFixture);
		expect(summary.values.rp).toBe("-5");
		expect(matchCaption(summary, "rp")).toBe("SOLO/DUO");
	});

	it("reads the RP of a Legend Division match from its own session", () => {
		const summary = summarizeMatch(makeMatch({ playlist: "legend-division", legendDelta: -30 }), configFixture);
		expect(summary.values.rp).toBe("-30");
		expect(matchCaption(summary, "rp")).toBe("LEGEND");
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
		expect(matchCaption(summary, "rp")).toBe("FLEX");
	});

	it("names the board the RP belongs to", () => {
		const solo = summarizeMatch(makeMatch({ playlist: "ranked-solo" }), configFixture);
		expect(matchCaption(solo, "rp")).toBe("SOLO/DUO");
	});
});

describe("last-match key view", () => {
	const summary = summarizeMatch(makeMatch({ kills: 8, deaths: 5 }), configFixture);

	it("draws a ring for a numeric field with a range", () => {
		const settings = normalizeMatchSettings({ fields: ["kd"], displayStyle: "gauge", playlist: "all" });
		const view = buildMatchKeyView({ summary, field: "kd", settings, bounds: { min: 0.5, max: 2 } });
		expect(view.style).toBe("gauge");
		expect(view.gauge).toEqual({ value: 1.6, min: 0.5, max: 2 });
		expect(buildKeySvg(view)).toContain("A 40 40 0 1 1");
	});

	it("prefers custom ends over the preset", () => {
		const settings = normalizeMatchSettings({
			fields: ["kills"],
			displayStyle: "gauge",
			gaugeRange: "manual",
			gaugeMin: 0,
			gaugeMax: 10,
		});
		const view = buildMatchKeyView({ summary, field: "kills", settings, bounds: { min: 1, max: 20 } });
		expect(view.gauge).toEqual({ value: 8, min: 0, max: 10 });
	});

	it("keeps the label layout for fields that are not a number", () => {
		const settings = normalizeMatchSettings({ fields: ["map"], displayStyle: "gauge" });
		const view = buildMatchKeyView({ summary, field: "map", settings, bounds: { min: 0, max: 1 } });
		expect(view.style).toBe("label-value");
		expect(view.gauge).toBeUndefined();
	});

	it("keeps the ring and names the missing range", () => {
		const settings = normalizeMatchSettings({ fields: ["deaths"], displayStyle: "gauge" });
		const view = buildMatchKeyView({ summary, field: "deaths", settings, bounds: null });
		expect(view.rangeMissing).toBe(true);
		expect(view.caption).toBe("NO RANGE");
		expect(buildKeySvg(view)).toContain(">NO RANGE<");
	});
});

describe("match settings", () => {
	it("normalises the field selection", () => {
		expect(normalizeMatchFields(["kda", "nope", "kda", "rp"], ["kda"])).toEqual(["kda", "rp"]);
		expect(normalizeMatchFields(undefined, ["score"])).toEqual(["score"]);
		expect(normalizeMatchFields([], ["score"])).toEqual(["score"]);
	});

	it("normalises the display style and the gauge range", () => {
		expect(
			normalizeMatchSettings({ displayStyle: "gauge", gaugeRange: "manual", gaugeMin: "0", gaugeMax: 2 }),
		).toMatchObject({ displayStyle: "gauge", gaugeRange: "manual", gaugeMin: 0, gaugeMax: 2 });
		expect(normalizeMatchSettings({ displayStyle: "nope" as never, gaugeRange: "nope" as never })).toMatchObject({
			displayStyle: "label-value",
			gaugeRange: "week",
			gaugeMin: null,
			gaugeMax: null,
		});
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
		expect(normalizeMatchSettings({ onPress: "auto" as never }).onPress).toBe("step");
		expect(normalizeMatchSettings({ onPress: "auto" as never }).autoCycle).toBe(true);
		expect(normalizeMatchSettings({ onPress: "refresh" }).onPress).toBe("refresh");
		// Older auto-cycle settings are migrated into the separate checkbox.
		expect(normalizeMatchSettings({ cycle: true } as never).autoCycle).toBe(true);
		expect(normalizeMatchSettings({}).autoCycle).toBe(false);
		expect(normalizeMatchSettings({ autoCycle: true }).onPress).toBe("refresh");
		expect(normalizeMatchSettings({ cycleSeconds: 1 }).cycleSeconds).toBe(3);
		expect(normalizeMatchSettings({ playlist: "quick-match" }).playlist).toBe("quick-match");
		expect(normalizeMatchSettings({ playlist: "casual" as never }).playlist).toBe("all");
	});
});
