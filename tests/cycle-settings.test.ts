import { describe, expect, it } from "vitest";

import {
	CYCLE_FIELDS,
	CYCLE_FIELD_NAMES,
	cycledSettings,
	nextCycleValue,
	normalizeCycleFields,
} from "../src/settings/cycle-settings";
import { DEFAULT_KEY_SETTINGS, METRIC_IDS, type MetricId } from "../src/settings/types";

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
		expect(nextCycleValue("metric", "peak-rank")).toBe("current-rp");
		expect(nextCycleValue("metric", "peak-rp")).toBe("attack-operator");
		expect(nextCycleValue("metric", "attack-operator")).toBe("defense-operator");
		expect(nextCycleValue("metric", "defense-operator")).toBe("kd");
		expect(nextCycleValue("period", "24h")).toBe("today");
		expect(nextCycleValue("displayStyle", "label-value")).toBe("gauge");
		expect(nextCycleValue("displayStyle", "gauge")).toBe("value");
	});

	it("starts at the first value when the current one is unknown", () => {
		expect(nextCycleValue("playlist", "casual")).toBe("all");
	});
});

describe("cycled display styles", () => {
	it("skips the gauge for statistics without a single value", () => {
		const record = { ...DEFAULT_KEY_SETTINGS, metric: "wl" as const };
		expect(cycledSettings(record, ["displayStyle"]).displayStyle).toBe("value");
		expect(cycledSettings({ ...record, displayStyle: "value" }, ["displayStyle"]).displayStyle).toBe("label-value");
	});

	it("advances through all three styles for a statistic that can be a ring", () => {
		const kd = { ...DEFAULT_KEY_SETTINGS, metric: "kd" as const };
		expect(cycledSettings(kd, ["displayStyle"]).displayStyle).toBe("gauge");
		expect(cycledSettings({ ...kd, displayStyle: "gauge" }, ["displayStyle"]).displayStyle).toBe("value");
		expect(cycledSettings({ ...kd, displayStyle: "value" }, ["displayStyle"]).displayStyle).toBe("label-value");
	});

	it("steps a gauge back to the label layout when the next statistic cannot draw one", () => {
		const patch = cycledSettings({ ...DEFAULT_KEY_SETTINGS, metric: "headshot-percentage", displayStyle: "gauge" }, [
			"metric",
		]);
		expect(patch.metric).toBe("rank");
		expect(patch.displayStyle).toBe("label-value");
		// Every other statistic can be a ring, so the style survives the step.
		expect(cycledSettings({ ...DEFAULT_KEY_SETTINGS, metric: "kd", displayStyle: "gauge" }, ["metric"])).toEqual({
			metric: "rp-change",
		});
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

	it("walks the statistics in the key's own order", () => {
		const order: MetricId[] = [
			"kills",
			"deaths",
			...METRIC_IDS.filter((metric) => metric !== "kills" && metric !== "deaths"),
		];
		const custom = { ...DEFAULT_KEY_SETTINGS, metric: "kills" as const, metricOrder: order };
		expect(cycledSettings(custom, ["metric"]).metric).toBe("deaths");
		expect(cycledSettings({ ...custom, metric: order[order.length - 1]! }, ["metric"]).metric).toBe(order[0]);
	});
});
