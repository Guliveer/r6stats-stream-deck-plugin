import type { GaugePreset, PeriodId } from "../settings/types";

/** A resolved, hour-aligned time window and its display label. */
export interface TimeWindow {
	period: PeriodId;
	start: Date;
	end: Date;
}

export type WindowResolution =
	| { ok: true; window: TimeWindow }
	| { ok: false; reason: "season-unavailable" | "invalid-timezone" | "invalid-season-start" };

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Rounds an instant down to the previous whole hour (UTC-aligned). */
export function floorToHour(date: Date): Date {
	return new Date(Math.floor(date.getTime() / HOUR_MS) * HOUR_MS);
}

/** Rounds an instant up to the next whole hour, so the current partial hour is included. */
export function ceilToHour(date: Date): Date {
	return new Date(Math.ceil(date.getTime() / HOUR_MS) * HOUR_MS);
}

/**
 * Offset of `timeZone` at `date`, in milliseconds (local wall clock minus UTC).
 * Implemented with `Intl` so no time zone database dependency is needed.
 */
export function timeZoneOffsetMs(date: Date, timeZone: string): number {
	const formatter = new Intl.DateTimeFormat("en-US", {
		timeZone,
		hourCycle: "h23",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
	const parts = formatter.formatToParts(date);
	const read = (type: Intl.DateTimeFormatPartTypes): number => {
		const part = parts.find((candidate) => candidate.type === type);
		return part ? Number(part.value) : Number.NaN;
	};
	const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
	return asUtc - date.getTime();
}

/**
 * The instant at which the user's local day starts, for the given IANA time zone.
 * Handles DST transitions with a second offset pass.
 */
export function startOfDayInTimeZone(date: Date, timeZone: string): Date {
	const formatter = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const parts = formatter.formatToParts(date);
	const read = (type: Intl.DateTimeFormatPartTypes): number => {
		const part = parts.find((candidate) => candidate.type === type);
		return part ? Number(part.value) : Number.NaN;
	};
	const localMidnightUtc = Date.UTC(read("year"), read("month") - 1, read("day"), 0, 0, 0);
	let instant = localMidnightUtc - timeZoneOffsetMs(new Date(localMidnightUtc), timeZone);
	instant = localMidnightUtc - timeZoneOffsetMs(new Date(instant), timeZone);
	return new Date(instant);
}

const ROLLING_HOURS: Partial<Record<PeriodId, number>> = { "6h": 6, "12h": 12, "24h": 24 };
const ROLLING_DAYS: Partial<Record<PeriodId, number>> = { "7d": 7, "30d": 30 };

/**
 * Resolves a period into concrete instants.
 *
 * - Rolling windows (6h, 12h, 24h, 7d, 30d) end at the current time and start the
 *   given span earlier.
 * - "Today" starts at local midnight in the configured time zone.
 * - "Current season" starts at the season's `started_at` from `GET /v2/config`.
 *
 * Bounds are aligned to whole hours because the Stats.CC summary endpoint floors
 * both bounds to the hour; the end is rounded up so the current hour is included.
 * Times before 00:00 local on a DST day are handled by `startOfDayInTimeZone`.
 */
export function resolveWindow(
	period: PeriodId,
	now: Date,
	timeZone: string,
	seasonStartedAt?: string | null,
): WindowResolution {
	const end = ceilToHour(now);
	let start: Date;

	if (period === "season") {
		if (!seasonStartedAt) return { ok: false, reason: "season-unavailable" };
		const started = new Date(seasonStartedAt);
		if (Number.isNaN(started.getTime())) return { ok: false, reason: "invalid-season-start" };
		start = floorToHour(started);
		if (start.getTime() >= end.getTime()) return { ok: false, reason: "season-unavailable" };
		return { ok: true, window: { period, start, end } };
	}

	if (period === "today") {
		try {
			start = startOfDayInTimeZone(now, timeZone);
		} catch {
			return { ok: false, reason: "invalid-timezone" };
		}
		return { ok: true, window: { period, start, end } };
	}

	const hours = ROLLING_HOURS[period] ?? 0;
	const days = ROLLING_DAYS[period] ?? 0;
	const span = hours * HOUR_MS + days * DAY_MS;
	start = floorToHour(new Date(now.getTime() - span));
	return { ok: true, window: { period, start, end } };
}

/** Earliest instant a gauge preset can look back to: the game's release window. */
export const ALL_TIME_START = new Date("2015-01-01T00:00:00Z");

/**
 * Window used for a gauge preset's minimum and maximum. `season` follows the
 * current season; `all-time` reaches back to the game's first season, bounded by
 * the match-history page cap.
 */
export function resolveRangeWindow(
	range: GaugePreset,
	now: Date,
	timeZone: string,
	seasonStartedAt?: string | null,
): { start: Date; end: Date } | undefined {
	if (range === "all-time") return { start: ALL_TIME_START, end: ceilToHour(now) };
	const period: PeriodId = range === "week" ? "7d" : range === "month" ? "30d" : "season";
	const resolved = resolveWindow(period, now, timeZone, seasonStartedAt);
	return resolved.ok ? resolved.window : undefined;
}

/** Human-readable UTC bounds, used in logs and diagnostics (never contains secrets). */
export function describeWindow(window: TimeWindow): string {
	return `${window.start.toISOString()} → ${window.end.toISOString()}`;
}
