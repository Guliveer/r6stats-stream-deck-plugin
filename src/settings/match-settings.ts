import { normalizeMatchFields, type MatchField } from "../statistics/last-match";
import { normalizeHexColor, normalizePlayerOverride } from "./normalize";
import type { MatchLinkTarget } from "../statistics/profile-links";
import { PLAYLIST_FILTERS, type PlaylistFilter, type PlayerOverride } from "./types";

export const MIN_MATCH_CYCLE_SECONDS = 3;
export const MAX_MATCH_CYCLE_SECONDS = 60;

export type LastMatchPress = "refresh" | "step" | "auto" | MatchLinkTarget;

export type LastMatchSettings = {
	/** Fields the key can show, in order. */
	fields?: MatchField[];
	cycleSeconds?: number;
	/** The single "On click" choice: refresh, step, auto-rotate, or open a site. */
	onPress?: LastMatchPress;
	playlist?: PlaylistFilter;
	refreshInterval?: number;
	backgroundColor?: string;
	overridePlayer?: boolean;
	platform?: string;
	profileId?: string;
	profileName?: string;
};

export interface NormalizedMatchSettings extends PlayerOverride {
	fields: MatchField[];
	cycleSeconds: number;
	onPress: LastMatchPress;
	playlist: PlaylistFilter;
	refreshInterval: number;
	backgroundColor: string;
}

export const DEFAULT_MATCH_SETTINGS: NormalizedMatchSettings = {
	fields: ["kda", "rp", "score"],
	cycleSeconds: 6,
	onPress: "refresh",
	playlist: "all",
	refreshInterval: 0,
	backgroundColor: "",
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
		if (value === "auto") return "auto";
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

export function normalizeMatchSettings(settings: LastMatchSettings | undefined): NormalizedMatchSettings {
	const raw: Record<string, unknown> =
		typeof settings === "object" && settings !== null ? (settings as Record<string, unknown>) : {};
	const playlist =
		typeof raw.playlist === "string" && (PLAYLIST_FILTERS as readonly string[]).includes(raw.playlist)
			? (raw.playlist as PlaylistFilter)
			: DEFAULT_MATCH_SETTINGS.playlist;
	const refresh = typeof raw.refreshInterval === "string" ? Number(raw.refreshInterval) : raw.refreshInterval;

	return {
		fields: normalizeMatchFields(raw.fields, DEFAULT_MATCH_SETTINGS.fields),
		// Older settings stored auto-rotation separately; migrate it into On click.
		onPress: raw.onPress === undefined && asBoolean(raw.cycle, false) ? "auto" : asOnPress(raw.onPress),
		cycleSeconds: asInt(
			raw.cycleSeconds,
			MIN_MATCH_CYCLE_SECONDS,
			MAX_MATCH_CYCLE_SECONDS,
			DEFAULT_MATCH_SETTINGS.cycleSeconds,
		),
		playlist,
		refreshInterval: typeof refresh === "number" && Number.isFinite(refresh) && refresh > 0 ? Math.round(refresh) : 0,
		backgroundColor: normalizeHexColor(raw.backgroundColor),
		...normalizePlayerOverride(raw),
	};
}
