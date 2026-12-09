import { DEFAULT_ROTATE_SECONDS, MAX_ROTATE_SECONDS, MIN_ROTATE_SECONDS } from "./types";
import type { PlayerOverride, PlaylistFilter } from "./types";
import { effectiveRefreshSeconds, normalizePlayerOverride, type SettingsIssue } from "./normalize";

/** Text alignment on the Neo info bar. */
export type RankAlign = "left" | "center" | "right";

export const RANK_ALIGNS: readonly RankAlign[] = ["left", "center", "right"];

/** What one of the two text lines of the info bar shows. */
export const RANK_LINE_CONTENTS = ["rank", "rp", "none"] as const;

export type RankLineContent = (typeof RANK_LINE_CONTENTS)[number];

/**
 * Boards the info bar can show. It paints a rank, so the casual queues, which
 * have none, are not offered.
 */
export const RANK_PLAYLISTS = [
	"ranked",
	"ranked-solo",
	"legend-division",
	"any-ranked",
] as const satisfies readonly PlaylistFilter[];

/** Where the accent bar colour comes from. */
export type RankAccentMode = "plugin" | "tier" | "custom";

export const RANK_ACCENT_MODES: readonly RankAccentMode[] = ["plugin", "tier", "custom"];

/** Seconds between the board flips while Any Ranked is selected. */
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
	/** Content of each text line, top to bottom. */
	line1?: RankLineContent;
	line2?: RankLineContent;
	align?: RankAlign;
	/** Pixels; moves the whole text block (rank name and RP). */
	titleOffsetX?: number;
	titleOffsetY?: number;
	/** Seconds; 0 or absent means "use the plugin-wide interval". */
	refreshInterval?: number;
	/** Which ranked board the rank comes from: Flex, Solo/Duo, or the better of both. */
	playlist?: PlaylistFilter;
	/** Seconds between the board flips on Any Ranked; ignored by the other playlists. */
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
	line1: RankLineContent;
	line2: RankLineContent;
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
	line1: "rank",
	line2: "rp",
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

function normalizeAccentMode(value: unknown): RankAccentMode {
	return typeof value === "string" && (RANK_ACCENT_MODES as readonly string[]).includes(value)
		? (value as RankAccentMode)
		: DEFAULT_RANK_SETTINGS.accentMode;
}

function normalizeLineContent(value: unknown, fallback: RankLineContent): RankLineContent {
	// Removed option: older layouts stored the last-match line here.
	if (value === "match") return "none";
	return typeof value === "string" && (RANK_LINE_CONTENTS as readonly string[]).includes(value)
		? (value as RankLineContent)
		: fallback;
}

/** Coerces possibly-string settings from the property inspector into valid values. */
export function normalizeRankSettings(settings: RankInfobarSettings | undefined): NormalizedRankSettings {
	const raw: Record<string, unknown> =
		typeof settings === "object" && settings !== null ? (settings as Record<string, unknown>) : {};
	const refresh = typeof raw.refreshInterval === "string" ? Number(raw.refreshInterval) : raw.refreshInterval;
	return {
		backgroundColor: normalizeColor(raw.backgroundColor, DEFAULT_RANK_SETTINGS.backgroundColor),
		textColor: normalizeColor(raw.textColor, DEFAULT_RANK_SETTINGS.textColor),
		accentMode: normalizeAccentMode(raw.accentMode),
		accentColor: normalizeColor(raw.accentColor, DEFAULT_RANK_SETTINGS.accentColor),
		showIcon: normalizeBoolean(raw.showIcon, DEFAULT_RANK_SETTINGS.showIcon),
		line1: normalizeLineContent(raw.line1, DEFAULT_RANK_SETTINGS.line1),
		line2: normalizeLineContent(raw.line2, DEFAULT_RANK_SETTINGS.line2),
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
