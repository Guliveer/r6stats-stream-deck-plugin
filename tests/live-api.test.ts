import { describe, expect, it } from "vitest";

import { StatsApiClient } from "../src/api/client";

const liveEnabled = process.env.STATS_CC_LIVE === "1";
const apiKey = process.env.STATS_CC_API_KEY;

const profiles = [
	{ username: "Heenull.FLM", id: "ac044b61-821c-44c7-abb2-ddf8f218e34b" },
	{ username: "SkittIz", id: "b61d0e9b-c4eb-4f91-9cab-6c99a69e6b9d" },
] as const;

/**
 * Opt-in smoke tests against the live Stats.CC API.
 *
 * Run with STATS_CC_LIVE=1. Anonymous requests are currently accepted by Stats.CC;
 * optionally set STATS_CC_API_KEY to an application key with the `profiles` and
 * `matches` scopes if you have one. The tests are excluded from the normal offline suite.
 */
describe.skipIf(!liveEnabled)("Stats.CC live API compatibility", () => {
	const client = new StatsApiClient({
		apiKey,
		timeoutMs: 15_000,
		maxRetries: 1,
		maxConcurrentRequests: 2,
	});

	it("loads the current game configuration", async () => {
		const config = await client.getConfig();
		expect(config.constants.slugs.current_season).toBeTruthy();
		expect(Object.keys(config.playlists).length).toBeGreaterThan(0);
	});

	for (const expected of profiles) {
		it(`reads profile, summary and match history for ${expected.username}`, async () => {
			const profile = await client.getProfile(expected.id);
			expect(profile.id).toBe(expected.id);
			expect(profile.username.toLocaleLowerCase()).toBe(expected.username.toLocaleLowerCase());

			const end = new Date();
			const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
			const summary = await client.getSummary({
				profileId: expected.id,
				startDate: start.toISOString(),
				endDate: end.toISOString(),
			});
			const matches = await client.getMatches({ profileId: expected.id, limit: 20 });

			expect(summary.matches).toBeGreaterThanOrEqual(0);
			expect(summary.kills).toBeGreaterThanOrEqual(0);
			expect(matches.length).toBeLessThanOrEqual(20);
			for (const match of matches) {
				expect(match.id).toBeTruthy();
				expect(match.ended_at).toBeTruthy();
				expect(match.player_summary.profile_id).toBe(expected.id);
			}
		});
	}
});
