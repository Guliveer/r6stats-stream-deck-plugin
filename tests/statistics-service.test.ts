import { describe, expect, it, vi } from "vitest";

import { StatsApiClient } from "../src/api/client";
import { StatisticsService } from "../src/statistics/service";
import type { ProfileMatchEntity } from "../src/api/types";
import { configFixture, makeMatch, matchesFixture, profileFixture, summaryFixture } from "./fixtures/stats-cc";
import { createFetchMock, jsonResponse, queryOf } from "./helpers/http";

const NOW = new Date("2026-03-10T14:37:12.000Z");
const PROFILE_ID = "f67508fb-fd32-414e-8c8c-e1dff7b2eb92";

function makeService(responses: Parameters<typeof createFetchMock>[0], maxMatchPages = 10) {
	const mock = createFetchMock(responses);
	const client = new StatsApiClient({ fetchImpl: mock.fetchImpl, sleep: async () => undefined });
	const service = new StatisticsService(client, { now: () => NOW, maxMatchPages });
	return { service, mock };
}

function matchPage(count: number, newest: string, kills = 8, headshots = 4): ProfileMatchEntity[] {
	const newestMs = Date.parse(newest);
	return Array.from({ length: count }, (_, index) =>
		makeMatch({
			id: `m${index + 1}`,
			endedAt: new Date(newestMs - index * 60_000).toISOString(),
			kills,
			headshots,
		}),
	);
}

describe("StatisticsService", () => {
	it("shares one summary request between keys asking for the same window", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		const request = {
			profileId: PROFILE_ID,
			period: "24h",
			playlist: "ranked",
			timezone: "UTC",
		} as const;

		const [kd, winRate] = await Promise.all([
			service.evaluate({ ...request, metric: "kd" }),
			service.evaluate({ ...request, metric: "win-rate" }),
		]);

		expect(mock.callCount).toBe(2);
		expect(kd.result).toEqual({ ok: true, value: { kind: "ratio", value: 1.42, deaths: 100 } });
		expect(winRate.result.ok && winRate.result.value.kind === "percent").toBe(true);
	});

	it("returns the preset's daily bounds when the key asks for a gauge range", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({
				body: [
					makeMatch({ id: "day-1", endedAt: "2026-03-09T10:00:00Z", kills: 10, deaths: 5 }),
					makeMatch({ id: "day-2", endedAt: "2026-03-08T10:00:00Z", kills: 4, deaths: 8 }),
				],
			}),
			jsonResponse({ body: summaryFixture }),
		]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "kd",
			period: "7d",
			playlist: "ranked",
			timezone: "UTC",
			boundsRange: "week",
		});

		expect(response.bounds).toEqual({ min: 0.5, max: 2, days: 2 });
		expect(mock.callCount).toBe(3);
	});

	it("re-queries when the period changes", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		const base = { profileId: PROFILE_ID, metric: "kd", playlist: "ranked", timezone: "UTC" } as const;
		await service.evaluate({ ...base, period: "24h" });
		await service.evaluate({ ...base, period: "7d" });

		expect(mock.callCount).toBe(3);
		const firstSummary = queryOf(mock.requests[1]!.url).get("start_date");
		const secondSummary = queryOf(mock.requests[2]!.url).get("start_date");
		expect(firstSummary).toBe("2026-03-09T14:00:00.000Z");
		expect(secondSummary).toBe("2026-03-03T14:00:00.000Z");
	});

	it("uses the season start from the config for the season period", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "kd",
			period: "season",
			playlist: "ranked",
			timezone: "Europe/Berlin",
		});

		expect(response.window?.start.toISOString()).toBe("2025-06-03T13:00:00.000Z");
		expect(queryOf(mock.requests[1]!.url).get("start_date")).toBe("2025-06-03T13:00:00.000Z");
	});

	it("omits the playlist parameter for the all-playlists filter", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		await service.evaluate({
			profileId: PROFILE_ID,
			metric: "kills",
			period: "24h",
			playlist: "all",
			timezone: "UTC",
		});

		expect(queryOf(mock.requests[1]!.url).get("playlist")).toBeNull();
	});

	it("marks RP unsupported when the playlist board has no rank-point stat", async () => {
		const config = structuredClone(configFixture);
		config.playlists["ranked"] = {
			slug: "ranked",
			display: "Ranked",
			is_filterable: true,
			leaderboard: { board: "wins", stats: ["wins"] },
		};
		const { service } = makeService([jsonResponse({ body: config }), jsonResponse({ body: summaryFixture })]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "rp-change",
			period: "24h",
			playlist: "ranked",
			timezone: "UTC",
		});

		expect(response.result).toEqual({ ok: false, reason: "unsupported-playlist" });
	});

	it("reports an unresolved season as unavailable", async () => {
		// The config still lists a current season slug, but no entry for it.
		const config = structuredClone(configFixture);
		delete config.seasons["system-override"];
		const { service } = makeService([jsonResponse({ body: config })]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "kd",
			period: "season",
			playlist: "ranked",
			timezone: "UTC",
		});

		expect(response.window).toBeNull();
		expect(response.result).toEqual({ ok: false, reason: "no-data" });
		expect(response.reason).toBe("season-unavailable");
	});

	it("pages match history with the before cursor for headshot percentages", async () => {
		const firstPage = matchPage(20, "2026-03-09T12:00:00Z");
		const olderThanWindow = [
			makeMatch({ id: "old-1", endedAt: "2026-02-01T12:00:00Z" }),
			makeMatch({ id: "old-2", endedAt: "2026-01-30T12:00:00Z" }),
			makeMatch({ id: "old-3", endedAt: "2026-01-20T12:00:00Z" }),
		];
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: firstPage }),
			jsonResponse({ body: olderThanWindow }),
		]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "headshot-percentage",
			period: "30d",
			playlist: "ranked",
			timezone: "UTC",
		});

		expect(mock.callCount).toBe(3);
		expect(queryOf(mock.requests[2]!.url).get("before")).toBe("m20");
		expect(response.result).toEqual({ ok: true, value: { kind: "percent", value: 50 } });
	});

	it("withholds headshots when the page cap cannot cover the window", async () => {
		const page = matchPage(20, "2026-03-09T12:00:00Z");
		const { service } = makeService(
			[
				jsonResponse({ body: configFixture }),
				jsonResponse({ body: page }),
				jsonResponse({ body: page }),
				jsonResponse({ body: page }),
			],
			3,
		);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "headshot-percentage",
			period: "30d",
			playlist: "ranked",
			timezone: "UTC",
		});

		expect(response.result).toEqual({ ok: false, reason: "insufficient-data" });
	});

	it("counts cancelled matches out of headshot totals", async () => {
		const { service } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({
				body: [
					makeMatch({
						id: "canceled",
						endedAt: "2026-03-09T12:00:00Z",
						endReason: "canceled",
						kills: 10,
						headshots: 10,
					}),
					makeMatch({ id: "played", endedAt: "2026-03-09T11:00:00Z", kills: 4, headshots: 2 }),
				],
			}),
		]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "headshot-percentage",
			period: "7d",
			playlist: "ranked",
			timezone: "UTC",
		});

		expect(response.result).toEqual({ ok: true, value: { kind: "percent", value: 50 } });
	});

	it("returns no data for an empty match history", async () => {
		const { service } = makeService([jsonResponse({ body: configFixture }), jsonResponse({ body: [] })]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "headshot-percentage",
			period: "24h",
			playlist: "ranked",
			timezone: "UTC",
		});

		expect(response.result).toEqual({ ok: false, reason: "no-data" });
	});

	it("shares cached config between evaluations", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		await service.evaluate({ profileId: PROFILE_ID, metric: "kd", period: "24h", playlist: "ranked", timezone: "UTC" });
		await service.evaluate({ profileId: PROFILE_ID, metric: "kd", period: "24h", playlist: "ranked", timezone: "UTC" });

		expect(mock.callCount).toBe(2);
	});

	it("returns the rank of the current season for the info bar", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
		]);

		const rank = await service.getCurrentRank(PROFILE_ID);

		expect(rank.slug).toBe("v7-gold-ii");
		expect(rank.display).toBe("Gold II");
		expect(rank.season).toBe(configFixture.constants.slugs.current_season);
		expect(mock.callCount).toBe(2);
	});

	it("adds every ranked board for Any Ranked", async () => {
		const soloSummary = { ...summaryFixture, matches: 5, kills: 40, deaths: 30, rank_points_delta: 50, streak: -1 };
		const emptySummary = {
			...summaryFixture,
			matches: 0,
			kills: 0,
			deaths: 0,
			wins: 0,
			losses: 0,
			draws: 0,
			rank_points_delta: 0,
			streak: 0,
		};
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
			jsonResponse({ body: soloSummary }),
			jsonResponse({ body: emptySummary }),
		]);

		const response = await service.evaluate({
			profileId: PROFILE_ID,
			metric: "kills",
			period: "24h",
			playlist: "any-ranked",
			timezone: "UTC",
		});

		expect(response.result).toEqual({ ok: true, value: { kind: "count", value: 182 } });
		expect(mock.requests.map((request) => queryOf(request.url).get("playlist"))).toEqual([
			null,
			"ranked",
			"ranked-solo",
			"legend-division",
		]);
	});

	it("returns the newest match across both ranked boards for Any Ranked", async () => {
		const { service } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: [makeMatch({ id: "flex", endedAt: "2026-03-09T10:00:00Z" })] }),
			jsonResponse({
				body: [makeMatch({ id: "solo", endedAt: "2026-03-09T12:00:00Z", playlist: "ranked-solo" })],
			}),
			jsonResponse({ body: [] }),
		]);

		const match = await service.getLastMatch(PROFILE_ID, "any-ranked");

		expect(match?.id).toBe("solo");
	});

	it("shows the better ranked board for Any Ranked", async () => {
		const { service } = makeService([jsonResponse({ body: profileFixture }), jsonResponse({ body: configFixture })]);

		const rank = await service.getCurrentRank(PROFILE_ID, "any-ranked");

		expect(rank.display).toBe("Gold II");
		expect(rank.points).toBe(3612);
	});

	it("returns the Ranked Solo/Duo rank for a key on that playlist", async () => {
		const { service } = makeService([jsonResponse({ body: profileFixture }), jsonResponse({ body: configFixture })]);

		const rank = await service.getCurrentRank(PROFILE_ID, "ranked-solo");

		expect(rank.slug).toBe("v7-champion-i");
		expect(rank.display).toBe("Champion I");
		expect(rank.points).toBe(1204);
	});

	describe("validateConfiguration", () => {
		const settings = {
			platform: "pc",
			profileId: PROFILE_ID,
			profileName: "KingGeorge",
			refreshInterval: 300,
			accentColor: "rank",
			animationMode: "full",
		} as const;

		it("validates both scopes and returns the profile", async () => {
			const { service, mock } = makeService([
				jsonResponse({ body: profileFixture }),
				jsonResponse({ body: matchesFixture }),
			]);

			const result = await service.validateConfiguration({ ...settings });

			expect(result.status).toBe("ok");
			expect(result.profile?.username).toBe("KingGeorge");
			expect(mock.callCount).toBe(2);
			expect(mock.requests[1]!.url).toContain("/matches");
			expect(queryOf(mock.requests[1]!.url).get("limit")).toBe("1");
		});

		it("queries Stats.CC anonymously, without an API key", async () => {
			const { service, mock } = makeService([
				jsonResponse({ body: profileFixture }),
				jsonResponse({ body: matchesFixture }),
			]);
			const result = await service.validateConfiguration({ ...settings });
			expect(result.status).toBe("ok");
			expect(mock.callCount).toBe(2);
			expect(mock.requests[0]!.headers["x-api-key"]).toBeUndefined();
		});

		it("reports a missing profile selection", async () => {
			const { service } = makeService([jsonResponse({ body: profileFixture })]);
			const result = await service.validateConfiguration({ ...settings, profileId: undefined });
			expect(result.status).toBe("invalid-settings");
		});

		it.each([
			[401, { kind: "unauthorized", message: "Unauthorized" }, "invalid-key"],
			[403, { kind: "missing_scope", message: "API key lacks the scope this route needs" }, "missing-scope"],
			[404, { kind: "unknown_profile", message: "Profile not found" }, "profile-not-found"],
			[500, { kind: "internal", message: "Internal server error" }, "network-error"],
		] as const)("maps HTTP %s to %s", async (status, body, expected) => {
			const { service } = makeService([jsonResponse({ status, body }), jsonResponse({ status, body })]);
			const result = await service.validateConfiguration({ ...settings });
			expect(result.status).toBe(expected);
			expect(result.message.length).toBeGreaterThan(0);
			expect(result.message).not.toContain('key"');
		});

		it("reports a rate limit with its retry delay", async () => {
			const { service } = makeService([
				jsonResponse({
					status: 429,
					headers: { "Retry-After": "30" },
					body: { kind: "rate_limited", message: "Too many requests" },
				}),
			]);

			const result = await service.validateConfiguration({ ...settings });

			expect(result.status).toBe("rate-limited");
			expect(result.rateLimitRetryAfterSeconds).toBe(30);
		});
	});

	it("returns the most recent match and caches it", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: [makeMatch({ id: "latest" })] }),
		]);

		const first = await service.getLastMatch(PROFILE_ID, "all");
		const second = await service.getLastMatch(PROFILE_ID, "all");

		expect(first?.id).toBe("latest");
		expect(second?.id).toBe("latest");
		expect(mock.callCount).toBe(2);
		expect(queryOf(mock.requests[1]!.url).get("limit")).toBe("1");
		expect(queryOf(mock.requests[1]!.url).get("playlist")).toBeNull();
	});

	it("filters the last match by playlist", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: [makeMatch({ id: "ranked-latest" })] }),
		]);

		const match = await service.getLastMatch(PROFILE_ID, "ranked");

		expect(match?.id).toBe("ranked-latest");
		expect(queryOf(mock.requests[1]!.url).get("playlist")).toBe("ranked");
	});

	it("never shows a match from another board for a ranked filter", async () => {
		const { service } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: [makeMatch({ id: "flex-only", playlist: "ranked" })] }),
		]);

		expect(await service.getLastMatch(PROFILE_ID, "ranked-solo")).toBeNull();
	});

	it("invalidates a profile's cached windows", async () => {
		const { service, mock } = makeService([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		const request = {
			profileId: PROFILE_ID,
			metric: "kd",
			period: "24h",
			playlist: "ranked",
			timezone: "UTC",
		} as const;
		await service.evaluate(request);
		service.invalidateProfile(PROFILE_ID);
		await service.evaluate(request);

		expect(mock.callCount).toBe(3);
	});

	it("exposes a bounded cache TTL", () => {
		const { service } = makeService([jsonResponse({ body: configFixture })]);
		service.setCacheTtlMs(10);
		expect(service.getCacheTtlMs()).toBe(15_000);
		service.setCacheTtlMs(120_000);
		expect(service.getCacheTtlMs()).toBe(120_000);
	});

	it("keeps one in-flight summary request per window", async () => {
		const loader = vi.fn(async () => new Response(JSON.stringify(summaryFixture), { status: 200 }));
		const { service } = makeService([
			jsonResponse({ body: configFixture }),
			loader as unknown as () => Promise<Response>,
		]);

		await Promise.all([
			service.evaluate({ profileId: PROFILE_ID, metric: "kd", period: "24h", playlist: "ranked", timezone: "UTC" }),
			service.evaluate({
				profileId: PROFILE_ID,
				metric: "matches",
				period: "24h",
				playlist: "ranked",
				timezone: "UTC",
			}),
		]);

		expect(loader).toHaveBeenCalledTimes(1);
	});
});
