import { LINK_TARGETS, type LinkTarget } from "../statistics/profile-links";
import { normalizePlayerOverride } from "./normalize";
import type { PlayerOverride } from "./types";

/** What the key draws: the site logo, the player's avatar or the current rank. */
export type LinkGraphic = "site" | "avatar" | "rank";

export const LINK_GRAPHICS: readonly LinkGraphic[] = ["site", "avatar", "rank"];

/** Settings stored per link action instance. */
export type LinkSettings = {
	target?: LinkTarget;
	/** `avatar` needs a profile with an avatar; the site icon is the fallback. */
	graphic?: LinkGraphic;
	overridePlayer?: boolean;
	platform?: string;
	profileId?: string;
	profileName?: string;
};

export interface NormalizedLinkSettings extends PlayerOverride {
	target: LinkTarget;
	graphic: LinkGraphic;
}

export const DEFAULT_LINK_SETTINGS: NormalizedLinkSettings = {
	target: "statscc",
	graphic: "site",
	overridePlayer: false,
	platform: "",
	profileId: "",
	profileName: "",
};

function normalizeTarget(value: unknown): LinkTarget {
	return typeof value === "string" && (LINK_TARGETS as readonly string[]).includes(value)
		? (value as LinkTarget)
		: DEFAULT_LINK_SETTINGS.target;
}

export function normalizeLinkSettings(settings: LinkSettings | undefined): NormalizedLinkSettings {
	const raw: Record<string, unknown> =
		typeof settings === "object" && settings !== null ? (settings as Record<string, unknown>) : {};
	return {
		target: normalizeTarget(raw.target),
		graphic:
			typeof raw.graphic === "string" && (LINK_GRAPHICS as readonly string[]).includes(raw.graphic)
				? (raw.graphic as LinkGraphic)
				: DEFAULT_LINK_SETTINGS.graphic,
		...normalizePlayerOverride(raw),
	};
}

/**
 * The caption is Stream Deck's own key title, so the plugin never writes one: the
 * user edits it with the standard Title field of the property inspector.
 */
