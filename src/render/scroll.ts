import { buildKeySvg, keyNeedsScroll, toImageDataUrl } from "./key-image";
import type { KeyView } from "./view";

/** About 8 frames per second: smooth enough for a key, gentle on the SDK. */
export const SCROLL_FRAME_MS = 120;

const PHASE_STEP = 0.035;

/** True when the key has at least one text run that does not fit. */
export function scrollable(view: KeyView): boolean {
	return keyNeedsScroll(view);
}

/** One animation frame of the view, as the image payload `setImage` expects. */
export function scrollFrame(view: KeyView, phase: number): string {
	return toImageDataUrl(buildKeySvg(view, { scrollPhase: phase }));
}

/** Advances the marquee phase and wraps back to the start of the loop. */
export function nextScrollPhase(phase: number): number {
	const next = phase + PHASE_STEP;
	return next >= 1 ? 0 : next;
}
