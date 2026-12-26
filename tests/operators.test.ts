import { describe, expect, it } from "vitest";

import type { ProfileOperatorStatsEntity } from "../src/api/types";
import { mergeOperatorRecords, operatorKd, topOperator } from "../src/statistics/operators";
import { configFixture } from "./fixtures/stats-cc";

function entry(operator: string, rounds: number, overrides: Partial<ProfileOperatorStatsEntity> = {}) {
	return {
		operator,
		rounds_played: rounds,
		wins: 0,
		losses: 0,
		kills: 0,
		deaths: 0,
		headshots: 0,
		assists: 0,
		...overrides,
	} satisfies ProfileOperatorStatsEntity;
}

describe("topOperator", () => {
	it("picks the operator with the most rounds on the requested side", () => {
		const records = mergeOperatorRecords([
			entry("thermite", 45, { kills: 24, deaths: 29 }),
			entry("ace", 30, { kills: 20, deaths: 15 }),
			entry("bandit", 50, { kills: 28, deaths: 27 }),
			entry("smoke", 10, { kills: 5, deaths: 8 }),
		]);

		const attacker = topOperator(records, configFixture, "attacker");
		expect(attacker?.operator).toBe("thermite");
		expect(attacker?.display).toBe("Thermite");
		const defender = topOperator(records, configFixture, "defender");
		expect(defender?.operator).toBe("bandit");
		expect(defender?.display).toBe("Bandit");
	});

	it("returns null when the player has no rounds on that side", () => {
		const records = mergeOperatorRecords([entry("thermite", 20)]);
		expect(topOperator(records, configFixture, "defender")).toBeNull();
	});

	it("ignores operators with zero rounds and breaks ties steadily", () => {
		const records = mergeOperatorRecords([
			entry("thermite", 0),
			entry("ace", 10, { kills: 5 }),
			entry("thermite", 10, { kills: 4 }),
		]);
		const top = topOperator(records, configFixture, "attacker");
		expect(top?.operator).toBe("ace");
	});

	it("sums the same operator across boards and drops operators the config lacks", () => {
		const records = mergeOperatorRecords([
			entry("thermite", 20, { wins: 10, kills: 10, deaths: 10 }),
			entry("thermite", 25, { wins: 12, kills: 14, deaths: 19 }),
			entry("unknown-op", 100),
		]);
		const thermite = records.find((record) => record.operator === "thermite");
		expect(thermite).toMatchObject({ roundsPlayed: 45, wins: 22, kills: 24, deaths: 29 });
		expect(topOperator(records, configFixture, "attacker")?.display).toBe("Thermite");
	});

	it("formats the operator K/D with the no-deaths rule", () => {
		expect(operatorKd({ kills: 24, deaths: 29 })).toBeCloseTo(0.827);
		expect(operatorKd({ kills: 7, deaths: 0 })).toBe(7);
	});
});
