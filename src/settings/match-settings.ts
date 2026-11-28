import { normalizeMatchFields, type MatchField } from "../statistics/last-match";
import { normalizeHexColor, normalizePlayerOverride } from "./normalize";
import type { MatchLinkTarget } from "../statistics/profile-links";
import {
	DEFAULT_KEY_SETTINGS,
	DISPLAY_STYLES,
	GAUGE_RANGES,
	PLAYLIST_FILTERS,
	type DisplayStyle,
	type GaugeRange,
	type PlaylistFilter,
	type PlayerOverride,
} from "./types";

export const MIN_MATCH_CYCLE_SECONDS = 3;
export const MAX_MATCH_CYCLE_SECONDS = 60;

export type LastMatchPress = "refresh" | "step" | MatchLinkTarget;

export type LastMatchSettings = {
	/** Fields the key can show, in order. */
	fields?: MatchField[];
	cycleSeconds?: number;
	/** Rotate the shown field on a timer, independently of what a click does. */
	autoCycle?: boolean;
	/** The "On click" choice: refresh, step, or open a site. */
	onPress?: LastMatchPress;
	playlist?: PlaylistFilter;
	refreshInterval?: number;
	backgroundColor?: string;
	displayStyle?: DisplayStyle;
	gaugeRange?: GaugeRange;
	gaugeMin?: number | string | null;
	gaugeMax?: number | string | null;
	overridePlayer?: boolean;
	platform?: string;
	profileId?: string;
	profileName?: string;
};

export interface NormalizedMatchSettings extends PlayerOverride {
	fields: MatchField[];
	cycleSeconds: number;
	autoCycle: boolean;
	onPress: LastMatchPress;
	playlist: PlaylistFilter;
	refreshInterval: number;
	backgroundColor: string;
	displayStyle: DisplayStyle;
	gaugeRange: GaugeRange;
	/** `null` means "not set": the ring asks for the range preset instead. */
	gaugeMin: number | null;
	gaugeMax: number | null;
}

export const DEFAULT_MATCH_SETTINGS: NormalizedMatchSettings = {
	fields: ["kda", "rp", "score"],
	cycleSeconds: 6,
	autoCycle: false,
	onPress: "refresh",
	playlist: "all",
	refreshInterval: 0,
	backgroundColor: "",
	displayStyle: DEFAULT_KEY_SETTINGS.displayStyle,
	gaugeRange: DEFAULT_KEY_SETTINGS.gaugeRange,
	gaugeMin: null,
	gaugeMax: null,
	overridePlayer: false,
	platform: "",
	profileId: "",
	profileName: "",
};

function asBoolean(value: unknown, fallback: boolean): boolean {
	if (typeof value === "boolean") return value;
	if (value === "true") return true;
	if (value === "false") return false;
	return fallback;
}

function asOnPress(value: unknown): LastMatchPress {
	if (typeof value === "string") {
		if (value === "refresh") return "refresh";
		if (value === "step") return "step";
		// "auto" used to be an On click choice; it is now the auto-cycle checkbox.
		if (value === "auto") return "step";
		if (value === "statscc" || value === "tracker") return value as MatchLinkTarget;
	}
	if (value === true) return "refresh";
	return "refresh";
}

function asInt(value: unknown, min: number, max: number, fallback: number): number {
	const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	if (typeof numeric !== "number" || !Number.isFinite(numeric)) return fallback;
	return Math.min(max, Math.max(min, Math.round(numeric)));
}

function asDisplayStyle(value: unknown): DisplayStyle {
	return typeof value === "string" && (DISPLAY_STYLES as readonly string[]).includes(value)
		? (value as DisplayStyle)
		: DEFAULT_MATCH_SETTINGS.displayStyle;
}

function asGaugeRange(value: unknown): GaugeRange {
	return typeof value === "string" && (GAUGE_RANGES as readonly string[]).includes(value)
		? (value as GaugeRange)
		: DEFAULT_MATCH_SETTINGS.gaugeRange;
}

function asOptionalNumber(value: unknown): number | null {
	const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	return typeof numeric === "number" && Number.isFinite(numeric) ? numeric : null;
}

export function normalizeMatchSettings(settings: LastMatchSettings | undefined): NormalizedMatchSettings {
	const raw: Record<string, unknown> =
		typeof settings === "object" && settings !== null ? (settings as Record<string, unknown>) : {};
	const playlist =
		typeof raw.playlist === "string" && (PLAYLIST_FILTERS as readonly string[]).includes(raw.playlist)
			? (raw.playlist as PlaylistFilter)
			: DEFAULT_MATCH_SETTINGS.playlist;
	const refresh = typeof raw.refreshInterval === "string" ? Number(raw.refreshInterval) : raw.refreshInterval;
	const legacyAuto = raw.onPress === "auto" || (raw.onPress === undefined && asBoolean(raw.cycle, false));

	return {
		fields: normalizeMatchFields(raw.fields, DEFAULT_MATCH_SETTINGS.fields),
		onPress: legacyAuto ? "step" : asOnPress(raw.onPress),
		autoCycle: asBoolean(raw.autoCycle, legacyAuto),
		cycleSeconds: asInt(
			raw.cycleSeconds,
			MIN_MATCH_CYCLE_SECONDS,
			MAX_MATCH_CYCLE_SECONDS,
			DEFAULT_MATCH_SETTINGS.cycleSeconds,
		),
		playlist,
		refreshInterval: typeof refresh === "number" && Number.isFinite(refresh) && refresh > 0 ? Math.round(refresh) : 0,
		backgroundColor: normalizeHexColor(raw.backgroundColor),
		displayStyle: asDisplayStyle(raw.displayStyle),
		gaugeRange: asGaugeRange(raw.gaugeRange),
		gaugeMin: asOptionalNumber(raw.gaugeMin),
		gaugeMax: asOptionalNumber(raw.gaugeMax),
		...normalizePlayerOverride(raw),
	};
}
