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

/** A value the key can interpolate between refreshes, with its formatter family. */
export type KeyNumberKind = "ratio" | "percent" | "delta" | "count" | "average";

export interface KeyNumber {
	value: number;
	kind: KeyNumberKind;
	/** K/D only: the no-deaths formatting rule needs the death count. */
	deaths?: number;
}

export interface KeyGauge {
	value: number;
	min: number;
	max: number;
}

/** Icon painted at the top centre of a key, above the bottom lines. */
export interface KeyIcon {
	/** Bitmap source such as a WebP data URI, drawn with an SVG image element. */
	dataUri?: string;
	/** Inline vector icon, drawn as paths transformed into the icon box. */
	vector?: { viewBox: string; content: string };
}

/** One centred text line under a key's icon. */
export interface KeyLine {
	text: string;
	/** `title` is bold and bright; `caption` is smaller and muted. */
	role: "title" | "caption";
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
	/**
	 * Gauge style without a usable range: the ring is drawn empty and the caption
	 * says so, instead of silently looking like the label layout.
	 */
	rangeMissing?: boolean;
	/** Numeric value behind `value`, used by the motion system. */
	numeric?: KeyNumber;
	/** Smallest font size the value may shrink to before it scrolls. */
	valueMinimum?: number;
	/** Shrink every run (label, value and caption) until it fits, never scroll. */
	fitText?: boolean;
	/** One frame of post-change feedback: the value is tinted briefly. */
	direction?: "up" | "down";
	/** Icon top-centre of the key; when set, the bottom text uses `lines`. */
	icon?: KeyIcon;
	/** Bottom-centre text lines of an icon key, top to bottom. */
	lines?: KeyLine[];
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
	/**
	 * Caption of the value view, for a rotating Any Ranked key that names the board
	 * on screen. State views (no data, an error) keep their own text.
	 */
	captionOverride?: string;
	/**
	 * Board of a rotating Any Ranked key for the gauge ring's free corner: a ring has
	 * no caption line, so the board takes the slot the period would use.
	 */
	boardLabel?: string;
}

const METRIC_TONES: Partial<Record<MetricId, KeyTone>> = { "rp-change": "default" };

/** Where a ring's ends may come from: custom ends win over the computed ones. */
export interface GaugeRangeInput {
	manual: KeyBounds | null;
	bounds: KeyBounds | null | undefined;
}

export interface GaugeOutcome {
	gauge?: KeyGauge;
	/** The ring can be drawn, but no range could be resolved for it. */
	rangeMissing: boolean;
}

/**
 * Places one number on a ring. `undefined` means "not a gauge" (nothing to
 * place); a missing range keeps the ring visible so the style is still obvious.
 */
export function resolveGauge(value: number | null, range: GaugeRangeInput): GaugeOutcome | undefined {
	if (value === null || !Number.isFinite(value)) return undefined;
	const ends = range.manual ?? range.bounds ?? null;
	// Equal ends are allowed (e.g. a single day of data): the ring centres itself.
	if (!ends || !Number.isFinite(ends.min) || !Number.isFinite(ends.max) || ends.max < ends.min) {
		return { rangeMissing: true };
	}
	return { gauge: { value, min: ends.min, max: ends.max }, rangeMissing: false };
}

/** Custom ends only when both were entered; a half-filled range is ignored. */
export function manualGaugeBounds(settings: {
	gaugeRange: string;
	gaugeMin: number | null;
	gaugeMax: number | null;
}): KeyBounds | null {
	if (settings.gaugeRange !== "manual") return null;
	if (settings.gaugeMin === null || settings.gaugeMax === null) return null;
	return { min: settings.gaugeMin, max: settings.gaugeMax };
}

function gaugeFor(
	settings: NormalizedKeySettings,
	value: MetricValue,
	bounds: KeyBounds | null | undefined,
): GaugeOutcome | undefined {
	if (settings.displayStyle !== "gauge" || !isGaugeMetric(settings.metric)) return undefined;
	return resolveGauge(numericMetricValue(value), { manual: manualGaugeBounds(settings), bounds });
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
			return stateView(settings, "NETWORK", "OFFLINE", "Press to retry", "error");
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
	const caption = input.captionOverride ?? captionFor(settings);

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
	if (result.value.kind === "delta" || result.value.kind === "streak") {
		tone = result.value.value > 0 ? "positive" : result.value.value < 0 ? "negative" : "muted";
	}

	const view = stateView(settings, label, formatMetricValue(result.value), caption, tone);
	if (result.value.kind !== "record" && result.value.kind !== "streak") {
		const numeric = result.value;
		view.numeric =
			numeric.kind === "ratio"
				? { value: numeric.value, kind: "ratio", deaths: numeric.deaths }
				: { value: numeric.value, kind: numeric.kind };
	}
	const gauge = gaugeFor(settings, result.value, input.bounds);
	if (gauge?.gauge) {
		view.gauge = gauge.gauge;
		// The ring fills the face below the label, so the board is named where the
		// period normally sits: a rotating value would otherwise be unattributed.
		if (input.boardLabel) view.period = input.boardLabel;
	} else if (gauge?.rangeMissing) {
		view.rangeMissing = true;
		view.caption = "NO RANGE";
	}
	return view;
}
