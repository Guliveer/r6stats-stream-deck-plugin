import type { NormalizedRankSettings, RankLineContent } from "../settings/rank-settings";
import { resolveAccentColor } from "../settings/rank-settings";
import type { InfobarLayoutOptions } from "./infobar-layout";
import { infobarGeometry } from "./infobar-layout";
import { rankTierColor, rankIconRelativePath, type CurrentRank, type RankBoard } from "../statistics/ranks";
import { formatCount } from "./format";

/** Static layouts kept as a fallback when the generated file cannot be written. */
export const RANK_LAYOUT_WITH_ICON = "layouts/rank-with-icon.json";
export const RANK_LAYOUT_NO_ICON = "layouts/rank-no-icon.json";

export const FALLBACK_RANK_ICON = "imgs/ranks/v7-unranked.webp";

export type RankFeedbackState = "loading" | "setup" | "error" | "ready";

export interface RankFeedbackInput {
	settings: NormalizedRankSettings;
	state: RankFeedbackState;
	rank?: CurrentRank | null;
	/** User-facing reason shown under the headline for errors and setup states. */
	message?: string;
	/** Plugin-wide accent (`rank` or a hex colour). */
	pluginAccent?: string;
}

export interface RankPresentation {
	/** Options the layout file is generated from. */
	layout: InfobarLayoutOptions;
	/** Layout used if the generated file cannot be written. */
	fallbackLayout: string;
	feedback: Record<string, unknown>;
}

function titleFor(input: RankFeedbackInput): string {
	switch (input.state) {
		case "loading":
			return "…";
		case "setup":
			return "SET UP";
		case "error":
			return "STATS.CC";
		default:
			return input.rank?.display ?? "No Rank";
	}
}

/** Second line of a loading, setup or error state: the reason under the headline. */
function messageFor(input: RankFeedbackInput): string {
	switch (input.state) {
		case "loading":
			return "";
		case "setup":
			return input.message ?? "Select a player";
		case "error":
			return input.message ?? "Check the plugin settings";
		default:
			return "";
	}
}

/**
 * Board name shown before the rank points. The bar is 232 px wide, so Solo/Duo
 * is abbreviated to fit next to the points; the menus keep the full name.
 */
const RANK_BOARD_LABELS: Record<RankBoard, string> = { flex: "Flex", solo: "S/D", legend: "Legend" };

/** The `rp` line: the board the rank came from, then its rank points. */
function rpFor(input: RankFeedbackInput): string {
	const { rank } = input;
	const points = rank?.points;
	const parts: string[] = [];
	if (rank?.board && points !== null && points !== undefined) {
		parts.push(RANK_BOARD_LABELS[rank.board], `${formatCount(points)} RP`);
	}
	if (parts.length === 0 && rank && !rank.slug) return "Place this season";
	return parts.join(" · ");
}

/** Text of one configured line; empty means the line is not painted at all. */
function lineText(content: RankLineContent, input: RankFeedbackInput): string {
	if (input.state !== "ready") return "";
	switch (content) {
		case "rank":
			return input.rank?.display ?? "No Rank";
		case "rp":
			return rpFor(input);
		default:
			return "";
	}
}

/**
 * Lines to paint, top to bottom, with empty ones closed up: hiding the rank name
 * moves the RP into the big first line. Setup, loading and error states keep
 * their own headline and reason so the bar stays readable on a broken profile.
 */
function linesFor(input: RankFeedbackInput): string[] {
	if (input.state !== "ready") {
		return [titleFor(input), messageFor(input)].filter((line) => line.length > 0);
	}
	const lines = [input.settings.line1, input.settings.line2]
		.map((content) => lineText(content, input))
		.filter((line) => line.length > 0);
	// Hiding every line would leave a blank bar; the rank name is the useful default.
	return lines.length > 0 ? lines : [input.rank?.display ?? "No Rank"];
}

/**
 * Turns the current rank and the settings into the
 * layout options and feedback payload the Neo info bar renders. Pure: the layout
 * file itself is written by the action.
 */
export function buildRankPresentation(input: RankFeedbackInput): RankPresentation {
	const { settings, rank } = input;
	const tier = rank?.tier ?? "unranked";
	const accent = resolveAccentColor(settings, rankTierColor(tier), input.pluginAccent);
	// Artwork always comes from the current (v7) set: the legacy generation is gone.
	const icon =
		input.state === "loading" || input.state === "error"
			? FALLBACK_RANK_ICON
			: (rankIconRelativePath(rank?.slug, "new") ?? FALLBACK_RANK_ICON);

	const lines = linesFor(input);

	const layout: InfobarLayoutOptions = {
		showIcon: settings.showIcon,
		// Stream Deck ignores the per-update alignment on the Neo info bar, so the
		// alignment is baked into the generated layout instead.
		align: settings.align,
		hasSubtitle: lines.length >= 2,
		titleOffsetX: settings.titleOffsetX,
		titleOffsetY: settings.titleOffsetY,
	};
	const geometry = infobarGeometry(layout);

	const feedback: Record<string, unknown> = {
		bg: {
			bar_bg_c: settings.backgroundColor,
			bar_fill_c: settings.backgroundColor,
			bar_border_c: settings.backgroundColor,
			value: 100,
		},
		accent: {
			bar_bg_c: accent,
			bar_fill_c: accent,
			bar_border_c: accent,
			value: 100,
		},
		title: {
			value: lines[0] ?? "",
			color: settings.textColor,
			alignment: settings.align,
			font: { size: geometry.title.fontSize, weight: 700 },
		},
	};

	if (geometry.subtitle) {
		feedback.subtitle = {
			value: lines[1] ?? "",
			color: settings.textColor,
			alignment: settings.align,
			font: { size: geometry.subtitle.fontSize, weight: 500 },
			opacity: 0.7,
		};
	}

	// The generated layout only contains a pixmap item when the icon is enabled.
	if (settings.showIcon) feedback.icon = { value: icon };

	return {
		layout,
		fallbackLayout: settings.showIcon ? RANK_LAYOUT_WITH_ICON : RANK_LAYOUT_NO_ICON,
		feedback,
	};
}
