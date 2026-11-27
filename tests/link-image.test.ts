import { describe, expect, it } from "vitest";

import { buildLinkSvg, buildLinkView } from "../src/render/link-image";

describe("buildLinkSvg", () => {
	it("draws the label only, with no embedded bitmap", () => {
		const svg = buildLinkSvg(buildLinkView("TRACKER"));
		expect(svg.startsWith("<svg")).toBe(true);
		expect(svg.endsWith("</svg>")).toBe(true);
		expect(svg).toContain('width="144" height="144"');
		expect(svg).toContain(">TRACKER<");
		// Stream Deck does not render bitmaps inside an SVG, so the fallback key is
		// vector-only; the real key uses the bundled PNG through setImage.
		expect(svg).not.toContain("<image");
		expect(svg).not.toContain("data:");
	});

	it("escapes the label", () => {
		const svg = buildLinkSvg({ label: "<b>&" });
		expect(svg).toContain("&lt;b&gt;&amp;");
		expect(svg).not.toContain("<b>");
	});
});
