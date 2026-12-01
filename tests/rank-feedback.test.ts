import { describe, expect, it } from "vitest";

import { infobarGeometry } from "../src/render/infobar-layout";
import { buildRankPresentation } from "../src/render/rank-feedback";
import { DEFAULT_RANK_SETTINGS, normalizeRankSettings } from "../src/settings/rank-settings";
import type { CurrentRank } from "../src/statistics/ranks";

const RANK: CurrentRank = {
	slug: "v7-gold-ii",
	board: "flex",
	display: "Gold II",
	tier: "gold",
	points: 3250,
	season: "split-fire",
	seasonDisplay: "Split Fire",
};

function settings(overrides: Record<string, unknown> = {}) {
	return normalizeRankSettings({ ...DEFAULT_RANK_SETTINGS, ...overrides });
}

type Feedback = Record<string, Record<string, unknown>>;

function feedbackOf(result: { feedback: Record<string, unknown> }): Feedback {
	return result.feedback as Feedback;
}

describe("buildRankPresentation", () => {
	it("renders the current rank with the current artwork and RP", () => {
		const result = buildRankPresentation({ settings: settings(), state: "ready", rank: RANK });
		const feedback = feedbackOf(result);
		expect(feedback.title?.value).toBe("Gold II");
		expect(feedback.subtitle?.value).toBe("Flex · 3,250 RP");
		expect(feedback.icon?.value).toBe("imgs/ranks/v7-gold-ii.webp");
		expect(result.layout.showIcon).toBe(true);
		expect(result.layout.hasSubtitle).toBe(true);
	});

	it("always uses the current artwork, even for legacy champion slugs", () => {
		const feedback = feedbackOf(
			buildRankPresentation({
				settings: settings(),
				state: "ready",
				rank: { ...RANK, slug: "champion-star", tier: "champion" },
			}),
		);
		expect(feedback.icon?.value).toBe("imgs/ranks/v7-champion-i.webp");
	});

	it("uses the tier colour when the plugin accent is 'rank'", () => {
		const pluginAccent = feedbackOf(
			buildRankPresentation({ settings: settings(), state: "ready", rank: RANK, pluginAccent: "rank" }),
		);
		expect(pluginAccent.accent?.bar_fill_c).toBe("#E4B33F");

		const custom = feedbackOf(
			buildRankPresentation({ settings: settings(), state: "ready", rank: RANK, pluginAccent: "#1abc9c" }),
		);
		expect(custom.accent?.bar_fill_c).toBe("#1abc9c");
	});

	it("honours custom colours", () => {
		const feedback = feedbackOf(
			buildRankPresentation({
				settings: settings({
					backgroundColor: "#010203",
					textColor: "#AABBCC",
					accentMode: "custom",
					accentColor: "#123456",
				}),
				state: "ready",
				rank: RANK,
			}),
		);
		expect(feedback.bg?.bar_fill_c).toBe("#010203");
		expect(feedback.title?.color).toBe("#aabbcc");
		expect(feedback.accent?.bar_fill_c).toBe("#123456");
	});

	it("drops the icon from the layout and the feedback when hidden", () => {
		const result = buildRankPresentation({ settings: settings({ showIcon: false }), state: "ready", rank: RANK });
		expect(result.layout.showIcon).toBe(false);
		expect(feedbackOf(result).icon).toBeUndefined();
	});

	it("names the ranked board before the points", () => {
		expect(
			feedbackOf(buildRankPresentation({ settings: settings(), state: "ready", rank: RANK })).subtitle?.value,
		).toBe("Flex · 3,250 RP");

		const solo = buildRankPresentation({ settings: settings(), state: "ready", rank: { ...RANK, board: "solo" } });
		expect(feedbackOf(solo).subtitle?.value).toBe("S/D · 3,250 RP");
	});

	it("grows the rank name when there is no second line", () => {
		const hidden = buildRankPresentation({ settings: settings({ line2: "none" }), state: "ready", rank: RANK });
		const shown = buildRankPresentation({ settings: settings(), state: "ready", rank: RANK });
		const hiddenSize = infobarGeometry(hidden.layout).title.fontSize;
		const shownSize = infobarGeometry(shown.layout).title.fontSize;
		expect(hidden.layout.hasSubtitle).toBe(false);
		expect(hiddenSize).toBeGreaterThan(shownSize);
		expect((feedbackOf(hidden).title?.font as { size: number }).size).toBe(hiddenSize);
		expect(feedbackOf(hidden).subtitle).toBeUndefined();
	});

	it("moves the text block with the offsets", () => {
		const moved = buildRankPresentation({
			settings: settings({ titleOffsetX: 20, titleOffsetY: 16 }),
			state: "ready",
			rank: RANK,
		});
		const base = buildRankPresentation({ settings: settings(), state: "ready", rank: RANK });
		const movedGeometry = infobarGeometry(moved.layout);
		const baseGeometry = infobarGeometry(base.layout);
		expect(movedGeometry.x).toBeGreaterThan(baseGeometry.x);
		expect(movedGeometry.title.y).toBeGreaterThan(baseGeometry.title.y);
		// Never outside the 50 px bar.
		const last = movedGeometry.subtitle ?? movedGeometry.title;
		expect(last.y + last.height).toBeLessThanOrEqual(50);
	});

	it("explains an unplaced player", () => {
		const rank: CurrentRank = { ...RANK, slug: undefined, display: "No Rank", tier: "unranked", points: null };
		const feedback = feedbackOf(buildRankPresentation({ settings: settings(), state: "ready", rank }));
		expect(feedback.title?.value).toBe("No Rank");
		expect(feedback.subtitle?.value).toBe("Place this season");
		expect(feedback.icon?.value).toBe("imgs/ranks/v7-unranked.webp");
	});

	it("renders setup, loading and error states", () => {
		const setup = feedbackOf(buildRankPresentation({ settings: settings(), state: "setup" }));
		expect(setup.title?.value).toBe("SET UP");
		expect(setup.subtitle?.value).toBe("Select a player");

		const loading = feedbackOf(buildRankPresentation({ settings: settings(), state: "loading" }));
		expect(loading.title?.value).toBe("…");

		const error = feedbackOf(
			buildRankPresentation({ settings: settings(), state: "error", message: "Could not reach Stats.CC." }),
		);
		expect(error.title?.value).toBe("STATS.CC");
		expect(error.subtitle?.value).toBe("Could not reach Stats.CC.");
	});

	it("applies the alignment to every text item", () => {
		const feedback = feedbackOf(
			buildRankPresentation({
				settings: settings({ align: "right" }),
				state: "ready",
				rank: RANK,
			}),
		);
		expect(feedback.title?.alignment).toBe("right");
		expect(feedback.subtitle?.alignment).toBe("right");
	});

	it("moves the content between lines as configured", () => {
		const result = buildRankPresentation({
			settings: settings({ line1: "rp", line2: "rank" }),
			state: "ready",
			rank: RANK,
		});
		const feedback = feedbackOf(result);
		expect(feedback.title?.value).toBe("Flex · 3,250 RP");
		expect(feedback.subtitle?.value).toBe("Gold II");
	});

	it("ignores a third line left over from older settings", () => {
		const result = buildRankPresentation({
			settings: settings({ line2: "none", line3: "rp" } as never),
			state: "ready",
			rank: RANK,
		});
		expect(feedbackOf(result).title?.value).toBe("Gold II");
		expect(feedbackOf(result).subtitle).toBeUndefined();
		expect(result.layout.hasSubtitle).toBe(false);
	});

	it("shows the rank when every line is hidden", () => {
		const feedback = feedbackOf(
			buildRankPresentation({
				settings: settings({ line1: "none", line2: "none" }),
				state: "ready",
				rank: RANK,
			}),
		);
		expect(feedback.title?.value).toBe("Gold II");
		expect(feedback.subtitle).toBeUndefined();
	});
});
