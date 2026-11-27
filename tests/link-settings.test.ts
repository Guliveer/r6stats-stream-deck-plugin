import { describe, expect, it } from "vitest";

import { DEFAULT_LINK_SETTINGS, normalizeLinkSettings } from "../src/settings/link-settings";

describe("normalizeLinkSettings", () => {
	it("defaults to the site logo", () => {
		expect(normalizeLinkSettings(undefined)).toEqual(DEFAULT_LINK_SETTINGS);
		expect(DEFAULT_LINK_SETTINGS.graphic).toBe("site");
	});

	it("accepts the avatar and rank graphics", () => {
		expect(normalizeLinkSettings({ graphic: "avatar" }).graphic).toBe("avatar");
		expect(normalizeLinkSettings({ graphic: "rank" }).graphic).toBe("rank");
	});

	it("falls back to the site logo for unknown graphics", () => {
		expect(normalizeLinkSettings({ graphic: "selfie" as never }).graphic).toBe("site");
	});

	it("ignores the old label settings, since the key title belongs to Stream Deck", () => {
		const settings = normalizeLinkSettings({ label: "TRACKER", showLabel: false } as never);
		expect("label" in settings).toBe(false);
		expect("showLabel" in settings).toBe(false);
	});
});
