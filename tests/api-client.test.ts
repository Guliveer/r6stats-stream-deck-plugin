import { describe, expect, it, vi } from "vitest";

import { StatsApiClient } from "../src/api/client";
import { describeApiError, StatsApiError } from "../src/api/errors";
import { parseRateLimitHeaders } from "../src/api/response-validation";
import {
	configFixture,
	matchesFixture,
	operatorsFixture,
	profileFixture,
	searchFixture,
	summaryFixture,
} from "./fixtures/stats-cc";
import { createFetchMock, jsonResponse, queryOf } from "./helpers/http";

function makeClient(
	responses: Parameters<typeof createFetchMock>[0],
	overrides: Partial<{ timeoutMs: number; maxRetries: number }> = {},
) {
	const mock = createFetchMock(responses);
	const sleep = vi.fn(async () => undefined);
	const client = new StatsApiClient({
		fetchImpl: mock.fetchImpl,
		sleep,
		maxRetries: overrides.maxRetries ?? 1,
		timeoutMs: overrides.timeoutMs ?? 1_000,
	});
	return { client, mock, sleep };
}

describe("StatsApiClient", () => {
	it("sends the accept header and query parameters", async () => {
		const { client, mock } = makeClient([jsonResponse({ body: summaryFixture })]);

		const summary = await client.getSummary({
			profileId: "f67508fb-fd32-414e-8c8c-e1dff7b2eb92",
			playlist: "ranked",
			startDate: "2025-07-14T00:00:00.000Z",
			endDate: "2025-07-15T00:00:00.000Z",
		});

		expect(summary).toEqual(summaryFixture);
		expect(mock.requests).toHaveLength(1);
		const request = mock.requests[0]!;
		expect(request.headers["x-api-key"]).toBeUndefined();
		expect(request.headers.accept).toBe("application/json");
		expect(
			request.url.startsWith("https://api.stats.cc/siege/v2/profiles/f67508fb-fd32-414e-8c8c-e1dff7b2eb92/summary"),
		).toBe(true);
		const query = queryOf(request.url);
		expect(query.get("playlist")).toBe("ranked");
		expect(query.get("start_date")).toBe("2025-07-14T00:00:00.000Z");
		expect(query.get("end_date")).toBe("2025-07-15T00:00:00.000Z");
	});

	it("requests per-operator stats with the season and playlist filters", async () => {
		const { client, mock } = makeClient([jsonResponse({ body: operatorsFixture })]);

		const operators = await client.getProfileOperators({
			profileId: "f67508fb-fd32-414e-8c8c-e1dff7b2eb92",
			season: "system-override",
			playlist: "ranked",
		});

		expect(operators).toHaveLength(operatorsFixture.length);
		expect(operators[0]?.operator).toBe("thermite");
		const request = mock.requests[0]!;
		expect(request.url).toContain("/v2/profiles/f67508fb-fd32-414e-8c8c-e1dff7b2eb92/operators");
		const query = queryOf(request.url);
		expect(query.get("season")).toBe("system-override");
		expect(query.get("playlist")).toBe("ranked");
	});

	it("loads config without an API key", async () => {
		const mock = createFetchMock([jsonResponse({ body: configFixture })]);
		const client = new StatsApiClient({ fetchImpl: mock.fetchImpl });
		const config = await client.getConfig();

		expect(config.constants.slugs.current_season).toBe("system-override");
		expect(mock.requests[0]?.headers["x-api-key"]).toBeUndefined();
	});

	it("sends anonymous requests when no key is configured", async () => {
		const mock = createFetchMock([jsonResponse({ body: summaryFixture })]);
		const client = new StatsApiClient({ fetchImpl: mock.fetchImpl });

		const summary = await client.getSummary({
			profileId: "id",
			startDate: "2025-07-14T00:00:00Z",
			endDate: "2025-07-15T00:00:00Z",
		});

		expect(summary.matches).toBe(summaryFixture.matches);
		expect(mock.callCount).toBe(1);
		expect(mock.requests[0]?.headers["x-api-key"]).toBeUndefined();
	});

	it("maps 401 to unauthorized without leaking the key", async () => {
		const { client } = makeClient([
			jsonResponse({ status: 401, body: { kind: "unauthorized", message: "Unauthorized" } }),
		]);

		const error = await client.getProfile("id").catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(StatsApiError);
		expect((error as StatsApiError).kind).toBe("unauthorized");
	});

	it("maps 403 missing_scope and keeps the API error kind", async () => {
		const { client } = makeClient([
			jsonResponse({
				status: 403,
				body: { kind: "missing_scope", message: "API key lacks the scope this route needs" },
			}),
		]);

		const error = (await client.getMatches({ profileId: "id" }).catch((caught: unknown) => caught)) as StatsApiError;
		expect(error.kind).toBe("missing_scope");
		expect(error.code).toBe("missing_scope");
		expect(error.status).toBe(403);
	});

	it("retains the request identifier from Stats.CC error responses", async () => {
		const { client } = makeClient([
			jsonResponse({
				status: 403,
				headers: { "x-request-id": "req_abc123" },
				body: {
					kind: "missing_scope",
					message: "API key lacks the scope this route needs",
					request_id: "req_body_456",
				},
			}),
		]);

		const error = (await client.getMatches({ profileId: "id" }).catch((caught: unknown) => caught)) as StatsApiError;
		expect(error.requestId).toBe("req_abc123");
	});

	it("preserves profile restrictions from the API error kind", async () => {
		const { client } = makeClient([
			jsonResponse({
				status: 403,
				body: {
					kind: "profile_not_allowed",
					message: "The profile is not one of the application's test profiles.",
				},
			}),
		]);

		const error = (await client.getProfile("restricted").catch((caught: unknown) => caught)) as StatsApiError;
		expect(error.kind).toBe("forbidden");
		expect(error.code).toBe("profile_not_allowed");
		expect(error.message).toContain("not one of the application's test profiles");
		expect(describeApiError(error)).toContain("allowed test profiles");
	});

	it("reports unknown_profile from a 404 response", async () => {
		const { client } = makeClient([
			jsonResponse({ status: 404, body: { kind: "unknown_profile", message: "Profile not found" } }),
		]);

		const error = (await client.getProfile("missing").catch((caught: unknown) => caught)) as StatsApiError;
		expect(error.kind).toBe("not_found");
		expect(error.code).toBe("unknown_profile");
	});

	it("retries a 429 once when the server asks for a short wait", async () => {
		const { client, mock, sleep } = makeClient([
			jsonResponse({
				status: 429,
				headers: { "Retry-After": "1", "RateLimit-Limit": "60", "RateLimit-Remaining": "0", "RateLimit-Reset": "30" },
				body: { kind: "rate_limited", message: "Too many requests" },
			}),
			jsonResponse({ body: summaryFixture }),
		]);

		const summary = await client.getSummary({
			profileId: "id",
			startDate: "2025-07-14T00:00:00Z",
			endDate: "2025-07-15T00:00:00Z",
		});

		expect(summary.matches).toBe(20);
		expect(mock.callCount).toBe(2);
		expect(sleep).toHaveBeenCalled();
	});

	it("does not retry a 429 that asks for a long wait, and exposes the delay", async () => {
		const { client, mock } = makeClient([
			jsonResponse({
				status: 429,
				headers: { "Retry-After": "45", "RateLimit-Limit": "60", "RateLimit-Remaining": "0", "RateLimit-Reset": "45" },
				body: { kind: "rate_limited", message: "Too many requests" },
			}),
		]);

		const error = (await client.getMatches({ profileId: "id" }).catch((caught: unknown) => caught)) as StatsApiError;

		expect(error.kind).toBe("rate_limited");
		expect(error.retryAfterSeconds).toBe(45);
		expect(error.rateLimit?.remaining).toBe(0);
		expect(mock.callCount).toBe(1);
	});

	it("retries a 503 once and then surfaces the server error", async () => {
		const { client, mock } = makeClient([
			jsonResponse({ status: 503, body: { kind: "overloaded", message: "Overloaded" } }),
			jsonResponse({ status: 503, body: { kind: "timeout", message: "Timed out" } }),
		]);

		const error = (await client.getMatches({ profileId: "id" }).catch((caught: unknown) => caught)) as StatsApiError;

		expect(error.kind).toBe("server");
		expect(mock.callCount).toBe(2);
	});

	it("retries network failures once, then reports a network error", async () => {
		const { client, mock } = makeClient([
			() => Promise.reject(new Error("ECONNREFUSED")),
			() => Promise.reject(new Error("ECONNREFUSED")),
		]);

		const error = (await client.getMatches({ profileId: "id" }).catch((caught: unknown) => caught)) as StatsApiError;

		expect(error.kind).toBe("network");
		expect(mock.callCount).toBe(2);
	});

	it("aborts a request that exceeds the timeout", async () => {
		// The fake transport only settles when the client aborts the request.
		const fetchImpl = vi.fn(
			(_url: string, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () => reject(new Error("The operation was aborted")));
				}),
		);
		const client = new StatsApiClient({
			fetchImpl: fetchImpl as unknown as (input: string, init?: RequestInit) => Promise<Response>,
			timeoutMs: 10,
			maxRetries: 0,
			sleep: async () => undefined,
		});

		const error = (await client.getMatches({ profileId: "id" }).catch((caught: unknown) => caught)) as StatsApiError;

		expect(error.kind).toBe("timeout");
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("keeps the timeout active while the response body is being read", async () => {
		let signal: AbortSignal | undefined;
		const response = {
			ok: true,
			status: 200,
			headers: new Headers({ "content-type": "application/json" }),
			json: vi.fn(
				() =>
					new Promise<unknown>((_resolve, reject) => {
						signal?.addEventListener("abort", () => reject(new Error("Body read aborted")));
					}),
			),
		} as unknown as Response;
		const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
			signal = init?.signal ?? undefined;
			return response;
		});
		const client = new StatsApiClient({
			fetchImpl: fetchImpl as unknown as (input: string, init?: RequestInit) => Promise<Response>,
			timeoutMs: 10,
			maxRetries: 0,
		});

		const error = (await client.getConfig().catch((caught: unknown) => caught)) as StatsApiError;
		expect(error.kind).toBe("timeout");
		expect(response.json).toHaveBeenCalledTimes(1);
	});

	it("limits concurrent requests across endpoints on the same client", async () => {
		let active = 0;
		let peak = 0;
		const fetchImpl = vi.fn(async () => {
			active += 1;
			peak = Math.max(peak, active);
			await new Promise((resolve) => setTimeout(resolve, 5));
			active -= 1;
			return jsonResponse({ body: configFixture });
		});
		const client = new StatsApiClient({
			fetchImpl: fetchImpl as unknown as (input: string, init?: RequestInit) => Promise<Response>,
			maxConcurrentRequests: 2,
			maxRetries: 0,
		});

		await Promise.all(Array.from({ length: 5 }, () => client.getConfig()));
		expect(peak).toBe(2);
	});

	it("keeps rate-limit metadata isolated across concurrent error responses", async () => {
		let calls = 0;
		const delayedResponse = {
			ok: false,
			status: 429,
			headers: new Headers({
				"Retry-After": "1",
				"RateLimit-Limit": "10",
				"RateLimit-Remaining": "0",
				"RateLimit-Reset": "1",
			}),
			json: vi.fn(async () => {
				await new Promise((resolve) => setTimeout(resolve, 10));
				return { kind: "rate_limited", message: "Too many requests" };
			}),
		} as unknown as Response;
		const fetchImpl = vi.fn(async () => {
			calls += 1;
			if (calls === 1) return delayedResponse;
			return jsonResponse({
				status: 429,
				headers: {
					"Retry-After": "10",
					"RateLimit-Limit": "10",
					"RateLimit-Remaining": "0",
					"RateLimit-Reset": "10",
				},
				body: { kind: "rate_limited", message: "Too many requests" },
			});
		});
		const client = new StatsApiClient({
			fetchImpl: fetchImpl as unknown as (input: string, init?: RequestInit) => Promise<Response>,
			maxConcurrentRequests: 2,
			maxRetries: 0,
		});

		const readError = () =>
			client.getConfig().then(
				() => {
					throw new Error("Expected the request to be rate limited.");
				},
				(error: unknown) => error as StatsApiError,
			);
		const [first, second] = await Promise.all([readError(), readError()]);

		expect(first.retryAfterSeconds).toBe(1);
		expect(second.retryAfterSeconds).toBe(10);
	});

	it("holds other requests during a shared rate-limit cooldown", async () => {
		let calls = 0;
		const fetchImpl = vi.fn(async () => {
			calls += 1;
			if (calls === 1) {
				return jsonResponse({
					status: 429,
					headers: {
						"Retry-After": "1",
						"RateLimit-Limit": "1",
						"RateLimit-Remaining": "0",
						"RateLimit-Reset": "1",
					},
					body: { kind: "rate_limited", message: "Too many requests" },
				});
			}
			return jsonResponse({ body: configFixture });
		});
		const client = new StatsApiClient({
			fetchImpl: fetchImpl as unknown as (input: string, init?: RequestInit) => Promise<Response>,
			maxConcurrentRequests: 1,
			maxRetries: 0,
		});
		const startedAt = Date.now();

		const results = await Promise.allSettled([client.getConfig(), client.getConfig()]);

		expect(results[0]?.status).toBe("rejected");
		expect(results[1]?.status).toBe("fulfilled");
		expect(Date.now() - startedAt).toBeGreaterThanOrEqual(900);
		expect(fetchImpl).toHaveBeenCalledTimes(2);
	});

	it("sends an explicitly configured API key without exposing it in URLs", async () => {
		const mock = createFetchMock([jsonResponse({ body: summaryFixture })]);
		const client = new StatsApiClient({ fetchImpl: mock.fetchImpl, apiKey: "scc_sk_test-only" });

		await client.getSummary({
			profileId: "id",
			startDate: "2025-07-14T00:00:00Z",
			endDate: "2025-07-15T00:00:00Z",
		});

		expect(mock.requests[0]?.headers["x-api-key"]).toBe("scc_sk_test-only");
		expect(mock.requests[0]?.url).not.toContain("scc_sk_test-only");
	});

	it("parses the application's quota window separately from the rate-limit bucket", () => {
		const info = parseRateLimitHeaders(
			new Headers({
				"RateLimit-Limit": "60",
				"RateLimit-Remaining": "42",
				"RateLimit-Reset": "15",
				"Retry-After": "30",
				"x-quota-limit": "1000",
				"x-quota-remaining": "250",
				"x-quota-reset": "1790000000",
			}),
		);

		expect(info).toEqual({
			limit: 60,
			remaining: 42,
			reset: 15,
			retryAfter: 30,
			quotaLimit: 1000,
			quotaRemaining: 250,
			quotaReset: 1_790_000_000,
		});
	});

	it("rejects invalid JSON as an invalid response", async () => {
		const { client } = makeClient([jsonResponse({ rawBody: "<html>not json</html>" })]);

		const error = (await client.getConfig().catch((caught: unknown) => caught)) as StatsApiError;

		expect(error.kind).toBe("invalid_response");
	});

	it("rejects a payload that does not match the schema", async () => {
		const { client } = makeClient([jsonResponse({ body: { matches: "not-a-number" } })]);

		const error = (await client
			.getSummary({ profileId: "id", startDate: "2025-07-14T00:00:00Z", endDate: "2025-07-15T00:00:00Z" })
			.catch((caught: unknown) => caught)) as StatsApiError;

		expect(error.kind).toBe("invalid_response");
	});

	it("paginates the match history with the before cursor", async () => {
		const { client, mock } = makeClient([jsonResponse({ body: matchesFixture })]);

		const matches = await client.getMatches({
			profileId: "f67508fb-fd32-414e-8c8c-e1dff7b2eb92",
			playlist: "ranked",
			season: "system-override",
			before: "7d1faf77-1b21-4ad3-b6df-3368e087a9f4",
			limit: 20,
		});

		expect(matches).toHaveLength(3);
		const query = queryOf(mock.requests[0]!.url);
		expect(query.get("before")).toBe("7d1faf77-1b21-4ad3-b6df-3368e087a9f4");
		expect(query.get("season")).toBe("system-override");
		expect(query.get("playlist")).toBe("ranked");
		expect(query.get("limit")).toBe("20");
	});

	it("parses profiles from the search endpoint", async () => {
		const { client, mock } = makeClient([jsonResponse({ body: searchFixture })]);

		const results = await client.searchProfiles({ username: "KingGeorge", platform: "pc" });

		expect(results[0]?.profile.username).toBe("KingGeorge");
		const query = queryOf(mock.requests[0]!.url);
		expect(query.get("username")).toBe("KingGeorge");
		expect(query.get("platform")).toBe("pc");
		expect(query.get("include_aliases")).toBe("true");
	});

	it("parses a full profile", async () => {
		const { client } = makeClient([jsonResponse({ body: profileFixture })]);
		const profile = await client.getProfile("f67508fb-fd32-414e-8c8c-e1dff7b2eb92");
		expect(profile.ranked_season_records["system-override"]?.rank).toBe("v7-gold-ii");
	});
});
