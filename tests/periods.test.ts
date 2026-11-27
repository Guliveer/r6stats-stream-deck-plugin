import { describe, expect, it } from "vitest";

import {
	ceilToHour,
	floorToHour,
	resolveWindow,
	startOfDayInTimeZone,
	timeZoneOffsetMs,
} from "../src/statistics/periods";

const NOW = new Date("2026-03-10T14:37:12.000Z");

function expectWindow(result: ReturnType<typeof resolveWindow>) {
	if (!result.ok) throw new Error(`Expected a window, got ${result.reason}`);
	return result.window;
}

describe("time window helpers", () => {
	it("floors and ceils to whole hours", () => {
		expect(floorToHour(NOW).toISOString()).toBe("2026-03-10T14:00:00.000Z");
		expect(ceilToHour(NOW).toISOString()).toBe("2026-03-10T15:00:00.000Z");
		expect(ceilToHour(new Date("2026-03-10T14:00:00.000Z")).toISOString()).toBe("2026-03-10T14:00:00.000Z");
	});

	it("computes the offset of a time zone", () => {
		expect(timeZoneOffsetMs(new Date("2026-01-15T12:00:00Z"), "Europe/Berlin")).toBe(3_600_000);
		expect(timeZoneOffsetMs(new Date("2026-07-15T12:00:00Z"), "Europe/Berlin")).toBe(7_200_000);
	});

	it("starts the local day at local midnight", () => {
		expect(startOfDayInTimeZone(NOW, "Europe/Berlin").toISOString()).toBe("2026-03-09T23:00:00.000Z");
		expect(startOfDayInTimeZone(NOW, "UTC").toISOString()).toBe("2026-03-10T00:00:00.000Z");
		expect(startOfDayInTimeZone(NOW, "America/New_York").toISOString()).toBe("2026-03-10T04:00:00.000Z");
	});
});

describe("resolveWindow", () => {
	it.each([
		["6h", "2026-03-10T08:00:00.000Z"],
		["12h", "2026-03-10T02:00:00.000Z"],
		["24h", "2026-03-09T14:00:00.000Z"],
		["7d", "2026-03-03T14:00:00.000Z"],
		["30d", "2026-02-08T14:00:00.000Z"],
	] as const)("resolves %s as a rolling window aligned to the hour", (period, start) => {
		const window = expectWindow(resolveWindow(period, NOW, "UTC"));
		expect(window.start.toISOString()).toBe(start);
		expect(window.end.toISOString()).toBe("2026-03-10T15:00:00.000Z");
	});

	it("starts Today at local midnight in the configured zone", () => {
		const window = expectWindow(resolveWindow("today", NOW, "Europe/Berlin"));
		expect(window.start.toISOString()).toBe("2026-03-09T23:00:00.000Z");
		expect(window.end.toISOString()).toBe("2026-03-10T15:00:00.000Z");
	});

	it("uses the season start published by Stats.CC", () => {
		const window = expectWindow(resolveWindow("season", NOW, "UTC", "2025-06-03T13:00:00Z"));
		expect(window.start.toISOString()).toBe("2025-06-03T13:00:00.000Z");
		expect(window.end.toISOString()).toBe("2026-03-10T15:00:00.000Z");
	});

	it("reports an unavailable season when the config has no start", () => {
		expect(resolveWindow("season", NOW, "UTC", null)).toEqual({ ok: false, reason: "season-unavailable" });
		expect(resolveWindow("season", NOW, "UTC", "not-a-date")).toEqual({
			ok: false,
			reason: "invalid-season-start",
		});
	});

	it("keeps DST transitions inside the local day", () => {
		// 2026-03-29 is the spring-forward date in the EU: local midnight is 23:00Z the day before.
		const dstNow = new Date("2026-03-29T10:30:00Z");
		const window = expectWindow(resolveWindow("today", dstNow, "Europe/Berlin"));
		expect(window.start.toISOString()).toBe("2026-03-28T23:00:00.000Z");
	});

	it("rejects unknown time zones", () => {
		expect(resolveWindow("today", NOW, "Mars/Olympus_Mons")).toEqual({ ok: false, reason: "invalid-timezone" });
	});

	it("handles a year boundary for Today", () => {
		const window = expectWindow(resolveWindow("today", new Date("2026-01-01T00:15:00Z"), "UTC"));
		expect(window.start.toISOString()).toBe("2026-01-01T00:00:00.000Z");
		expect(window.end.toISOString()).toBe("2026-01-01T01:00:00.000Z");
	});
});
