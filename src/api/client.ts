import { describeApiError, StatsApiError } from "./errors";
import {
	parseConfig,
	parseMatches,
	parseOperators,
	parseProfile,
	parseRateLimitHeaders,
	parseSearchResults,
	parseSummary,
} from "./response-validation";
import type {
	ConfigEntity,
	FullProfileEntity,
	ProfileMatchEntity,
	ProfileOperatorStatsEntity,
	ProfileSummaryEntity,
	RateLimitInfo,
	SearchProfileEntity,
} from "./types";

/** Base URL of the Statistics.CC Siege API, as documented at https://r6.stats.cc/docs. */
export const STATS_CC_BASE_URL = "https://api.stats.cc/siege";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface StatsApiClientOptions {
	baseUrl?: string;
	/** Injectable transport, primarily for tests. */
	fetchImpl?: FetchLike;
	/** Per-request timeout, guarded with an AbortController. */
	timeoutMs?: number;
	/** Optional application key for live integration tests or explicitly configured clients. */
	apiKey?: string;
	/** Maximum number of HTTP requests in flight across this client. */
	maxConcurrentRequests?: number;
	/** Sleep implementation, injectable so tests never wait on real backoff. */
	sleep?: (ms: number) => Promise<void>;
	/** Retries for network errors, timeouts and 5xx responses. 429s have their own rule. */
	maxRetries?: number;
	baseRetryDelayMs?: number;
}

type QueryValue = string | number | boolean | undefined;

interface RequestOptions {
	query?: Record<string, QueryValue>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Strongly typed client for Stats.CC. One instance is shared by every action, so
 * the rate-limit state and timeouts are applied consistently.
 */
export class StatsApiClient {
	private readonly baseUrl: string;
	private readonly fetchImpl: FetchLike;
	private readonly timeoutMs: number;
	private readonly sleep: (ms: number) => Promise<void>;
	private readonly maxRetries: number;
	private readonly baseRetryDelayMs: number;
	private readonly apiKey?: string;
	private readonly maxConcurrentRequests: number;
	private activeRequests = 0;
	private readonly requestQueue: Array<() => void> = [];
	private cooldownUntil = 0;
	private lastRateLimit: RateLimitInfo = {
		limit: null,
		remaining: null,
		reset: null,
		retryAfter: null,
		quotaLimit: null,
		quotaRemaining: null,
		quotaReset: null,
	};

	constructor(options: StatsApiClientOptions = {}) {
		this.baseUrl = (options.baseUrl ?? STATS_CC_BASE_URL).replace(/\/+$/, "");
		this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
		this.timeoutMs = options.timeoutMs ?? 10_000;
		this.apiKey = options.apiKey;
		this.maxConcurrentRequests = Math.max(1, Math.floor(options.maxConcurrentRequests ?? 4));
		this.sleep = options.sleep ?? defaultSleep;
		this.maxRetries = options.maxRetries ?? 1;
		this.baseRetryDelayMs = options.baseRetryDelayMs ?? 750;
	}

	get rateLimit(): RateLimitInfo {
		return this.lastRateLimit;
	}

	/** `GET /v2/config` — reference data every other payload refers to by slug. */
	async getConfig(): Promise<ConfigEntity> {
		const payload = await this.request("/v2/config");
		return parseConfig(payload);
	}

	/** `GET /v2/profiles/search` — requires the `profiles` scope. */
	async searchProfiles(params: {
		username: string;
		platform: string;
		limit?: number;
		includeAliases?: boolean;
	}): Promise<SearchProfileEntity[]> {
		const payload = await this.request("/v2/profiles/search", {
			query: {
				username: params.username,
				platform: params.platform,
				limit: params.limit ?? 10,
				include_aliases: params.includeAliases ?? true,
			},
		});
		return parseSearchResults(payload);
	}

	/** `GET /v2/profiles/{profile_id}` — requires the `profiles` scope. */
	async getProfile(profileId: string): Promise<FullProfileEntity> {
		const payload = await this.request(`/v2/profiles/${encodeURIComponent(profileId)}`, {
			query: { increment_views: false },
		});
		return parseProfile(payload);
	}

	/**
	 * `GET /v2/profiles/{profile_id}/summary` — aggregated totals for a window.
	 * Stats.CC floors both bounds to the hour, which is documented on the endpoint.
	 */
	async getSummary(params: {
		profileId: string;
		playlist?: string;
		startDate: string;
		endDate: string;
	}): Promise<ProfileSummaryEntity> {
		const payload = await this.request(`/v2/profiles/${encodeURIComponent(params.profileId)}/summary`, {
			query: {
				playlist: params.playlist,
				start_date: params.startDate,
				end_date: params.endDate,
			},
		});
		return parseSummary(payload);
	}

	/**
	 * `GET /v2/profiles/{profile_id}/matches` — newest first, keyset paginated.
	 * `before` is the id of the oldest match already seen.
	 */
	async getMatches(params: {
		profileId: string;
		playlist?: string;
		season?: string;
		before?: string;
		limit?: number;
	}): Promise<ProfileMatchEntity[]> {
		return (await this.getMatchesPage(params)).matches;
	}

	/** Returns parsed rows together with the unfiltered page size for safe pagination. */
	async getMatchesPage(params: {
		profileId: string;
		playlist?: string;
		season?: string;
		before?: string;
		limit?: number;
	}): Promise<{ matches: ProfileMatchEntity[]; rawCount: number }> {
		const payload = await this.request(`/v2/profiles/${encodeURIComponent(params.profileId)}/matches`, {
			query: {
				playlist: params.playlist,
				season: params.season,
				before: params.before,
				limit: params.limit ?? 20,
			},
		});
		if (!Array.isArray(payload)) {
			return { matches: parseMatches(payload), rawCount: 0 };
		}
		return { matches: parseMatches(payload), rawCount: payload.length };
	}

	/**
	 * `GET /v2/profiles/{profile_id}/operators` — per-operator round records,
	 * optionally scoped to one season and playlist.
	 */
	async getProfileOperators(params: {
		profileId: string;
		season?: string;
		playlist?: string;
	}): Promise<ProfileOperatorStatsEntity[]> {
		const payload = await this.request(`/v2/profiles/${encodeURIComponent(params.profileId)}/operators`, {
			query: { season: params.season, playlist: params.playlist },
		});
		return parseOperators(payload);
	}

	private buildUrl(path: string, query?: Record<string, QueryValue>): string {
		const url = new URL(`${this.baseUrl}${path}`);
		for (const [key, value] of Object.entries(query ?? {})) {
			if (value === undefined || value === "") continue;
			url.searchParams.set(key, String(value));
		}
		return url.toString();
	}

	private buildHeaders(): Record<string, string> {
		// Production remains keyless by default; an explicit key is never persisted or logged.
		return {
			accept: "application/json",
			...(this.apiKey ? { "x-api-key": this.apiKey } : {}),
		};
	}

	/** Fair FIFO semaphore shared by every endpoint on this client. */
	private async acquireRequestSlot(): Promise<() => void> {
		if (this.activeRequests >= this.maxConcurrentRequests) {
			await new Promise<void>((resolve) => this.requestQueue.push(resolve));
		} else {
			this.activeRequests += 1;
		}

		let released = false;
		return () => {
			if (released) return;
			released = true;
			const next = this.requestQueue.shift();
			if (next) next();
			else this.activeRequests -= 1;
		};
	}

	private backoffMs(attempt: number): number {
		return this.baseRetryDelayMs * 2 ** (attempt - 1);
	}

	/** Share a short rate-limit cooldown across every action using this client. */
	private async acquireRequestSlotWithCooldown(): Promise<() => void> {
		const initialWait = this.cooldownUntil - Date.now();
		if (initialWait > 0) await this.sleep(initialWait);

		let release = await this.acquireRequestSlot();
		const queuedWait = this.cooldownUntil - Date.now();
		if (queuedWait > 0) {
			release();
			await this.sleep(queuedWait);
			release = await this.acquireRequestSlot();
		}
		return release;
	}

	private extendRateLimitCooldown(seconds: number | undefined): void {
		if (seconds === undefined || seconds <= 0) return;
		this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + seconds * 1000);
	}

	private async request(path: string, options: RequestOptions = {}): Promise<unknown> {
		const headers = this.buildHeaders();
		const url = this.buildUrl(path, options.query);
		let attempt = 0;

		for (;;) {
			const releaseSlot = await this.acquireRequestSlotWithCooldown();
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), this.timeoutMs);
			let retryDelay: number | undefined;

			try {
				const response = await this.fetchImpl(url, { method: "GET", headers, signal: controller.signal });
				const rateLimit = parseRateLimitHeaders(response.headers);
				this.lastRateLimit = rateLimit;
				if (rateLimit.remaining === 0) {
					this.extendRateLimitCooldown(rateLimit.reset ?? undefined);
				}

				if (response.ok) return await this.readJson(response, path, controller.signal);

				const error = await this.toError(response, path, controller.signal, rateLimit);
				if (error.kind === "rate_limited") {
					const retryAfter = error.retryAfterSeconds ?? rateLimit.reset ?? undefined;
					if (error.code !== "quota_exceeded") this.extendRateLimitCooldown(retryAfter);
					if (attempt < this.maxRetries && retryAfter !== undefined && retryAfter <= 2) {
						attempt += 1;
						retryDelay = 0;
					} else {
						throw error;
					}
				} else if (error.kind === "server" && attempt < this.maxRetries) {
					attempt += 1;
					retryDelay = this.backoffMs(attempt);
				} else {
					throw error;
				}
			} catch (error) {
				if (controller.signal.aborted) {
					if (attempt < this.maxRetries) {
						attempt += 1;
						retryDelay = this.backoffMs(attempt);
					} else {
						throw new StatsApiError({
							kind: "timeout",
							message: `Stats.CC did not complete the request within ${this.timeoutMs}ms (${path}).`,
							cause: error,
						});
					}
				} else if (error instanceof StatsApiError) {
					throw error;
				} else if (attempt < this.maxRetries) {
					attempt += 1;
					retryDelay = this.backoffMs(attempt);
				} else {
					throw new StatsApiError({
						kind: "network",
						message: `Could not reach Stats.CC (${path}).`,
						cause: error,
					});
				}
			} finally {
				clearTimeout(timer);
				releaseSlot();
			}

			if (retryDelay !== undefined && retryDelay > 0) await this.sleep(retryDelay);
		}
	}

	private async readJson(response: Response, path: string, signal?: AbortSignal): Promise<unknown> {
		try {
			const payload = (await response.json()) as unknown;
			if (signal?.aborted) throw new Error("Request timed out while reading the response body.");
			return payload;
		} catch (error) {
			// Preserve aborts so the request-level timeout can classify and retry them.
			if (signal?.aborted) throw error;
			throw new StatsApiError({
				kind: "invalid_response",
				message: `Stats.CC returned invalid JSON (${path}).`,
				status: response.status,
				requestId: response.headers.get("x-request-id") ?? undefined,
				cause: error,
			});
		}
	}

	private async toError(
		response: Response,
		path: string,
		signal: AbortSignal,
		rateLimit: RateLimitInfo,
	): Promise<StatsApiError> {
		let code: string | undefined;
		let message: string | undefined;
		let requestId = response.headers.get("x-request-id") ?? undefined;
		try {
			const body = (await response.json()) as unknown;
			if (signal?.aborted) throw new Error("Request timed out while reading the error body.");
			if (typeof body === "object" && body !== null) {
				const record = body as Record<string, unknown>;
				if (typeof record.kind === "string") code = record.kind;
				if (typeof record.message === "string") message = record.message;
				if (typeof record.request_id === "string") requestId ??= record.request_id;
			}
		} catch (error) {
			// A non-JSON error body is not fatal, but a timed-out body read must
			// propagate to the request-level timeout handler.
			if (signal?.aborted) throw error;
		}

		const kind =
			response.status === 401
				? "unauthorized"
				: response.status === 403
					? code === "missing_scope"
						? "missing_scope"
						: "forbidden"
					: response.status === 429
						? "rate_limited"
						: response.status === 404
							? "not_found"
							: response.status === 400
								? "validation"
								: response.status >= 500
									? "server"
									: "unknown";

		const error = new StatsApiError({
			kind,
			status: response.status,
			code,
			message: `${message ?? `HTTP ${response.status}`} (${path})`,
			requestId,
			rateLimit,
		});

		if (kind === "rate_limited") {
			const retryAfter = rateLimit.retryAfter ?? rateLimit.reset ?? undefined;
			return new StatsApiError({
				kind,
				status: response.status,
				code,
				message: `${message ?? "Too many requests"} (${path})`,
				retryAfterSeconds: retryAfter ?? undefined,
				requestId,
				rateLimit,
			});
		}
		return error;
	}
}

/** Convenience for callers that only need a readable message. */
export function apiErrorMessage(error: unknown): string {
	if (error instanceof StatsApiError) return describeApiError(error);
	return "Unexpected error.";
}
