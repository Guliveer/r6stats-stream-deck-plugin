/** Third-party stat sites a key can open. */
export type LinkTarget = "statscc" | "tracker";

export const LINK_TARGETS: readonly LinkTarget[] = ["statscc", "tracker"];

export const LINK_SITES: Record<LinkTarget, { name: string; short: string; icon: string }> = {
	statscc: { name: "Stats.CC", short: "STATS.CC", icon: "imgs/links/statscc.png" },
	tracker: { name: "Tracker Network", short: "TRACKER", icon: "imgs/links/tracker.png" },
};

export interface LinkProfile {
	profileId?: string;
	profileName?: string;
	/** Stats.CC platform slug: `pc`, `playstation`, `xbox`. */
	platform?: string;
}

/** Tracker Network spells the platform differently from Stats.CC. */
export function trackerPlatform(platform: string | undefined): "ubi" | "psn" | "xbl" {
	switch ((platform ?? "").trim().toLowerCase()) {
		case "playstation":
		case "psn":
			return "psn";
		case "xbox":
		case "xbl":
			return "xbl";
		default:
			return "ubi";
	}
}

/** Where a last-match key opens the match it shows; `off` leaves the press alone. */
export type MatchLinkTarget = "off" | LinkTarget;
export type LastMatchOnPress = "refresh" | "step" | "auto" | MatchLinkTarget;

export const MATCH_LINK_TARGETS: readonly MatchLinkTarget[] = ["off", ...LINK_TARGETS];

export const MATCH_LINK_NAMES: Record<MatchLinkTarget, string> = {
	off: "Nothing",
	statscc: "Stats.CC match page",
	tracker: "Tracker Network match page",
};

/**
 * Match page URLs:
 * - Stats.CC: `https://stats.cc/siege/matches/{match id}`
 * - Tracker:  `https://r6.tracker.network/r6siege/matches/{match id}`
 *
 * Returns `null` when nothing should open, so the press keeps its usual job.
 */
export function buildMatchUrl(target: LastMatchOnPress, matchId: string | undefined): string | null {
	const id = matchId?.trim();
	if (!id) return null;
	if (target === "refresh" || target === "step" || target === "auto") return null;
	if (target === "off" || target === "statscc" || target === "tracker") {
		return target === "statscc"
			? `https://stats.cc/siege/matches/${encodeURIComponent(id)}`
			: `https://r6.tracker.network/r6siege/matches/${encodeURIComponent(id)}`;
	}
	return null;
}

/**
 * Profile page URLs:
 * - Stats.CC: `https://stats.cc/siege/{username}/{profile id}`
 * - Tracker:  `https://r6.tracker.network/r6siege/profile/{platform}/{username}/overview`
 *
 * Returns `null` when the profile is not configured, so the key can show its setup state.
 */
export function buildProfileUrl(target: LinkTarget, profile: LinkProfile): string | null {
	const name = profile.profileName?.trim();
	const id = profile.profileId?.trim();

	if (target === "statscc") {
		if (!id) return null;
		return `https://stats.cc/siege/${encodeURIComponent(name || id)}/${id}`;
	}

	const who = name || id;
	if (!who) return null;
	return `https://r6.tracker.network/r6siege/profile/${trackerPlatform(profile.platform)}/${encodeURIComponent(who)}/overview`;
}
