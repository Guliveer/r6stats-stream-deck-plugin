import { MATCH_FIELD_LABELS, matchCaption, type MatchField, type MatchSummary } from "../statistics/last-match";
import type { KeyView, KeyTone } from "./view";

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
	backgroundColor?: string;
}

/** Same visual language as the statistic keys, fed by the last match. */
export function buildMatchKeyView(input: MatchKeyViewInput): KeyView {
	const { summary, field } = input;
	return {
		label: MATCH_FIELD_LABELS[field],
		value: summary.values[field],
		caption: matchCaption(summary, field),
		period: "LAST MATCH",
		tone: toneFor(summary, field),
		style: "label-value",
		backgroundColor: input.backgroundColor ?? "",
	};
}

export type { MatchField, MatchSummary };
