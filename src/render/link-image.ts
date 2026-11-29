import { escapeXml, KEY_COLORS } from "./key-image";

/** Same canvas as the statistic keys, so both actions look like one plugin. */
export const LINK_KEY_SIZE = 144;

const FONT_STACK = "Roboto, 'Segoe UI', 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";

export interface LinkView {
	label: string;
}

/**
 * Fallback key used only when the bundled site icon cannot be read. The real keys
 * use the PNG icon as the key image plus the native key title, because Stream Deck
 * does not render bitmaps embedded inside an SVG.
 */
export function buildLinkSvg(view: LinkView): string {
	const parts: string[] = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LINK_KEY_SIZE}" height="${LINK_KEY_SIZE}" viewBox="0 0 144 144">`,
		"<defs>",
		'<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">',
		`<stop offset="0" stop-color="${KEY_COLORS.backgroundTop}"/>`,
		`<stop offset="1" stop-color="${KEY_COLORS.backgroundBottom}"/>`,
		"</linearGradient>",
		"</defs>",
		'<rect width="144" height="144" rx="12" fill="url(#bg)"/>',
		`<rect x="0.75" y="0.75" width="142.5" height="142.5" rx="11.25" fill="none" stroke="${KEY_COLORS.border}" stroke-width="1.5"/>`,
		`<text x="72" y="84" text-anchor="middle" font-family="${FONT_STACK}" ` +
			`font-size="26" font-weight="700" letter-spacing="1.1" fill="${KEY_COLORS.text}">${escapeXml(view.label)}</text>`,
		"</svg>",
	];
	return parts.join("");
}

export function buildLinkView(label: string): LinkView {
	return { label };
}
