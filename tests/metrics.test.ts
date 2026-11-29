import { describe, expect, it } from "vitest";

import { computeMetric, type MetricInput } from "../src/statistics/metrics";
import type { ProfileSummaryEntity } from "../src/api/types";
import { summaryFixture } from "./fixtures/stats-cc";

function input(overrides: Partial<MetricInput> = {}): MetricInput {
	return {
		summary: { ...summaryFixture },
		rpSupported: true,
		...overrides,
	};
}

function emptySummary(overrides: Partial<ProfileSummaryEntity> = {}): ProfileSummaryEntity {
	return {
		matches: 0,
		wins: 0,
		losses: 0,
		abandons: 0,
		draws: 0,
		kills: 0,
		deaths: 0,
		rank_points_delta: 0,
		streak: 0,
		...overrides,
	};
}

describe("computeMetric", () => {
	it("computes K/D as kills divided by deaths", () => {
		expect(computeMetric("kd", input())).toEqual({ ok: true, value: { kind: "ratio", value: 1.42, deaths: 100 } });
	});

	it("shows the kill count when there are no deaths", () => {
		const result = computeMetric("kd", input({ summary: emptySummary({ matches: 2, kills: 17, deaths: 0 }) }));
		expect(result).toEqual({ ok: true, value: { kind: "ratio", value: 17, deaths: 0 } });
	});

	it("reports no data with an empty window", () => {
		expect(computeMetric("kd", input({ summary: emptySummary() }))).toEqual({ ok: false, reason: "no-data" });
	});

	it("returns wins and losses", () => {
		expect(computeMetric("wl", input())).toEqual({ ok: true, value: { kind: "record", wins: 12, losses: 7 } });
	});

	it("reports the streak the window ends on, signed", () => {
		expect(computeMetric("streak", input())).toEqual({ ok: true, value: { kind: "streak", value: 3 } });
		expect(computeMetric("streak", input({ summary: emptySummary({ matches: 4, streak: -2 }) }))).toEqual({
			ok: true,
			value: { kind: "streak", value: -2 },
		});
		expect(computeMetric("streak", input({ summary: emptySummary({ matches: 1, streak: 0 }) }))).toEqual({
			ok: true,
			value: { kind: "streak", value: 0 },
		});
		expect(computeMetric("streak", input({ summary: emptySummary() }))).toEqual({ ok: false, reason: "no-data" });
	});

	it("computes kills per match", () => {
		const result = computeMetric("kpm", input());
		expect(result.ok).toBe(true);
		if (!result.ok || result.value.kind !== "average") throw new Error("expected an average");
		expect(result.value.value).toBeCloseTo(7.1, 5);
	});

	it("reports no KPM without matches", () => {
		expect(computeMetric("kpm", input({ summary: emptySummary() }))).toEqual({ ok: false, reason: "no-data" });
	});

	it("computes win rate over every counted match", () => {
		const result = computeMetric("win-rate", input());
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.value.kind).toBe("percent");
		expect(result.value.kind === "percent" ? result.value.value : 0).toBeCloseTo(60, 5);
	});

	it("computes win rate including abandons and draws in the denominator", () => {
		const result = computeMetric(
			"win-rate",
			input({ summary: emptySummary({ matches: 10, wins: 5, losses: 3, draws: 1, abandons: 1 }) }),
		);
		expect(result).toEqual({ ok: true, value: { kind: "percent", value: 50 } });
	});

	it("reports the rank-point delta, including losses and zero", () => {
		expect(computeMetric("rp-change", input())).toEqual({
			ok: true,
			value: { kind: "delta", value: 124 },
		});
		expect(
			computeMetric("rp-change", input({ summary: emptySummary({ matches: 3, rank_points_delta: -37 }) })),
		).toEqual({ ok: true, value: { kind: "delta", value: -37 } });
		expect(computeMetric("rp-change", input({ summary: emptySummary({ matches: 1, rank_points_delta: 0 }) }))).toEqual({
			ok: true,
			value: { kind: "delta", value: 0 },
		});
	});

	it("marks RP unsupported on a playlist that moves no rank points", () => {
		expect(computeMetric("rp-change", input({ rpSupported: false }))).toEqual({
			ok: false,
			reason: "unsupported-playlist",
		});
	});

	it("returns kills, deaths and matches", () => {
		expect(computeMetric("kills", input())).toEqual({ ok: true, value: { kind: "count", value: 142 } });
		expect(computeMetric("deaths", input())).toEqual({ ok: true, value: { kind: "count", value: 100 } });
		expect(computeMetric("matches", input())).toEqual({ ok: true, value: { kind: "count", value: 20 } });
	});

	it("returns zero kills as a real value when matches were played", () => {
		expect(computeMetric("kills", input({ summary: emptySummary({ matches: 1, deaths: 4 }) }))).toEqual({
			ok: true,
			value: { kind: "count", value: 0 },
		});
	});

	it("computes headshot percentage from match totals", () => {
		const result = computeMetric(
			"headshot-percentage",
			input({ headshots: { headshots: 11, kills: 24, matches: 3, complete: true } }),
		);
		expect(result.ok && result.value.kind === "percent" ? result.value.value : 0).toBeCloseTo(45.833, 2);
	});

	it("withholds headshot percentage when the history is incomplete", () => {
		expect(
			computeMetric(
				"headshot-percentage",
				input({ headshots: { headshots: 10, kills: 20, matches: 4, complete: false } }),
			),
		).toEqual({ ok: false, reason: "insufficient-data" });
	});

	it("reports no data for headshots without kills", () => {
		expect(
			computeMetric(
				"headshot-percentage",
				input({ headshots: { headshots: 0, kills: 0, matches: 0, complete: true } }),
			),
		).toEqual({ ok: false, reason: "no-data" });
	});

	it("treats null and non-numeric counters as no data instead of NaN", () => {
		const summary = {
			...emptySummary({ matches: 1 }),
			kills: null,
			deaths: undefined,
		} as unknown as ProfileSummaryEntity;
		expect(computeMetric("kd", input({ summary }))).toEqual({ ok: false, reason: "no-data" });
		expect(computeMetric("matches", input({ summary }))).toEqual({ ok: true, value: { kind: "count", value: 1 } });
	});

	it("ignores negative counters", () => {
		const summary = emptySummary({ matches: 5, kills: -3, deaths: -2 });
		expect(computeMetric("kd", input({ summary }))).toEqual({
			ok: true,
			value: { kind: "ratio", value: 0, deaths: 0 },
		});
	});
});
