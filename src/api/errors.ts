import type { RateLimitInfo } from "./types";

/**
 * Normalized reasons a Stats.CC request can fail. Everything that reaches the UI
 * or a key's rendered state is one of these; raw HTTP details stay in the client.
 */
export type ApiErrorKind =
	| "unauthorized"
	| "missing_scope"
	| "forbidden"
	| "rate_limited"
	| "not_found"
	| "validation"
	| "server"
	| "timeout"
	| "network"
	| "invalid_response"
	| "unknown";

export interface ApiErrorOptions {
	kind: ApiErrorKind;
	message: string;
	status?: number;
	/** Machine-readable `kind` returned by the API body, when present. */
	code?: string;
	retryAfterSeconds?: number;
	requestId?: string;
	rateLimit?: RateLimitInfo;
	cause?: unknown;
}

/**
 * A single error type for every transport/validation failure. `message` never
 * contains credentials: the client only ever puts the request path and the
 * API-provided message here, never the full query string.
 */
export class StatsApiError extends Error {
	readonly kind: ApiErrorKind;
	readonly status?: number;
	readonly code?: string;
	readonly retryAfterSeconds?: number;
	readonly requestId?: string;
	readonly rateLimit?: RateLimitInfo;

	constructor(options: ApiErrorOptions) {
		super(options.message, options.cause === undefined ? undefined : { cause: options.cause });
		this.name = "StatsApiError";
		this.kind = options.kind;
		if (options.status !== undefined) this.status = options.status;
		if (options.code !== undefined) this.code = options.code;
		if (options.retryAfterSeconds !== undefined) this.retryAfterSeconds = options.retryAfterSeconds;
		if (options.requestId !== undefined) this.requestId = options.requestId;
		if (options.rateLimit !== undefined) this.rateLimit = options.rateLimit;
	}

	/** True for failures where retrying later (not immediately) may succeed. */
	get isRetryable(): boolean {
		return this.kind === "server" || this.kind === "timeout" || this.kind === "network";
	}
}

/** Type guard used by the action so non-API failures never crash a key. */
export function isStatsApiError(error: unknown): error is StatsApiError {
	return error instanceof StatsApiError;
}

/** Maps an API error kind to a short, user-facing explanation. */
export function describeApiError(error: StatsApiError): string {
	switch (error.kind) {
		case "unauthorized":
			return "Stats.CC refused the request.";
		case "missing_scope":
			return "Stats.CC denied access to this data. Check the application's scopes.";
		case "forbidden":
			switch (error.code) {
				case "profile_not_allowed":
					return "This profile is not in the application's allowed test profiles. Add it in Stats.CC settings or use an application with production access.";
				case "application_revoked":
					return "Stats.CC has revoked access for this application.";
				case "ip_not_allowed":
				case "origin_not_allowed":
					return "Stats.CC rejected this request from the current network or origin.";
				default:
					return "Stats.CC refused this request.";
			}
		case "rate_limited": {
			if (error.code === "quota_exceeded") {
				const wait = error.retryAfterSeconds;
				return wait && wait > 0
					? `Stats.CC application quota exhausted. Try again in ${wait}s.`
					: "Stats.CC application quota exhausted. Try again after its quota resets.";
			}
			const wait = error.retryAfterSeconds;
			return wait && wait > 0 ? `Stats.CC rate limit reached, retrying in ${wait}s.` : "Stats.CC rate limit reached.";
		}
		case "not_found":
			if (error.code === "unknown_profile") return "Profile not found on Stats.CC.";
			if (error.code === "unknown_playlist") return "That playlist is not available on Stats.CC.";
			if (error.code === "unknown_season") return "That season is not available on Stats.CC.";
			if (error.code === "unknown_match") {
				return "Stats.CC could not find the match used for pagination. Refresh the profile.";
			}
			return "Stats.CC could not find that data.";
		case "validation":
			return "Stats.CC rejected the request parameters.";
		case "server":
			return "Stats.CC is having trouble. Try again later.";
		case "timeout":
			return "Stats.CC did not respond in time.";
		case "network":
			return "Could not reach Stats.CC. Check your connection.";
		case "invalid_response":
			return "Stats.CC returned an unexpected response.";
		default:
			return "Unexpected Stats.CC error.";
	}
}

/** Adds the server-side request ID to diagnostic logs without changing user-facing text. */
export function apiErrorLogMessage(error: unknown): string {
	if (!(error instanceof StatsApiError)) {
		return error instanceof Error ? error.message : "Unexpected error.";
	}
	return error.requestId ? `${error.message} [request_id: ${error.requestId}]` : error.message;
}
