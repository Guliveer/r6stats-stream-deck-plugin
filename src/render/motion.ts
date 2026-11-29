import { formatAverage, formatCount, formatDelta, formatPercent, formatRatio } from "./format";
import type { KeyNumber, KeyView } from "./view";
import type { AnimationMode } from "../settings/types";

/**
 * Motion system for the key images. Stream Deck rasterizes an SVG when it is set,
 * and `setImage` does not accept animated formats, so every animation is a short
 * flipbook of full frames. Elgato's plugin guidelines cap programmatic updates at
 * ten per second; 100 ms frames stay exactly at that ceiling and only run while a
 * value is actually changing.
 */
/** One frame per 100 ms: the documented ceiling for programmatic key updates. */
export const FRAME_MS = 100;

export const GAUGE_DURATION_MS = 600;
export const VALUE_DURATION_MS = 400;

/** Largest delay before a key starts moving, so a row of keys never pulses in sync. */
export const MAX_STAGGER_MS = 130;

const SUBTLE_SCALE = 0.6;

export function animationScale(mode: AnimationMode): number {
	switch (mode) {
		case "full":
			return 1;
		case "subtle":
			return SUBTLE_SCALE;
		default:
			return 0;
	}
}

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** Decelerating curve: quick response, soft landing, no overshoot. */
export function easeOutCubic(progress: number): number {
	const t = clamp01(progress);
	return 1 - (1 - t) ** 3;
}

/** Symmetric curve for value changes that should feel calm at both ends. */
export function easeInOutCubic(progress: number): number {
	const t = clamp01(progress);
	return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

export function interpolate(from: number, to: number, progress: number): number {
	return from + (to - from) * clamp01(progress);
}

/** Small, stable offset derived from the action id; identical on every repaint. */
export function staggerFor(seed: string, mode: AnimationMode): number {
	if (mode !== "full") return 0;
	let hash = 2166136261;
	for (let index = 0; index < seed.length; index += 1) {
		hash ^= seed.charCodeAt(index);
		hash = Math.imul(hash, 16777619) >>> 0;
	}
	return hash % (MAX_STAGGER_MS + 1);
}

/** Text for one number, using the same formatters as the final key image. */
export function formatKeyNumber(number: KeyNumber): string {
	switch (number.kind) {
		case "ratio":
			return formatRatio(number.value, number.deaths ?? 0);
		case "percent":
			return formatPercent(number.value);
		case "delta":
			return formatDelta(number.value);
		case "count":
			return formatCount(number.value);
		case "average":
			return formatAverage(number.value);
	}
}

export interface FramePlan {
	frames: KeyView[];
	frameMs: number;
	staggerMs: number;
}

/**
 * Only the same statistic may interpolate: a different label, period, playlist,
 * style, background or gauge scale would make the intermediate frame a lie about
 * what is being shown, so those changes paint once instead.
 */
function samePresentation(from: KeyView, to: KeyView): boolean {
	if (
		from.label !== to.label ||
		from.style !== to.style ||
		from.caption !== to.caption ||
		from.period !== to.period ||
		from.backgroundColor !== to.backgroundColor
	) {
		return false;
	}
	if (Boolean(from.gauge) !== Boolean(to.gauge)) return false;
	if (from.rangeMissing || to.rangeMissing) return false;
	if (from.gauge && to.gauge && (from.gauge.min !== to.gauge.min || from.gauge.max !== to.gauge.max)) {
		return false;
	}
	return true;
}

function frameAt(from: KeyView, to: KeyView, progress: number): KeyView {
	const numeric = to.numeric;
	if (!numeric) return to;
	const value = interpolate(from.numeric?.value ?? numeric.value, numeric.value, progress);
	const view: KeyView = {
		...to,
		value: formatKeyNumber({ ...numeric, value }),
		numeric: { ...numeric, value },
	};
	if (to.gauge) view.gauge = { ...to.gauge, value };
	return view;
}

/**
 * Builds the flipbook between two views, or `null` when a single paint is the
 * right answer (animation off, no previous value, a different statistic, a text
 * value, or a value that did not move). The last frame is always the exact target
 * view, so an interrupted or finished animation can never leave a rounded value.
 */
export function planTransition(
	from: KeyView | undefined,
	to: KeyView,
	mode: AnimationMode,
	seed: string,
): FramePlan | null {
	const scale = animationScale(mode);
	if (scale === 0 || !from || !from.numeric || !to.numeric) return null;
	if (!samePresentation(from, to)) return null;
	if (from.numeric.value === to.numeric.value) return null;

	const duration = (to.gauge ? GAUGE_DURATION_MS : VALUE_DURATION_MS) * scale;
	const steps = Math.max(2, Math.round(duration / FRAME_MS));
	const frames: KeyView[] = [];

	for (let step = 1; step < steps; step += 1) {
		// Symmetric easing spreads the samples across the whole move, so the last
		// frames still show motion instead of sitting on the settled value.
		frames.push(frameAt(from, to, easeInOutCubic(step / steps)));
	}

	// A single frame of directional colour is enough to register at 72 px; the
	// final frame restores the normal palette. Metrics whose tone already carries
	// the sign (RP change) skip it instead of colouring the same value twice.
	const direction = to.numeric.value > from.numeric.value ? "up" : "down";
	if (mode === "full" && to.tone !== "positive" && to.tone !== "negative") {
		frames.push({ ...to, direction, value: to.value });
	}
	frames.push(to);

	return { frames, frameMs: FRAME_MS, staggerMs: staggerFor(seed, mode) };
}
