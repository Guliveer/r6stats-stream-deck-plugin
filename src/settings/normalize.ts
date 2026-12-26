import { normalizeCycleFields } from "./cycle-settings";
import {
	DEFAULT_GLOBAL_SETTINGS,
	DEFAULT_KEY_SETTINGS,
	DEFAULT_ANIMATION_MODE,
	DEFAULT_REFRESH_SECONDS,
	DEFAULT_ROTATE_SECONDS,
	MAX_ROTATE_SECONDS,
	MIN_ROTATE_SECONDS,
	DISPLAY_STYLES,
	GAUGE_RANGES,
	MAX_REFRESH_SECONDS,
	METRIC_IDS,
	MIN_REFRESH_SECONDS,
	PERIOD_IDS,
	PLAYLIST_FILTERS,
	RANK_DISPLAYS,
	isAnimationMode,
	type DisplayStyle,
	type EffectiveTarget,
	type GlobalSettings,
	type KeySettings,
	type MetricId,
	type NormalizedGlobalSettings,
	type NormalizedKeySettings,
	type PeriodId,
	type PlayerOverride,
	type PlaylistFilter,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function pickOptional<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
	return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

function trimToUndefined(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function trimToEmpty(value: unknown): string {
	return trimToUndefined(value) ?? "";
}

function asBoolean(value: unknown, fallback: boolean): boolean {
	if (typeof value === "boolean") return value;
	if (value === "true") return true;
	if (value === "false") return false;
	return fallback;
}

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Normalises a colour to `#rrggbb`, or `""` for "use the default". Anything that
 * is not a hex colour is rejected, so a persisted value can never inject markup
 * into the SVG.
 */
export function normalizeHexColor(value: unknown): string {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	if (!HEX_COLOR_RE.test(trimmed)) return "";
	if (trimmed.length === 4) {
		const [r, g, b] = trimmed.slice(1).split("");
		return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
	}
	return trimmed.toLowerCase();
}

/** The plugin-wide accent: `rank` follows the rank tier colour, otherwise a hex colour. */
export function normalizeAccentColor(value: unknown): string {
	if (typeof value === "string" && value.trim().toLowerCase() === "rank") return "rank";
	return normalizeHexColor(value) || DEFAULT_GLOBAL_SETTINGS.accentColor;
}

/** Normalises the per-action player override fields shared by every action. */
export function normalizePlayerOverride(raw: Record<string, unknown>): PlayerOverride {
	return {
		overridePlayer: asBoolean(raw.overridePlayer, false),
		platform: trimToEmpty(raw.platform),
		profileId: trimToEmpty(raw.profileId),
		profileName: trimToEmpty(raw.profileName),
	};
}

/**
 * The profile an action should use: its own override when enabled and configured,
 * otherwise the plugin-wide default player.
 */
export function effectiveTarget(
	globals: NormalizedGlobalSettings,
	override: PlayerOverride | undefined,
): EffectiveTarget {
	if (!override || !override.overridePlayer) {
		return { profileId: globals.profileId, profileName: globals.profileName, platform: globals.platform };
	}
	return {
		profileId: override.profileId.length > 0 ? override.profileId : globals.profileId,
		profileName: override.profileName.length > 0 ? override.profileName : globals.profileName,
		platform: override.platform.length > 0 ? override.platform : globals.platform,
	};
}

export function isMetricId(value: unknown): value is MetricId {
	return typeof value === "string" && (METRIC_IDS as readonly string[]).includes(value);
}

/**
 * Ordered statistic list the "next statistic" press walks through. Unknown and
 * duplicate entries are dropped, and any statistic the user never moved follows
 * in the documented order, so the cycle always reaches every statistic.
 */
export function normalizeMetricOrder(value: unknown): MetricId[] {
	const seen = new Set<MetricId>();
	if (Array.isArray(value)) {
		for (const entry of value) if (isMetricId(entry)) seen.add(entry);
	}
	for (const metric of METRIC_IDS) seen.add(metric);
	return [...seen];
}

export function isPeriodId(value: unknown): value is PeriodId {
	return typeof value === "string" && (PERIOD_IDS as readonly string[]).includes(value);
}

export function isPlaylistFilter(value: unknown): value is PlaylistFilter {
	return typeof value === "string" && (PLAYLIST_FILTERS as readonly string[]).includes(value);
}

export function isDisplayStyle(value: unknown): value is DisplayStyle {
	return typeof value === "string" && (DISPLAY_STYLES as readonly string[]).includes(value);
}

/**
 * Coerces a refresh interval in seconds into the supported range. Numeric strings
 * are accepted because the property inspector's components persist strings.
 */
export function clampRefreshSeconds(value: unknown, fallback: number = DEFAULT_REFRESH_SECONDS): number {
	const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	if (typeof numeric !== "number" || !Number.isFinite(numeric)) return fallback;
	const rounded = Math.round(numeric);
	if (rounded === 0) return 0;
	return Math.min(MAX_REFRESH_SECONDS, Math.max(MIN_REFRESH_SECONDS, rounded));
}

/** Validates the action's settings, filling in documented defaults. */
function optionalNumber(value: unknown): number | null {
	const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	return typeof numeric === "number" && Number.isFinite(numeric) ? numeric : null;
}

/**
 * Coerces the Any Ranked flip interval into 3–60 seconds. Numeric strings are
 * accepted because the property inspector's inputs persist strings.
 */
export function clampRotateSeconds(value: unknown): number {
	const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	if (typeof numeric !== "number" || !Number.isFinite(numeric)) return DEFAULT_ROTATE_SECONDS;
	return Math.min(MAX_ROTATE_SECONDS, Math.max(MIN_ROTATE_SECONDS, Math.round(numeric)));
}

export function normalizeKeySettings(settings: KeySettings | undefined): NormalizedKeySettings {
	const raw: Record<string, unknown> = isRecord(settings) ? settings : {};
	return {
		metric: pick(raw.metric, METRIC_IDS, DEFAULT_KEY_SETTINGS.metric),
		period: pick(raw.period, PERIOD_IDS, DEFAULT_KEY_SETTINGS.period),
		playlist: pick(raw.playlist, PLAYLIST_FILTERS, DEFAULT_KEY_SETTINGS.playlist),
		rotateSeconds: clampRotateSeconds(raw.rotateSeconds),
		refreshInterval: clampRefreshSeconds(raw.refreshInterval, DEFAULT_KEY_SETTINGS.refreshInterval),
		displayStyle: pick(raw.displayStyle, DISPLAY_STYLES, DEFAULT_KEY_SETTINGS.displayStyle),
		rankDisplay: pick(raw.rankDisplay, RANK_DISPLAYS, DEFAULT_KEY_SETTINGS.rankDisplay),
		backgroundColor: normalizeHexColor(raw.backgroundColor),
		pressCycle: asBoolean(raw.pressCycle, DEFAULT_KEY_SETTINGS.pressCycle),
		cycleFields: normalizeCycleFields(raw.cycleFields),
		metricOrder: normalizeMetricOrder(raw.metricOrder),
		gaugeRange: pick(raw.gaugeRange, GAUGE_RANGES, DEFAULT_KEY_SETTINGS.gaugeRange),
		gaugeMin: optionalNumber(raw.gaugeMin),
		gaugeMax: optionalNumber(raw.gaugeMax),
		...normalizePlayerOverride(raw),
	};
}

/** Validates the plugin-wide settings. */
export function normalizeGlobalSettings(settings: GlobalSettings | undefined): NormalizedGlobalSettings {
	const raw: Record<string, unknown> = isRecord(settings) ? settings : {};
	return {
		platform: trimToUndefined(raw.platform) ?? DEFAULT_GLOBAL_SETTINGS.platform,
		profileId: trimToUndefined(raw.profileId),
		profileName: trimToUndefined(raw.profileName),
		refreshInterval: clampRefreshSeconds(raw.refreshInterval, DEFAULT_REFRESH_SECONDS),
		accentColor: normalizeAccentColor(raw.accentColor),
		animationMode: isAnimationMode(raw.animationMode) ? raw.animationMode : DEFAULT_ANIMATION_MODE,
	};
}

/** Normally distributed short view of the settings, safe to show in the UI. */
export function toSafeGlobalSettings(settings: NormalizedGlobalSettings) {
	return {
		platform: settings.platform,
		profileId: settings.profileId,
		profileName: settings.profileName,
		refreshInterval: settings.refreshInterval,
		accentColor: settings.accentColor,
		animationMode: settings.animationMode,
	};
}

/**
 * The computer's IANA time zone. There is no time-zone setting: periods and match
 * times are always resolved against the local clock of whoever runs Stream Deck.
 */
export function systemTimeZone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	} catch {
		return "UTC";
	}
}

export function pickOptionalPeriod(value: unknown): PeriodId | undefined {
	return pickOptional(value, PERIOD_IDS);
}

export interface SettingsIssue {
	field: "profile" | "platform" | "refreshInterval";
	severity: "error" | "warning";
	message: string;
}

/**
 * Static validation for the global settings. Live checks (is the key accepted, does
 * the profile exist) need the network and live in the statistics service.
 */
export function validateGlobalSettings(settings: NormalizedGlobalSettings): SettingsIssue[] {
	const issues: SettingsIssue[] = [];
	if (
		settings.refreshInterval !== 0 &&
		(settings.refreshInterval < MIN_REFRESH_SECONDS || settings.refreshInterval > MAX_REFRESH_SECONDS)
	) {
		issues.push({
			field: "refreshInterval",
			severity: "error",
			message: `Refresh interval must be between ${MIN_REFRESH_SECONDS} and ${MAX_REFRESH_SECONDS} seconds.`,
		});
	}
	if (!settings.profileId) {
		issues.push({ field: "profile", severity: "warning", message: "Select a player profile to show statistics." });
	}
	return issues;
}

/** Effective refresh interval for a key, in seconds. */
export function effectiveRefreshSeconds(perKey: number, globalSettings: NormalizedGlobalSettings): number {
	const seconds = perKey > 0 ? perKey : globalSettings.refreshInterval;
	return Math.min(MAX_REFRESH_SECONDS, Math.max(MIN_REFRESH_SECONDS, seconds));
}
