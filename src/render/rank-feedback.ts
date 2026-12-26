import type { InfobarStatContent, NormalizedRankSettings } from "../settings/rank-settings";
import { resolveAccentColor } from "../settings/rank-settings";
import { PERIOD_LABELS, type PeriodId } from "../settings/types";
import type { InfobarLayoutOptions } from "./infobar-layout";
import { infobarGeometry } from "./infobar-layout";
import { rankTierColor, rankIconRelativePath, type CurrentRank } from "../statistics/ranks";
import type { MetricResult } from "../statistics/metrics";
import { formatMetricValue } from "./format";

/** Static layouts kept as a fallback when the generated file cannot be written. */
export const RANK_LAYOUT_WITH_ICON = "layouts/rank-with-icon.json";
export const RANK_LAYOUT_NO_ICON = "layouts/rank-no-icon.json";

export const FALLBACK_RANK_ICON = "imgs/ranks/v7-unranked.webp";

export type RankFeedbackState = "loading" | "setup" | "error" | "ready";

export interface RankFeedbackInput {
	settings: NormalizedRankSettings;
	state: RankFeedbackState;
	rank?: CurrentRank | null;
	/** Text of the bottom statistic line, already formatted for the bar. */
	statLine?: string;
	/** User-facing reason shown under the headline for errors and setup states. */
	message?: string;
	/** Plugin-wide accent (`rank` or a hex colour). */
	pluginAccent?: string;
}

const STAT_LINE_LABELS: Record<InfobarStatContent, string> = {
	kd: "K/D",
	"win-rate": "Winrate",
	"rp-change": "RP",
};

/** Short period tag on a statistic line: `Season`, `24H`, `7D`. */
function periodTag(period: PeriodId): string {
	return period === "season" ? "Season" : PERIOD_LABELS[period];
}

/**
 * Formats one statistic line from its metric result and period: `K/D 1.42 | Season`,
 * `Winrate 60.0% | 7D`, `RP Gained: +150 | 7D`, `RP Lost: -120 | 24H`. A missing value
 * stays readable instead of showing a broken number.
 */
export function formatStatLine(
	content: InfobarStatContent,
	result: MetricResult | undefined,
	period: PeriodId,
): string {
	const tag = periodTag(period);
	const withPeriod = (line: string): string => `${line} | ${tag}`;
	if (content === "rp-change") {
		if (!result) return withPeriod("RP —");
		if (!result.ok) {
			switch (result.reason) {
				case "unsupported-playlist":
				case "insufficient-data":
					return withPeriod("RP N/A");
				default:
					return withPeriod("RP —");
			}
		}
		if (result.value.kind !== "delta") return withPeriod("RP —");
		const amount = formatMetricValue(result.value);
		if (result.value.value > 0) return withPeriod(`RP Gained: ${amount}`);
		if (result.value.value < 0) return withPeriod(`RP Lost: ${amount}`);
		return withPeriod(`RP ${amount}`);
	}
	const label = STAT_LINE_LABELS[content];
	if (!result) return withPeriod(`${label} —`);
	if (!result.ok) {
		switch (result.reason) {
			case "unsupported-playlist":
			case "insufficient-data":
				return withPeriod(`${label} N/A`);
			default:
				return withPeriod(`${label} —`);
		}
	}
	return withPeriod(`${label} ${formatMetricValue(result.value)}`);
}

export interface RankPresentation {
	/** Options the layout file is generated from. */
	layout: InfobarLayoutOptions;
	/** Layout used if the generated file cannot be written. */
	fallbackLayout: string;
	feedback: Record<string, unknown>;
}

/** Top line: always the rank name; setup, loading and error states keep their own headline. */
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

/** Bottom line: the current statistic line, or the reason under a setup/error headline. */
function subtitleFor(input: RankFeedbackInput): string {
	switch (input.state) {
		case "loading":
			return "";
		case "setup":
			return input.message ?? "Select a player";
		case "error":
			return input.message ?? "Check the plugin settings";
		default:
			return input.statLine ?? "";
	}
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

	const title = titleFor(input);
	const subtitle = subtitleFor(input);

	const layout: InfobarLayoutOptions = {
		showIcon: settings.showIcon,
		// Stream Deck ignores the per-update alignment on the Neo info bar, so the
		// alignment is baked into the generated layout instead.
		align: settings.align,
		hasSubtitle: subtitle.length > 0,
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
			value: title,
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

	// The generated layout only contains a pixmap item when the icon is enabled.
	if (settings.showIcon) feedback.icon = { value: icon };

	return {
		layout,
		fallbackLayout: settings.showIcon ? RANK_LAYOUT_WITH_ICON : RANK_LAYOUT_NO_ICON,
		feedback,
	};
}
