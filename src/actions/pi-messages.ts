import type { ValidationResult } from "../statistics/service";
import type { AnimationMode } from "../settings/types";

/**
 * Messages exchanged with the property inspector. Requests are validated before
 * use because anything arriving from a web view is untrusted input.
 */
export type PiRequest =
	| { event: "context"; requestId?: string }
	| { event: "search-profiles"; requestId?: string; username: string; platform: string }
	| { event: "validate"; requestId?: string }
	| { event: "refresh"; requestId?: string };

export interface ProfileSearchResult {
	id: string;
	username: string;
	platform: string;
	level: number;
	rank: string | null;
}

export type PiResponse =
	| {
			event: "context";
			requestId?: string;
			platform: string;
			profileId: string | null;
			profileName: string | null;
			refreshInterval: number;
			platforms: Array<{ slug: string; display: string }>;
			/** `rank` or a hex colour; the plugin-wide accent. */
			accentColor: string;
			/** Motion level for the keys. */
			animationMode: AnimationMode;
	  }
	| { event: "profiles"; requestId?: string; results: ProfileSearchResult[] }
	| ({ event: "validation"; requestId?: string } & ValidationResult)
	| { event: "error"; requestId?: string; message: string; kind?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function parsePiRequest(payload: unknown): PiRequest | null {
	if (!isRecord(payload)) return null;
	const event = readString(payload.event);
	const requestId = readString(payload.requestId);
	if (!event) return null;

	switch (event) {
		case "context":
			return requestId ? { event, requestId } : { event };
		case "validate":
			return requestId ? { event, requestId } : { event };
		case "refresh":
			return requestId ? { event, requestId } : { event };
		case "search-profiles": {
			const username = readString(payload.username);
			const platform = readString(payload.platform);
			if (!username || !platform) return null;
			return requestId ? { event, requestId, username, platform } : { event, username, platform };
		}
		default:
			return null;
	}
}
