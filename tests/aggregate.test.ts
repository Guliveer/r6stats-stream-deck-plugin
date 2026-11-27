import { describe, expect, it } from "vitest";

import { aggregateHeadshots } from "../src/statistics/aggregate";
import type { ProfileMatchEntity } from "../src/api/types";
import { makeMatch, matchesFixture } from "./fixtures/stats-cc";

const WINDOW = {
	start: new Date("2025-07-13T00:00:00Z"),
	end: new Date("2025-07-15T00:00:00Z"),
};

describe("aggregateHeadshots", () => {
	it("sums headshots and kills inside the window", () => {
		const totals = aggregateHeadshots(matchesFixture, WINDOW);
		expect(totals).toEqual({ headshots: 11, kills: 24, matches: 3, complete: true });
	});

	it("ignores matches outside the window", () => {
		const totals = aggregateHeadshots([makeMatch({ endedAt: "2025-06-01T12:00:00Z" })], WINDOW);
		expect(totals.matches).toBe(0);
		expect(totals.kills).toBe(0);
	});

	it("treats the window end as exclusive", () => {
		const totals = aggregateHeadshots([makeMatch({ id: "boundary", endedAt: WINDOW.end.toISOString() })], WINDOW);
		expect(totals.matches).toBe(0);
	});

	it("ignores duplicate match ids", () => {
		const match = makeMatch({ id: "duplicate", endedAt: "2025-07-14T10:00:00Z" });
		const totals = aggregateHeadshots([match, { ...match }], WINDOW);
		expect(totals.matches).toBe(1);
		expect(totals.kills).toBe(8);
	});

	it("skips matches from another playlist", () => {
		const totals = aggregateHeadshots(
			[
				makeMatch({ id: "a", endedAt: "2025-07-14T10:00:00Z", playlist: "quick-match" }),
				makeMatch({ id: "b", endedAt: "2025-07-14T11:00:00Z", playlist: "ranked" }),
			],
			{ ...WINDOW, playlistSlug: "ranked" },
		);
		expect(totals.matches).toBe(1);
	});

	it("skips cancelled and voided matches", () => {
		const totals = aggregateHeadshots(
			[
				makeMatch({ id: "canceled", endedAt: "2025-07-14T10:00:00Z", endReason: "canceled" }),
				makeMatch({ id: "voided", endedAt: "2025-07-14T11:00:00Z", endReason: "invalid" }),
				makeMatch({ id: "ok", endedAt: "2025-07-14T12:00:00Z" }),
			],
			{ ...WINDOW, excludedEndReasons: ["canceled", "invalid"] },
		);
		expect(totals.matches).toBe(1);
	});

	it("skips invalid timestamps", () => {
		const broken = makeMatch({ id: "broken" });
		const totals = aggregateHeadshots([{ ...broken, ended_at: "not-a-date", started_at: "" }], WINDOW);
		expect(totals.matches).toBe(0);
	});

	it("falls back to the start time when the end time is invalid", () => {
		const broken = makeMatch({ id: "start-only", endedAt: "2025-07-14T12:00:00Z" });
		const totals = aggregateHeadshots([{ ...broken, ended_at: "" }], WINDOW);
		expect(totals.matches).toBe(1);
	});

	it("ignores null counters and clamps headshots to kills", () => {
		const match = makeMatch({ id: "odd", endedAt: "2025-07-14T12:00:00Z", kills: 5, headshots: 9 });
		const withNull = {
			...match,
			player_summary: { ...match.player_summary, deaths: null },
		} as unknown as ProfileMatchEntity;
		const totals = aggregateHeadshots([withNull], WINDOW);
		expect(totals.headshots).toBe(5);
		expect(totals.kills).toBe(5);
	});

	it("marks an incomplete history", () => {
		const totals = aggregateHeadshots(matchesFixture, { ...WINDOW, complete: false });
		expect(totals.complete).toBe(false);
	});

	it("returns zeros for an empty history", () => {
		expect(aggregateHeadshots([], WINDOW)).toEqual({ headshots: 0, kills: 0, matches: 0, complete: true });
	});
});
