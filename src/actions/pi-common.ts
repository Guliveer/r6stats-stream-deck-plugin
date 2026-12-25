import streamDeck from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";

import type { StatsApiClient } from "../api/client";
import { apiErrorLogMessage, isStatsApiError } from "../api/errors";
import type { RankEntity } from "../api/types";
import type { GlobalSettings, NormalizedGlobalSettings } from "../settings/types";
import { rankDisplayName } from "../statistics/playlists";
import type { StatisticsService } from "../statistics/service";
import type { PiRequest, PiResponse, ProfileSearchResult } from "./pi-messages";

export interface PiCommonDeps {
	service: StatisticsService;
	client: StatsApiClient;
	globals(): NormalizedGlobalSettings;
	reloadGlobals(): Promise<NormalizedGlobalSettings>;
	/** Applies global settings after the inspector wrote them. */
	applyGlobals(raw: GlobalSettings): void;
	refreshAll(): Promise<void>;
	respond(payload: PiResponse): void;
}

export async function loadPlatformOptions(
	service: StatisticsService,
): Promise<Array<{ slug: string; display: string }>> {
	try {
		const config = await service.getConfig();
		return Object.values(config.platforms).map((platform) => ({ slug: platform.slug, display: platform.display }));
	} catch {
		return [
			{ slug: "pc", display: "PC" },
			{ slug: "playstation", display: "PlayStation" },
			{ slug: "xbox", display: "Xbox" },
		];
	}
}

export async function searchProfiles(
	service: StatisticsService,
	username: string,
	platform: string,
): Promise<ProfileSearchResult[]> {
	const profiles = await service.searchProfiles(username, platform);
	let ranks: Record<string, RankEntity> | undefined;
	try {
		ranks = (await service.getConfig()).ranks;
	} catch {
		// A missing config only costs the rank label in the search list.
	}
	return profiles.map((entry) => ({
		id: entry.profile.id,
		username: entry.profile.username,
		platform: entry.profile.platform,
		level: entry.profile.level,
		rank: rankDisplayName(ranks, entry.profile.ranked_season_record?.rank) ?? null,
	}));
}

export function respondToInspector(payload: PiResponse): void {
	void streamDeck.ui.sendToPropertyInspector(payload as unknown as JsonValue).catch(() => {
		// No property inspector is open; nothing to deliver.
	});
}

/**
 * Handles the property-inspector messages every action shares. Returns `true` when
 * the request was answered, `false` when the caller should handle it itself.
 */
export async function handleCommonPiRequest(request: PiRequest, deps: PiCommonDeps): Promise<boolean> {
	switch (request.event) {
		case "context": {
			const globals = await deps.reloadGlobals();
			deps.respond({
				event: "context",
				requestId: request.requestId,
				platform: globals.platform,
				profileId: globals.profileId ?? null,
				profileName: globals.profileName ?? null,
				refreshInterval: globals.refreshInterval,
				platforms: await loadPlatformOptions(deps.service),
				accentColor: globals.accentColor,
				animationMode: globals.animationMode,
			});
			return true;
		}

		case "search-profiles": {
			const results = await searchProfiles(deps.service, request.username, request.platform);
			deps.respond({ event: "profiles", requestId: request.requestId, results });
			return true;
		}

		case "validate": {
			const globals = await deps.reloadGlobals();
			const validation = await deps.service.validateConfiguration(globals);
			deps.respond({ event: "validation", requestId: request.requestId, ...validation });
			if (validation.status === "ok") await deps.refreshAll();
			return true;
		}

		default:
			return false;
	}
}

/** Shared error response for property-inspector requests. */
export function respondPiError(request: PiRequest, error: unknown, scope: string): void {
	const kind = isStatsApiError(error) ? error.kind : "unknown";
	const message = isStatsApiError(error) ? error.message : "Unexpected error.";
	streamDeck.logger.warn(`${scope} property inspector request failed: ${apiErrorLogMessage(error)}`);
	respondToInspector({ event: "error", requestId: request.requestId, message, kind });
}
