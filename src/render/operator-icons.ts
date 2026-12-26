import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Bundled operator icons, from the MIT-licensed `@zerobertoo/r6operators` set.
 * The SVGs are read from the plugin folder and inlined into the key SVG as vector
 * paths, because Stream Deck does not render bitmaps embedded in an SVG.
 */
export const OPERATOR_ICON_DIRECTORY = "imgs/operators";

export interface OperatorIcon {
	viewBox: string;
	/** Inner SVG markup, placed inside a translated/scaled group. */
	content: string;
}

const cache = new Map<string, OperatorIcon | undefined>();
const SAFE_SLUG = /^[a-z0-9-]+$/;

/** Vector icon of an operator slug, or `undefined` when no asset exists. */
export function operatorIcon(slug: string | undefined): OperatorIcon | undefined {
	if (!slug) return undefined;
	const normalized = slug.trim().toLowerCase();
	if (!SAFE_SLUG.test(normalized)) return undefined;
	if (cache.has(normalized)) return cache.get(normalized);

	let icon: OperatorIcon | undefined;
	// The bundle lives in `bin/plugin.js`; tests run the TypeScript source from `src/render`.
	const candidates = [
		new URL(`../${OPERATOR_ICON_DIRECTORY}/${normalized}.svg`, import.meta.url),
		new URL(`../../${OPERATOR_ICON_DIRECTORY}/${normalized}.svg`, import.meta.url),
		new URL(`../../com.guliveer.r6stats.sdPlugin/${OPERATOR_ICON_DIRECTORY}/${normalized}.svg`, import.meta.url),
	];
	for (const candidate of candidates) {
		try {
			const raw = readFileSync(fileURLToPath(candidate), "utf8").trim();
			const opening = raw.indexOf("<svg");
			const start = raw.indexOf(">", opening);
			const end = raw.lastIndexOf("</svg>");
			if (opening === -1 || start === -1 || end === -1) continue;
			const tag = raw.slice(opening, start);
			const viewBox = /viewBox="([^"]+)"/.exec(tag)?.[1] ?? "0 0 350 350";
			icon = { viewBox, content: raw.slice(start + 1, end) };
			break;
		} catch {
			// A missing icon only costs the artwork; the key still renders its text.
		}
	}

	cache.set(normalized, icon);
	return icon;
}
