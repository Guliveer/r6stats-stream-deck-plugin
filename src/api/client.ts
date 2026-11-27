import { describeApiError, StatsApiError } from "./errors";
import {
	parseConfig,
	parseMatches,
	parseProfile,
	parseRateLimitHeaders,
	parseSearchResults,
	parseSummary,
} from "./response-validation";
import type {
	ConfigEntity,
	FullProfileEntity,
	ProfileMatchEntity,
	ProfileSummaryEntity,
	RateLimitInfo,
	SearchProfileEntity,
} from "./types";

/** Base URL of the Statistics.CC Siege API, as documented at https://api.stats.cc/siege/docs. */
export const STATS_CC_BASE_URL = "https://api.stats.cc/siege";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface StatsApiClientOptions {
	baseUrl?: string;
	/** Injectable transport, primarily for tests. */
	fetchImpl?: FetchLike;
	/** Per-request timeout, guarded with an AbortController. */
	timeoutMs?: number;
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
	private lastRateLimit: RateLimitInfo = { limit: null, remaining: null, reset: null, retryAfter: null };

	constructor(options: StatsApiClientOptions = {}) {
		this.baseUrl = (options.baseUrl ?? STATS_CC_BASE_URL).replace(/\/+$/, "");
		this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
		this.timeoutMs = options.timeoutMs ?? 10_000;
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
		const payload = await this.request(`/v2/profiles/${encodeURIComponent(params.profileId)}/matches`, {
			query: {
				playlist: params.playlist,
				season: params.season,
				before: params.before,
				limit: params.limit ?? 20,
			},
		});
		return parseMatches(payload);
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
		// Stats.CC answers anonymous requests; the plugin has no API-key setting.
		return { accept: "application/json" };
	}

	private backoffMs(attempt: number): number {
		return this.baseRetryDelayMs * 2 ** (attempt - 1);
	}

	private async request(path: string, options: RequestOptions = {}): Promise<unknown> {
		const headers = this.buildHeaders();
		const url = this.buildUrl(path, options.query);
		let attempt = 0;

		for (;;) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), this.timeoutMs);
			let response: Response;
			try {
				response = await this.fetchImpl(url, { method: "GET", headers, signal: controller.signal });
			} catch (error) {
				const timedOut = controller.signal.aborted;
				if (attempt < this.maxRetries) {
					attempt += 1;
					await this.sleep(this.backoffMs(attempt));
					continue;
				}
				throw new StatsApiError({
					kind: timedOut ? "timeout" : "network",
					message: timedOut
						? `Stats.CC did not respond within ${this.timeoutMs}ms (${path}).`
						: `Could not reach Stats.CC (${path}).`,
					cause: error,
				});
			} finally {
				clearTimeout(timer);
			}

			this.lastRateLimit = parseRateLimitHeaders(response.headers);

			if (response.ok) {
				return await this.readJson(response, path);
			}

			const error = await this.toError(response, path);
			if (error.kind === "rate_limited") {
				this.lastRateLimit = { ...this.lastRateLimit, retryAfter: error.retryAfterSeconds ?? null };
				// Only a short, explicitly announced wait is worth retrying; anything
				// longer must not burn the remaining quota.
				const retryAfter = error.retryAfterSeconds;
				if (attempt < this.maxRetries && retryAfter !== undefined && retryAfter <= 2) {
					attempt += 1;
					await this.sleep(retryAfter * 1000);
					continue;
				}
				throw error;
			}
			if (error.kind === "server" && attempt < this.maxRetries) {
				attempt += 1;
				await this.sleep(this.backoffMs(attempt));
				continue;
			}
			throw error;
		}
	}

	private async readJson(response: Response, path: string): Promise<unknown> {
		try {
			return (await response.json()) as unknown;
		} catch (error) {
			throw new StatsApiError({
				kind: "invalid_response",
				message: `Stats.CC returned invalid JSON (${path}).`,
				status: response.status,
				cause: error,
			});
		}
	}

	private async toError(response: Response, path: string): Promise<StatsApiError> {
		let code: string | undefined;
		let message: string | undefined;
		try {
			const body = (await response.json()) as unknown;
			if (typeof body === "object" && body !== null) {
				const record = body as Record<string, unknown>;
				if (typeof record.kind === "string") code = record.kind;
				if (typeof record.message === "string") message = record.message;
			}
		} catch {
			// A non-JSON error body is not fatal; the status still classifies it.
		}

		const kind =
			response.status === 401
				? "unauthorized"
				: response.status === 403
					? "missing_scope"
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
			rateLimit: this.lastRateLimit,
		});

		if (kind === "rate_limited") {
			const retryAfter = this.lastRateLimit.retryAfter ?? this.lastRateLimit.reset ?? undefined;
			return new StatsApiError({
				kind,
				status: response.status,
				code,
				message: `${message ?? "Too many requests"} (${path})`,
				retryAfterSeconds: retryAfter ?? undefined,
				rateLimit: this.lastRateLimit,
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
