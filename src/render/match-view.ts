import type { NormalizedMatchSettings } from "../settings/match-settings";
import {
	MATCH_FIELD_LABELS,
	MATCH_FIELD_METRICS,
	matchCaption,
	matchFieldNumber,
	type MatchField,
	type MatchSummary,
} from "../statistics/last-match";
import { manualGaugeBounds, resolveGauge, type KeyBounds, type KeyTone, type KeyView } from "./view";

function toneFor(summary: MatchSummary, field: MatchField): KeyTone {
	if (field === "rp") {
		const raw = summary.values.rp;
		if (raw.startsWith("-")) return "negative";
		if (raw.startsWith("+")) return "positive";
		return "muted";
	}
	switch (summary.result) {
		case "win":
			return "positive";
		case "loss":
			return "negative";
		case "abandon":
			return "warning";
		case "draw":
			return "muted";
		default:
			return "default";
	}
}

export interface MatchKeyViewInput {
	summary: MatchSummary;
	field: MatchField;
	settings: NormalizedMatchSettings;
	/** Ends of the chosen gauge range preset, when the key asked for them. */
	bounds?: KeyBounds | null;
}

/** Same visual language as the statistic keys, fed by the last match. */
export function buildMatchKeyView(input: MatchKeyViewInput): KeyView {
	const { summary, field, settings } = input;
	const metric = MATCH_FIELD_METRICS[field];
	const gauge =
		settings.displayStyle === "gauge"
			? resolveGauge(metric ? matchFieldNumber(summary, field) : null, {
					manual: manualGaugeBounds(settings),
					bounds: input.bounds ?? null,
				})
			: undefined;

	const view: KeyView = {
		label: MATCH_FIELD_LABELS[field],
		value: summary.values[field],
		caption: matchCaption(summary, field),
		period: "LAST MATCH",
		tone: toneFor(summary, field),
		// Only the numeric fields can be a ring; the rest keep the label layout.
		style: settings.displayStyle === "gauge" && !gauge ? "label-value" : settings.displayStyle,
		backgroundColor: settings.backgroundColor,
	};
	if (gauge?.gauge) {
		view.gauge = gauge.gauge;
	} else if (gauge?.rangeMissing) {
		view.rangeMissing = true;
		view.caption = "NO RANGE";
	}
	if (metric) {
		const value = matchFieldNumber(summary, field);
		if (value !== null) {
			view.numeric =
				metric === "kd"
					? { value, kind: "ratio", deaths: Number(summary.values.deaths) || 0 }
					: { value, kind: "count" };
		}
	}
	return view;
}

export type { MatchField, MatchSummary };
