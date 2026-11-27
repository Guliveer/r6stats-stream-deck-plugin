import type { NormalizedRankSettings } from "../settings/rank-settings";
import { resolveAccentColor } from "../settings/rank-settings";
import type { InfobarLayoutOptions } from "./infobar-layout";
import { infobarGeometry } from "./infobar-layout";
import { rankTierColor, rankIconRelativePath, type CurrentRank } from "../statistics/ranks";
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
	/** One last-match line, already formatted; only shown when the field is enabled. */
	matchText?: string;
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

function subtitleFor(input: RankFeedbackInput): string {
	const { settings, rank } = input;
	switch (input.state) {
		case "loading":
			return "";
		case "setup":
			return input.message ?? "Select a player";
		case "error":
			return input.message ?? "Check the plugin settings";
		default: {
			const parts: string[] = [];
			if (settings.label) parts.push(settings.label);
			if (settings.showRp && rank?.points !== null && rank?.points !== undefined) {
				parts.push(`${formatCount(rank.points)} RP`);
			}
			if (parts.length === 0 && rank && !rank.slug) return "Place this season";
			return parts.join(" · ");
		}
	}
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

/**
 * Turns the current rank, the optional last-match line and the settings into the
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

	const subtitle = subtitleFor(input);
	const matchText = settings.matchEnabled ? (input.matchText ?? "—") : "";

	const layout: InfobarLayoutOptions = {
		showIcon: settings.showIcon,
		// Stream Deck ignores the per-update alignment on the Neo info bar, so the
		// alignment is baked into the generated layout instead.
		align: settings.align,
		hasSubtitle: subtitle.length > 0,
		hasMatch: settings.matchEnabled,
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
			value: titleFor(input),
			color: settings.textColor,
			alignment: settings.align,
			font: { size: geometry.title.fontSize, weight: 700 },
		},
	};

	if (geometry.subtitle) {
		feedback.subtitle = {
			value: subtitle,
			color: settings.textColor,
			alignment: settings.align,
			font: { size: geometry.subtitle.fontSize, weight: 500 },
			opacity: 0.7,
		};
	}

	if (geometry.match) {
		feedback.match = {
			value: matchText,
			color: accent,
			alignment: settings.align,
			font: { size: geometry.match.fontSize, weight: 600 },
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
