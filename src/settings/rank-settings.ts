import { DEFAULT_ROTATE_SECONDS, MAX_ROTATE_SECONDS, MIN_ROTATE_SECONDS, PERIOD_IDS, PLAYLIST_FILTERS } from "./types";
import type { PeriodId, PlayerOverride, PlaylistFilter } from "./types";
import { effectiveRefreshSeconds, normalizePlayerOverride, type SettingsIssue } from "./normalize";

/** Text alignment on the Neo info bar. */
export type RankAlign = "left" | "center" | "right";

export const RANK_ALIGNS: readonly RankAlign[] = ["left", "center", "right"];

/** Statistic lines the bottom line of the info bar can show; two or more cycle. */
export const INFOBAR_STAT_CONTENTS = ["kd", "win-rate", "rp-change"] as const;

export type InfobarStatContent = (typeof INFOBAR_STAT_CONTENTS)[number];

/** Periods of the three statistic lines, each chosen by the user. */
export type InfobarStatPeriods = Record<InfobarStatContent, PeriodId>;

/**
 * Boards the info bar can show. The playlist applies to the statistic lines too,
 * so every playlist filter the statistic keys offer is available here.
 */
export const RANK_PLAYLISTS = PLAYLIST_FILTERS;

/** Where the accent bar colour comes from. */
export type RankAccentMode = "plugin" | "tier" | "custom";

export const RANK_ACCENT_MODES: readonly RankAccentMode[] = ["plugin", "tier", "custom"];

/** Seconds between the board flips and statistic line changes on the info bar. */
export const MIN_RANK_ROTATE_SECONDS = MIN_ROTATE_SECONDS;
export const MAX_RANK_ROTATE_SECONDS = MAX_ROTATE_SECONDS;
export const DEFAULT_RANK_ROTATE_SECONDS = DEFAULT_ROTATE_SECONDS;

export const MIN_TITLE_OFFSET = -40;
export const MAX_TITLE_OFFSET = 40;
export const MIN_TITLE_OFFSET_Y = -8;
export const MAX_TITLE_OFFSET_Y = 10;

/** Settings stored per Neo info bar action instance. */
export type RankInfobarSettings = {
	backgroundColor?: string;
	textColor?: string;
	/** `plugin` follows the plugin-wide accent, `tier` the rank tier, `custom` the colour below. */
	accentMode?: RankAccentMode;
	accentColor?: string;
	showIcon?: boolean;
	/** Bottom line: ticked statistics; two or more cycle on the bar. The top line is the rank name. */
	stats?: InfobarStatContent[];
	/** Period of each statistic line. */
	kdPeriod?: PeriodId;
	winRatePeriod?: PeriodId;
	rpChangePeriod?: PeriodId;
	/** Legacy single period; used when a per-statistic period is missing. */
	period?: PeriodId;
	/** Legacy line choices; migrated into `stats` on load. */
	line1?: string;
	line2?: string;
	align?: RankAlign;
	/** Pixels; moves the whole text block (rank name and statistic line). */
	titleOffsetX?: number;
	titleOffsetY?: number;
	/** Seconds; 0 or absent means "use the plugin-wide interval". */
	refreshInterval?: number;
	/** Board the rank and the statistic lines read; Any Ranked alternates the ranked boards. */
	playlist?: PlaylistFilter;
	/** Seconds between the board flips on Any Ranked and between statistic lines (3–60). */
	rotateSeconds?: number;
	overridePlayer?: boolean;
	platform?: string;
	profileId?: string;
	profileName?: string;
};

export interface NormalizedRankSettings extends PlayerOverride {
	backgroundColor: string;
	textColor: string;
	accentMode: RankAccentMode;
	accentColor: string;
	showIcon: boolean;
	/** Ticked bottom-line statistics, in display order. */
	stats: InfobarStatContent[];
	/** Period each statistic line reads. */
	periods: InfobarStatPeriods;
	align: RankAlign;
	titleOffsetX: number;
	titleOffsetY: number;
	refreshInterval: number;
	playlist: PlaylistFilter;
	rotateSeconds: number;
}

export const DEFAULT_RANK_SETTINGS: NormalizedRankSettings = {
	backgroundColor: "#19191A",
	textColor: "#FFFFFF",
	accentMode: "plugin",
	accentColor: "#D9BA87",
	showIcon: true,
	stats: ["kd"],
	periods: { kd: "season", "win-rate": "season", "rp-change": "season" },
	align: "left",
	titleOffsetX: 0,
	titleOffsetY: 0,
	refreshInterval: 0,
	playlist: "ranked",
	rotateSeconds: DEFAULT_RANK_ROTATE_SECONDS,
	overridePlayer: false,
	platform: "",
	profileId: "",
	profileName: "",
};

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const NAMED_COLOR_RE = /^[a-z]{3,20}$/i;

export function isSupportedColor(value: string): boolean {
	const trimmed = value.trim();
	return HEX_COLOR_RE.test(trimmed) || NAMED_COLOR_RE.test(trimmed);
}

function normalizeColor(value: unknown, fallback: string): string {
	if (typeof value !== "string") return fallback;
	const trimmed = value.trim();
	return isSupportedColor(trimmed) ? trimmed.toLowerCase() : fallback;
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
	if (typeof value === "boolean") return value;
	if (value === "true") return true;
	if (value === "false") return false;
	return fallback;
}

function normalizeInt(value: unknown, min: number, max: number, fallback: number): number {
	const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	if (typeof numeric !== "number" || !Number.isFinite(numeric)) return fallback;
	return Math.min(max, Math.max(min, Math.round(numeric)));
}

function normalizeAlign(value: unknown): RankAlign {
	return typeof value === "string" && (RANK_ALIGNS as readonly string[]).includes(value)
		? (value as RankAlign)
		: DEFAULT_RANK_SETTINGS.align;
}

function normalizePlaylist(value: unknown): PlaylistFilter {
	return typeof value === "string" && (RANK_PLAYLISTS as readonly string[]).includes(value)
		? (value as PlaylistFilter)
		: DEFAULT_RANK_SETTINGS.playlist;
}

function normalizePeriod(value: unknown, fallback: PeriodId): PeriodId {
	return typeof value === "string" && (PERIOD_IDS as readonly string[]).includes(value)
		? (value as PeriodId)
		: fallback;
}

function normalizeAccentMode(value: unknown): RankAccentMode {
	return typeof value === "string" && (RANK_ACCENT_MODES as readonly string[]).includes(value)
		? (value as RankAccentMode)
		: DEFAULT_RANK_SETTINGS.accentMode;
}

/**
 * Ticked bottom-line statistics, in a fixed order and without duplicates. Older
 * settings stored statistic names on line1/line2; they are kept as the ticked
 * list so an existing bar does not lose its statistic line.
 */
function normalizeStats(raw: Record<string, unknown>): InfobarStatContent[] {
	if (Array.isArray(raw.stats)) {
		const ticked = new Set<InfobarStatContent>();
		for (const entry of raw.stats) {
			if (typeof entry === "string" && (INFOBAR_STAT_CONTENTS as readonly string[]).includes(entry)) {
				ticked.add(entry as InfobarStatContent);
			}
		}
		return INFOBAR_STAT_CONTENTS.filter((content) => ticked.has(content));
	}
	const legacy = raw.line1 !== undefined || raw.line2 !== undefined;
	if (legacy) {
		const lines = [raw.line1, raw.line2];
		return INFOBAR_STAT_CONTENTS.filter((content) => lines.includes(content));
	}
	return [...DEFAULT_RANK_SETTINGS.stats];
}

/** Coerces possibly-string settings from the property inspector into valid values. */
export function normalizeRankSettings(settings: RankInfobarSettings | undefined): NormalizedRankSettings {
	const raw: Record<string, unknown> =
		typeof settings === "object" && settings !== null ? (settings as Record<string, unknown>) : {};
	const refresh = typeof raw.refreshInterval === "string" ? Number(raw.refreshInterval) : raw.refreshInterval;
	// The old single period stays the fallback of every statistic line.
	const legacyPeriod =
		typeof raw.period === "string" && (PERIOD_IDS as readonly string[]).includes(raw.period)
			? (raw.period as PeriodId)
			: undefined;
	const periodFor = (value: unknown, fallback: PeriodId) => normalizePeriod(value, legacyPeriod ?? fallback);
	return {
		backgroundColor: normalizeColor(raw.backgroundColor, DEFAULT_RANK_SETTINGS.backgroundColor),
		textColor: normalizeColor(raw.textColor, DEFAULT_RANK_SETTINGS.textColor),
		accentMode: normalizeAccentMode(raw.accentMode),
		accentColor: normalizeColor(raw.accentColor, DEFAULT_RANK_SETTINGS.accentColor),
		showIcon: normalizeBoolean(raw.showIcon, DEFAULT_RANK_SETTINGS.showIcon),
		stats: normalizeStats(raw),
		periods: {
			kd: periodFor(raw.kdPeriod, DEFAULT_RANK_SETTINGS.periods.kd),
			"win-rate": periodFor(raw.winRatePeriod, DEFAULT_RANK_SETTINGS.periods["win-rate"]),
			"rp-change": periodFor(raw.rpChangePeriod, DEFAULT_RANK_SETTINGS.periods["rp-change"]),
		},
		align: normalizeAlign(raw.align),
		titleOffsetX: normalizeInt(
			raw.titleOffsetX,
			MIN_TITLE_OFFSET,
			MAX_TITLE_OFFSET,
			DEFAULT_RANK_SETTINGS.titleOffsetX,
		),
		titleOffsetY: normalizeInt(
			raw.titleOffsetY,
			MIN_TITLE_OFFSET_Y,
			MAX_TITLE_OFFSET_Y,
			DEFAULT_RANK_SETTINGS.titleOffsetY,
		),
		refreshInterval: typeof refresh === "number" && Number.isFinite(refresh) && refresh > 0 ? Math.round(refresh) : 0,
		playlist: normalizePlaylist(raw.playlist),
		rotateSeconds: normalizeInt(
			raw.rotateSeconds,
			MIN_RANK_ROTATE_SECONDS,
			MAX_RANK_ROTATE_SECONDS,
			DEFAULT_RANK_ROTATE_SECONDS,
		),
		...normalizePlayerOverride(raw),
	};
}

/**
 * Resolves the accent colour: the plugin default (`rank` means "use the tier
 * colour"), the tier colour, or the user's explicit colour.
 */
export function resolveAccentColor(
	settings: NormalizedRankSettings,
	tierColor: string,
	pluginAccent: string | undefined,
): string {
	switch (settings.accentMode) {
		case "tier":
			return tierColor;
		case "custom":
			return settings.accentColor;
		default:
			return pluginAccent && pluginAccent !== "rank" ? pluginAccent : tierColor;
	}
}

/** Kept for the property inspector preview of the effective refresh interval. */
export function rankRefreshSeconds(settings: NormalizedRankSettings, interval: number): number {
	return effectiveRefreshSeconds(interval, {
		platform: "pc",
		profileId: undefined,
		profileName: undefined,
		refreshInterval: settings.refreshInterval > 0 ? settings.refreshInterval : 300,
		accentColor: "rank",
		animationMode: "off",
	});
}

export type RankSettingsIssue = SettingsIssue;
