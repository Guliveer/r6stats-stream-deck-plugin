import { describe, expect, it } from "vitest";

import { makeMatch } from "./fixtures/stats-cc";
import { metricBounds } from "../src/statistics/extremes";

const WINDOW = {
	start: new Date("2026-03-08T00:00:00Z"),
	end: new Date("2026-03-11T00:00:00Z"),
	timezone: "UTC",
};

describe("metricBounds", () => {
	it("takes the min and max of the metric across the period's days", () => {
		const bounds = metricBounds(
			[
				makeMatch({ id: "day-1", endedAt: "2026-03-09T10:00:00Z", kills: 10, deaths: 5 }),
				makeMatch({ id: "day-2", endedAt: "2026-03-08T10:00:00Z", kills: 4, deaths: 8 }),
			],
			{ ...WINDOW, metric: "kd" },
		);

		expect(bounds).toEqual({ min: 0.5, max: 2, days: 2 });
	});

	it("ignores matches outside the window and other playlists", () => {
		const bounds = metricBounds(
			[
				makeMatch({ id: "inside", endedAt: "2026-03-09T10:00:00Z", kills: 8, deaths: 8 }),
				makeMatch({ id: "before", endedAt: "2026-03-01T10:00:00Z", kills: 40, deaths: 1 }),
				makeMatch({
					id: "other-playlist",
					endedAt: "2026-03-09T12:00:00Z",
					playlist: "quick-match",
					kills: 40,
					deaths: 1,
				}),
			],
			{ ...WINDOW, playlistSlug: "ranked", metric: "kd" },
		);

		expect(bounds).toEqual({ min: 1, max: 1, days: 1 });
	});

	it("skips days without ranked sessions for RP change", () => {
		const withoutRanks = makeMatch({ id: "no-ranks", endedAt: "2026-03-09T10:00:00Z" });
		withoutRanks.ranked_session = null;
		const bounds = metricBounds([withoutRanks, makeMatch({ id: "ranked", endedAt: "2026-03-08T10:00:00Z" })], {
			...WINDOW,
			metric: "rp-change",
		});

		expect(bounds).toEqual({ min: 87, max: 87, days: 1 });
	});

	it("returns nothing when no bucket has data", () => {
		expect(metricBounds([], { ...WINDOW, metric: "kd" })).toBeUndefined();
	});
});
