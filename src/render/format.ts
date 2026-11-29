import type { MetricValue } from "../statistics/metrics";

/** K/D with two decimals; Stats.CC's no-deaths convention shows the kill count. */
export function formatRatio(value: number, deaths: number): string {
	if (!Number.isFinite(value) || value < 0) return "—";
	if (deaths === 0) return `${Math.round(value)}`;
	return value.toFixed(2);
}

export function formatPercent(value: number): string {
	if (!Number.isFinite(value)) return "—";
	return `${value.toFixed(1)}%`;
}

/** Signed rank-point change: `+124`, `-37`, `0`. */
export function formatDelta(value: number): string {
	if (!Number.isFinite(value)) return "—";
	const rounded = Math.round(value);
	if (rounded === 0) return "0";
	return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

export function formatCount(value: number): string {
	if (!Number.isFinite(value)) return "—";
	return Math.round(value).toLocaleString("en-US");
}

/** Kills per match, always two decimals so the key does not reflow between values. */
export function formatAverage(value: number): string {
	if (!Number.isFinite(value) || value < 0) return "—";
	return value.toFixed(2);
}

/** Signed run: `W3` for three wins in a row, `L2` for two losses or abandons, `0` without one. */
export function formatStreak(value: number): string {
	if (!Number.isFinite(value)) return "—";
	const run = Math.trunc(value);
	if (run === 0) return "0";
	return run > 0 ? `W${run}` : `L${Math.abs(run)}`;
}

export function formatRecord(wins: number, losses: number): string {
	return `${Math.round(wins)}W / ${Math.round(losses)}L`;
}

export function formatMetricValue(value: MetricValue): string {
	switch (value.kind) {
		case "ratio":
			return formatRatio(value.value, value.deaths);
		case "percent":
			return formatPercent(value.value);
		case "delta":
			return formatDelta(value.value);
		case "count":
			return formatCount(value.value);
		case "average":
			return formatAverage(value.value);
		case "streak":
			return formatStreak(value.value);
		case "record":
			return formatRecord(value.wins, value.losses);
	}
}
