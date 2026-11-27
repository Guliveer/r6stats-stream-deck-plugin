import { describe, expect, it } from "vitest";

import {
	CYCLE_FIELDS,
	CYCLE_FIELD_NAMES,
	cycledSettings,
	nextCycleValue,
	normalizeCycleFields,
} from "../src/settings/cycle-settings";
import { DEFAULT_KEY_SETTINGS } from "../src/settings/types";

describe("normalizeCycleFields", () => {
	it("keeps known fields once and in the given order", () => {
		expect(normalizeCycleFields(["period", "metric", "period"])).toEqual(["period", "metric"]);
	});

	it("drops unknown values and non-arrays", () => {
		expect(normalizeCycleFields(["metric", "player", 7])).toEqual(["metric"]);
		expect(normalizeCycleFields(undefined)).toEqual([]);
		expect(normalizeCycleFields("metric")).toEqual([]);
	});

	it("covers every settable field", () => {
		expect(CYCLE_FIELDS).toEqual(["metric", "period", "playlist", "displayStyle"]);
		for (const field of CYCLE_FIELDS) expect(CYCLE_FIELD_NAMES[field]).toBeTruthy();
	});
});

describe("nextCycleValue", () => {
	it("advances and wraps around", () => {
		expect(nextCycleValue("metric", "kd")).toBe("rp-change");
		expect(nextCycleValue("metric", "headshot-percentage")).toBe("rank");
		expect(nextCycleValue("metric", "peak-rank")).toBe("kd");
		expect(nextCycleValue("period", "24h")).toBe("today");
		expect(nextCycleValue("displayStyle", "label-value")).toBe("gauge");
		expect(nextCycleValue("displayStyle", "gauge")).toBe("value");
	});

	it("starts at the first value when the current one is unknown", () => {
		expect(nextCycleValue("playlist", "casual")).toBe("all");
	});
});

describe("cycledSettings", () => {
	it("advances only the selected fields", () => {
		const patch = cycledSettings({ ...DEFAULT_KEY_SETTINGS, metric: "kd", period: "24h", playlist: "ranked" }, [
			"metric",
			"period",
		]);
		expect(patch).toEqual({ metric: "rp-change", period: "today" });
	});

	it("returns an empty patch when nothing is selected", () => {
		expect(cycledSettings(DEFAULT_KEY_SETTINGS, [])).toEqual({});
	});
});
