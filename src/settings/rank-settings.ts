import type { MatchField } from "../statistics/last-match";
import { MATCH_FIELDS, normalizeMatchFields } from "../statistics/last-match";
import { PLAYLIST_FILTERS, type PlaylistFilter, type PlayerOverride } from "./types";
import { effectiveRefreshSeconds, normalizePlayerOverride, type SettingsIssue } from "./normalize";

/** Text alignment on the Neo info bar. */
export type RankAlign = "left" | "center" | "right";

export const RANK_ALIGNS: readonly RankAlign[] = ["left", "center", "right"];

/** Where the accent bar colour comes from. */
export type RankAccentMode = "plugin" | "tier" | "custom";

export const RANK_ACCENT_MODES: readonly RankAccentMode[] = ["plugin", "tier", "custom"];

export const MIN_TITLE_OFFSET = -40;
export const MAX_TITLE_OFFSET = 40;
export const MIN_TITLE_OFFSET_Y = -8;
export const MAX_TITLE_OFFSET_Y = 10;

export const MIN_CYCLE_SECONDS = 3;
export const MAX_CYCLE_SECONDS = 60;

/** Settings stored per Neo info bar action instance. */
export type RankInfobarSettings = {
	backgroundColor?: string;
	textColor?: string;
	/** `plugin` follows the plugin-wide accent, `tier` the rank tier, `custom` the colour below. */
	accentMode?: RankAccentMode;
	accentColor?: string;
	/** Optional prefix shown before the rank points, e.g. `RANK`. */
	label?: string;
	showIcon?: boolean;
	showRp?: boolean;
	align?: RankAlign;
	/** Pixels; moves the whole text block (rank name, RP and match line). */
	titleOffsetX?: number;
	titleOffsetY?: number;
	/** Second field: statistics of the most recent match. */
	matchEnabled?: boolean;
	matchFields?: MatchField[];
	matchCycle?: boolean;
	matchCycleSeconds?: number;
	matchPlaylist?: PlaylistFilter;
	/** Seconds; 0 or absent means "use the plugin-wide interval". */
	refreshInterval?: number;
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
	label: string;
	showIcon: boolean;
	showRp: boolean;
	align: RankAlign;
	titleOffsetX: number;
	titleOffsetY: number;
	matchEnabled: boolean;
	matchFields: MatchField[];
	matchCycle: boolean;
	matchCycleSeconds: number;
	matchPlaylist: PlaylistFilter;
	refreshInterval: number;
}

export const DEFAULT_RANK_SETTINGS: NormalizedRankSettings = {
	backgroundColor: "#10141B",
	textColor: "#F5F7FA",
	accentMode: "plugin",
	accentColor: "#E4B33F",
	label: "",
	showIcon: true,
	showRp: true,
	align: "left",
	titleOffsetX: 0,
	titleOffsetY: 0,
	matchEnabled: false,
	matchFields: ["kda", "rp", "score"],
	matchCycle: false,
	matchCycleSeconds: 6,
	matchPlaylist: "all",
	refreshInterval: 0,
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

function normalizeLabel(value: unknown): string {
	if (typeof value !== "string") return "";
	return value.trim().replace(/\s+/g, " ").slice(0, 20);
}

function normalizeAlign(value: unknown): RankAlign {
	return typeof value === "string" && (RANK_ALIGNS as readonly string[]).includes(value)
		? (value as RankAlign)
		: DEFAULT_RANK_SETTINGS.align;
}

function normalizeAccentMode(value: unknown): RankAccentMode {
	return typeof value === "string" && (RANK_ACCENT_MODES as readonly string[]).includes(value)
		? (value as RankAccentMode)
		: DEFAULT_RANK_SETTINGS.accentMode;
}

function normalizePlaylist(value: unknown): PlaylistFilter {
	return typeof value === "string" && (PLAYLIST_FILTERS as readonly string[]).includes(value)
		? (value as PlaylistFilter)
		: DEFAULT_RANK_SETTINGS.matchPlaylist;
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
		label: normalizeLabel(raw.label),
		showIcon: normalizeBoolean(raw.showIcon, DEFAULT_RANK_SETTINGS.showIcon),
		showRp: normalizeBoolean(raw.showRp, DEFAULT_RANK_SETTINGS.showRp),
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
		matchEnabled: normalizeBoolean(raw.matchEnabled, DEFAULT_RANK_SETTINGS.matchEnabled),
		matchFields: normalizeMatchFields(raw.matchFields, DEFAULT_RANK_SETTINGS.matchFields),
		matchCycle: normalizeBoolean(raw.matchCycle, DEFAULT_RANK_SETTINGS.matchCycle),
		matchCycleSeconds: normalizeInt(
			raw.matchCycleSeconds,
			MIN_CYCLE_SECONDS,
			MAX_CYCLE_SECONDS,
			DEFAULT_RANK_SETTINGS.matchCycleSeconds,
		),
		matchPlaylist: normalizePlaylist(raw.matchPlaylist),
		refreshInterval: typeof refresh === "number" && Number.isFinite(refresh) && refresh > 0 ? Math.round(refresh) : 0,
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

/** Seconds between last-match field rotations. */
export function cycleSeconds(settings: NormalizedRankSettings): number {
	return normalizeInt(settings.matchCycleSeconds, MIN_CYCLE_SECONDS, MAX_CYCLE_SECONDS, 6);
}

/** Kept for the property inspector preview of the effective refresh interval. */
export function rankRefreshSeconds(settings: NormalizedRankSettings, interval: number): number {
	return effectiveRefreshSeconds(interval, {
		platform: "pc",
		profileId: undefined,
		profileName: undefined,
		refreshInterval: settings.refreshInterval > 0 ? settings.refreshInterval : 300,
		accentColor: "rank",
	});
}

/** Fields a matched UI should offer; exported so the inspector lists the same set. */
export const AVAILABLE_MATCH_FIELDS: readonly MatchField[] = MATCH_FIELDS;

export type RankSettingsIssue = SettingsIssue;
