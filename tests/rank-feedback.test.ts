import { describe, expect, it } from "vitest";

import { infobarGeometry } from "../src/render/infobar-layout";
import { buildRankPresentation, formatStatLine } from "../src/render/rank-feedback";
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
	it("renders the current rank on the top line with the current artwork", () => {
		const result = buildRankPresentation({ settings: settings(), state: "ready", rank: RANK });
		const feedback = feedbackOf(result);
		expect(feedback.title?.value).toBe("Gold II");
		expect(feedback.subtitle).toBeUndefined();
		expect(feedback.icon?.value).toBe("imgs/ranks/v7-gold-ii.webp");
		expect(result.layout.showIcon).toBe(true);
		expect(result.layout.hasSubtitle).toBe(false);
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

	it("shows one statistic line under the rank name", () => {
		const result = buildRankPresentation({
			settings: settings(),
			state: "ready",
			rank: RANK,
			statLine: "K/D 1.42",
		});
		const feedback = feedbackOf(result);
		expect(feedback.title?.value).toBe("Gold II");
		expect(feedback.subtitle?.value).toBe("K/D 1.42");
		expect(result.layout.hasSubtitle).toBe(true);
		expect(feedback.icon?.value).toBe("imgs/ranks/v7-gold-ii.webp");
	});

	it("grows the rank name when there is no statistic line", () => {
		const bare = buildRankPresentation({ settings: settings(), state: "ready", rank: RANK });
		const withLine = buildRankPresentation({
			settings: settings(),
			state: "ready",
			rank: RANK,
			statLine: "RP +124",
		});
		const bareSize = infobarGeometry(bare.layout).title.fontSize;
		const lineSize = infobarGeometry(withLine.layout).title.fontSize;
		expect(bare.layout.hasSubtitle).toBe(false);
		expect(bareSize).toBeGreaterThan(lineSize);
		expect((feedbackOf(bare).title?.font as { size: number }).size).toBe(bareSize);
		expect(feedbackOf(bare).subtitle).toBeUndefined();
	});

	it("keeps the rank icon independent of the statistic line", () => {
		const shown = feedbackOf(
			buildRankPresentation({
				settings: settings({ showIcon: true }),
				state: "ready",
				rank: RANK,
				statLine: "RP +124",
			}),
		);
		expect(shown.title?.value).toBe("Gold II");
		expect(shown.subtitle?.value).toBe("RP +124");
		expect(shown.icon?.value).toBe("imgs/ranks/v7-gold-ii.webp");

		const hidden = feedbackOf(
			buildRankPresentation({
				settings: settings({ showIcon: false }),
				state: "ready",
				rank: RANK,
				statLine: "RP +124",
			}),
		);
		expect(hidden.icon).toBeUndefined();
	});

	it("moves the text block with the offsets", () => {
		const moved = buildRankPresentation({
			settings: settings({ titleOffsetX: 20, titleOffsetY: 16 }),
			state: "ready",
			rank: RANK,
			statLine: "K/D 1.42",
		});
		const base = buildRankPresentation({
			settings: settings(),
			state: "ready",
			rank: RANK,
			statLine: "K/D 1.42",
		});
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
		expect(feedback.subtitle).toBeUndefined();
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
				statLine: "K/D 1.42",
			}),
		);
		expect(feedback.title?.alignment).toBe("right");
		expect(feedback.subtitle?.alignment).toBe("right");
	});

	it("formats statistic lines with their period and explains missing data", () => {
		expect(formatStatLine("kd", { ok: true, value: { kind: "ratio", value: 1.42, deaths: 12 } }, "season")).toBe(
			"K/D 1.42 | Season",
		);
		expect(formatStatLine("win-rate", { ok: true, value: { kind: "percent", value: 60 } }, "7d")).toBe(
			"Winrate 60.0% | 7D",
		);
		expect(formatStatLine("rp-change", { ok: true, value: { kind: "delta", value: 150 } }, "7d")).toBe(
			"RP Gained: +150 | 7D",
		);
		expect(formatStatLine("rp-change", { ok: true, value: { kind: "delta", value: -120 } }, "24h")).toBe(
			"RP Lost: -120 | 24H",
		);
		expect(formatStatLine("rp-change", { ok: true, value: { kind: "delta", value: 0 } }, "season")).toBe(
			"RP 0 | Season",
		);
		expect(formatStatLine("kd", { ok: false, reason: "no-data" }, "season")).toBe("K/D — | Season");
		expect(formatStatLine("rp-change", { ok: false, reason: "unsupported-playlist" }, "24h")).toBe("RP N/A | 24H");
	});
});
