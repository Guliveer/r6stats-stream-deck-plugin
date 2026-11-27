import {
	DISPLAY_STYLES,
	METRIC_IDS,
	PERIOD_IDS,
	PLAYLIST_FILTERS,
	type DisplayStyle,
	type MetricId,
	type NormalizedKeySettings,
	type PeriodId,
	type PlaylistFilter,
} from "./types";

/** Key settings that can rotate each time the key is pressed. */
export const CYCLE_FIELDS = ["metric", "period", "playlist", "displayStyle"] as const;

export type CycleField = (typeof CYCLE_FIELDS)[number];

export const CYCLE_FIELD_NAMES: Record<CycleField, string> = {
	metric: "Statistic",
	period: "Time range",
	playlist: "Playlist / game mode",
	displayStyle: "Display style",
};

export const CYCLE_FIELD_VALUES: Record<CycleField, readonly string[]> = {
	metric: METRIC_IDS,
	period: PERIOD_IDS,
	playlist: PLAYLIST_FILTERS,
	displayStyle: DISPLAY_STYLES,
};

export function isCycleField(value: unknown): value is CycleField {
	return typeof value === "string" && (CYCLE_FIELDS as readonly string[]).includes(value);
}

/** Ordered, duplicate-free field list; unknown values are dropped. */
export function normalizeCycleFields(value: unknown): CycleField[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<CycleField>();
	for (const entry of value) {
		if (isCycleField(entry)) seen.add(entry);
	}
	return [...seen];
}

/** Next value of one setting, wrapping around the documented order. */
export function nextCycleValue(field: CycleField, current: string): string {
	const values = CYCLE_FIELD_VALUES[field];
	const index = values.indexOf(current);
	return values[(index + 1) % values.length] ?? values[0] ?? current;
}

export interface CycledKeySettings {
	metric?: MetricId;
	period?: PeriodId;
	playlist?: PlaylistFilter;
	displayStyle?: DisplayStyle;
}

/**
 * The settings patch produced by one press: every selected field advances by one
 * step. Fields the user did not select keep their current value.
 */
export function cycledSettings(settings: NormalizedKeySettings, fields: readonly CycleField[]): CycledKeySettings {
	const patch: CycledKeySettings = {};
	for (const field of fields) {
		switch (field) {
			case "metric":
				patch.metric = nextCycleValue("metric", settings.metric) as MetricId;
				break;
			case "period":
				patch.period = nextCycleValue("period", settings.period) as PeriodId;
				break;
			case "playlist":
				patch.playlist = nextCycleValue("playlist", settings.playlist) as PlaylistFilter;
				break;
			case "displayStyle":
				patch.displayStyle = nextCycleValue("displayStyle", settings.displayStyle) as DisplayStyle;
				break;
		}
	}
	return patch;
}

/** Human-readable current position, used by the inspector preview. */
export function cycleSummary(settings: NormalizedKeySettings, fields: readonly CycleField[]): string {
	if (fields.length === 0) return "Nothing selected: the key only refreshes.";
	return fields
		.map((field) => `${CYCLE_FIELD_NAMES[field]}: ${nextCycleValue(field, String(settings[field]))}`)
		.join(" · ");
}
