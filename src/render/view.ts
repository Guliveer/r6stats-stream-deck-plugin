import type { ApiErrorKind } from "../api/errors";
import {
	isGaugeMetric,
	METRIC_LABELS,
	PERIOD_LABELS,
	PLAYLIST_CAPTIONS,
	type DisplayStyle,
	type MetricId,
} from "../settings/types";
import type { NormalizedKeySettings } from "../settings/types";
import { numericMetricValue, type MetricResult, type MetricValue } from "../statistics/metrics";
import { formatMetricValue } from "./format";

/** Visual emphasis for the key's accent indicator. */
export type KeyTone = "default" | "positive" | "negative" | "muted" | "warning" | "error";

export interface KeyGauge {
	value: number;
	min: number;
	max: number;
}

export interface KeyView {
	label: string;
	value: string;
	caption: string;
	period: string;
	tone: KeyTone;
	style: DisplayStyle;
	/** `""` keeps the default dark gradient. */
	backgroundColor?: string;
	/** Present when the view is a gauge ring with a usable range. */
	gauge?: KeyGauge;
}

export interface KeyBounds {
	min: number;
	max: number;
}

export interface KeyErrorInfo {
	kind: ApiErrorKind;
	retryAfterSeconds?: number;
}

export interface KeyViewInput {
	profileSelected: boolean;
	settings: NormalizedKeySettings;
	loading: boolean;
	error?: KeyErrorInfo | null;
	metricResult?: MetricResult | null;
	/** Minimum and maximum of the metric inside the same period, when requested. */
	bounds?: KeyBounds | null;
}

const METRIC_TONES: Partial<Record<MetricId, KeyTone>> = { "rp-change": "default" };

function gaugeFor(
	settings: NormalizedKeySettings,
	value: MetricValue,
	bounds: KeyBounds | null | undefined,
): KeyGauge | undefined {
	if (settings.displayStyle !== "gauge" || !isGaugeMetric(settings.metric)) return undefined;
	const numeric = numericMetricValue(value);
	if (numeric === null) return undefined;
	const manual =
		settings.gaugeRange === "manual" && settings.gaugeMin !== null && settings.gaugeMax !== null
			? { min: settings.gaugeMin, max: settings.gaugeMax }
			: null;
	const range = manual ?? bounds ?? null;
	// Equal ends are allowed (e.g. a single day of data): the ring centres itself.
	if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max) || range.max < range.min) {
		return undefined;
	}
	return { value: numeric, min: range.min, max: range.max };
}

function captionFor(settings: NormalizedKeySettings): string {
	const period = PERIOD_LABELS[settings.period];
	// The playlist matters for every filter except "all", otherwise a quick-match
	// key looks identical to an all-playlists key.
	const playlist = PLAYLIST_CAPTIONS[settings.playlist];
	return playlist ? `${period} · ${playlist}` : period;
}

function stateView(
	settings: NormalizedKeySettings,
	label: string,
	value: string,
	caption: string,
	tone: KeyTone,
): KeyView {
	return {
		label,
		value,
		caption,
		period: PERIOD_LABELS[settings.period],
		tone,
		style: settings.displayStyle,
		backgroundColor: settings.backgroundColor,
	};
}

function errorView(settings: NormalizedKeySettings, error: KeyErrorInfo): KeyView {
	switch (error.kind) {
		case "unauthorized":
			return stateView(settings, "ACCESS", "DENIED", "Stats.CC refused", "error");
		case "missing_scope":
			return stateView(settings, "ACCESS", "LIMITED", "Stats.CC permissions", "error");
		case "rate_limited": {
			const wait = error.retryAfterSeconds;
			return stateView(
				settings,
				"RATE LIMIT",
				wait && wait > 0 ? `WAIT ${Math.round(wait)}S` : "WAIT",
				"Stats.CC quota",
				"warning",
			);
		}
		case "not_found":
			return stateView(settings, "PROFILE", "NOT FOUND", "Check the player", "error");
		case "network":
			return stateView(settings, "OFFLINE", "NO CONNECTION", "Press to retry", "error");
		case "timeout":
			return stateView(settings, "TIMEOUT", "STATS.CC", "Press to retry", "error");
		case "server":
			return stateView(settings, "STATS.CC", "ERROR", "Press to retry", "error");
		case "invalid_response":
			return stateView(settings, "BAD DATA", "RESPONSE", "Press to retry", "error");
		case "validation":
			return stateView(settings, "SETTINGS", "INVALID", "Check key settings", "error");
		default:
			return stateView(settings, "ERROR", "TRY AGAIN", "Press to retry", "error");
	}
}

/**
 * Turns settings plus a metric result into the small, render-ready model used by
 * the SVG generator. Pure: no I/O, no Stream Deck calls.
 */
export function buildKeyView(input: KeyViewInput): KeyView {
	const { settings } = input;

	if (!input.profileSelected) {
		return stateView(settings, "R6 STATS", "SET UP", "Choose a player", "warning");
	}
	if (input.error) {
		return errorView(settings, input.error);
	}

	const label = METRIC_LABELS[settings.metric];
	const caption = captionFor(settings);

	if (input.loading || !input.metricResult) {
		return stateView(settings, label, "…", caption, "muted");
	}

	const result = input.metricResult;
	if (!result.ok) {
		switch (result.reason) {
			case "no-data":
				return stateView(settings, label, "—", "No matches", "muted");
			case "unsupported-playlist":
				return stateView(settings, label, "N/A", "Not ranked", "warning");
			case "insufficient-data":
				return stateView(settings, label, "N/A", "History limit", "warning");
		}
	}

	let tone: KeyTone = METRIC_TONES[settings.metric] ?? "default";
	if (result.value.kind === "delta") {
		tone = result.value.value > 0 ? "positive" : result.value.value < 0 ? "negative" : "muted";
	}

	const view = stateView(settings, label, formatMetricValue(result.value), caption, tone);
	const gauge = gaugeFor(settings, result.value, input.bounds);
	if (gauge) view.gauge = gauge;
	return view;
}
