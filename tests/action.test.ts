import { beforeEach, describe, expect, it, vi } from "vitest";

import { StatsApiClient } from "../src/api/client";
import { R6RankInfobarAction } from "../src/actions/r6-rank-infobar";
import { R6StatisticAction } from "../src/actions/r6-statistic";
import { StatisticsService } from "../src/statistics/service";
import { configFixture, operatorsFixture, profileFixture, summaryFixture } from "./fixtures/stats-cc";
import { createFetchMock, jsonResponse } from "./helpers/http";

const PROFILE_ID = "f67508fb-fd32-414e-8c8c-e1dff7b2eb92";
const NOW = new Date("2026-03-10T14:37:12.000Z");

const sdk = vi.hoisted(() => ({
	settings: {
		getGlobalSettings: vi.fn(),
		setGlobalSettings: vi.fn(),
		onDidReceiveGlobalSettings: vi.fn(),
	},
	ui: { sendToPropertyInspector: vi.fn(async () => undefined) },
	logger: { setLevel: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn(), trace: vi.fn() },
	actions: { registerAction: vi.fn() },
	connect: vi.fn(),
}));

// Keep the factory free of TypeScript syntax: Vitest hoists it above the
// transform, so type annotations here would reach the parser as plain JS.
vi.mock("../src/render/bundled-icons", () => ({
	bundledIconDataUri: () => "data:image/webp;base64,AAAA",
}));

vi.mock("@elgato/streamdeck", () => {
	class SingletonAction {}
	const action =
		() =>
		(...classes: unknown[]) =>
			classes[0];
	return { default: sdk, action, SingletonAction };
});

interface FakeKey {
	id: string;
	images: string[];
	titles: string[];
	setImage: ReturnType<typeof vi.fn>;
	setTitle: ReturnType<typeof vi.fn>;
	showOk: ReturnType<typeof vi.fn>;
	showAlert: ReturnType<typeof vi.fn>;
	isKey: () => boolean;
	isDial: () => boolean;
	isNeoInfobar: () => boolean;
}

function createKey(id: string): FakeKey {
	const images: string[] = [];
	const titles: string[] = [];
	const setImage = vi.fn(async (image: string) => {
		images.push(decodeURIComponent(image.split(",").slice(1).join(",")));
	});
	const setTitle = vi.fn(async (title: string) => {
		titles.push(title);
	});
	return {
		id,
		images,
		titles,
		setImage,
		setTitle,
		showOk: vi.fn(async () => undefined),
		showAlert: vi.fn(async () => undefined),
		isKey: () => true,
		isDial: () => false,
		isNeoInfobar: () => false,
	};
}

interface FakeInfobar {
	id: string;
	layouts: string[];
	feedbacks: Array<Record<string, Record<string, unknown>>>;
	setFeedbackLayout: ReturnType<typeof vi.fn>;
	setFeedback: ReturnType<typeof vi.fn>;
	isNeoInfobar: () => boolean;
}

function createInfobar(id: string): FakeInfobar {
	const layouts: string[] = [];
	const feedbacks: Array<Record<string, Record<string, unknown>>> = [];
	return {
		id,
		layouts,
		feedbacks,
		setFeedbackLayout: vi.fn(async (layout: string) => {
			layouts.push(layout);
		}),
		setFeedback: vi.fn(async (feedback: Record<string, Record<string, unknown>>) => {
			feedbacks.push(feedback);
		}),
		isNeoInfobar: () => true,
	};
}

function appearEvent(key: FakeKey, settings: Record<string, unknown>) {
	return { action: key, payload: { settings } } as never;
}

function settingEvent(key: FakeKey, settings: Record<string, unknown>) {
	return { action: key, payload: { settings } } as never;
}

function makeAction(
	responses: Parameters<typeof createFetchMock>[0],
	globals: Record<string, unknown> = { profileId: PROFILE_ID },
) {
	const mock = createFetchMock(responses);
	const client = new StatsApiClient({ fetchImpl: mock.fetchImpl, sleep: async () => undefined });
	const service = new StatisticsService(client, { now: () => NOW, maxMatchPages: 2 });
	sdk.settings.getGlobalSettings.mockResolvedValue(globals);
	const action = new R6StatisticAction({ client, service });
	return { action, mock };
}

describe("R6StatisticAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		sdk.settings.getGlobalSettings.mockResolvedValue({});
	});

	it("renders a metric and shares the summary between keys", async () => {
		const { action, mock } = makeAction([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
		]);
		const kdKey = createKey("key-kd");
		const winRateKey = createKey("key-win-rate");

		await action.onWillAppear(appearEvent(kdKey, { metric: "kd", period: "24h", playlist: "ranked" }));
		await action.onWillAppear(appearEvent(winRateKey, { metric: "win-rate", period: "24h", playlist: "ranked" }));

		// One config request and one summary request for both keys.
		expect(mock.callCount).toBe(2);
		expect(kdKey.images.at(-1)).toContain("K/D");
		expect(kdKey.images.at(-1)).toContain("1.42");
		expect(winRateKey.images.at(-1)).toContain("WIN %");
		expect(winRateKey.images.at(-1)).toContain("60.0%");

		action.onWillDisappear({ action: kdKey } as never);
		action.onWillDisappear({ action: winRateKey } as never);
	});

	it("keeps per-key settings isolated", async () => {
		const { action, mock } = makeAction([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
			jsonResponse({ body: summaryFixture }),
		]);
		const first = createKey("key-1");
		const second = createKey("key-2");

		await action.onWillAppear(appearEvent(first, { metric: "kd", period: "24h", playlist: "ranked" }));
		await action.onWillAppear(appearEvent(second, { metric: "kills", period: "24h", playlist: "ranked" }));

		const secondImagesBefore = second.setImage.mock.calls.length;

		await action.onDidReceiveSettings(settingEvent(first, { metric: "kd", period: "7d", playlist: "ranked" }));

		// The 7d window is a new summary request; the second key was not repainted.
		expect(mock.callCount).toBe(3);
		expect(first.images.at(-1)).toContain("7D");
		expect(second.setImage.mock.calls.length).toBe(secondImagesBefore);

		action.onWillDisappear({ action: first } as never);
		action.onWillDisappear({ action: second } as never);
	});

	it("shows setup states without calling the API", async () => {
		const { action, mock } = makeAction([jsonResponse({ body: configFixture })], {});

		const key = createKey("key-setup");
		await action.onWillAppear(appearEvent(key, { metric: "kd" }));

		expect(mock.callCount).toBe(0);
		expect(key.images.at(-1)).toContain("SET UP");
		action.onWillDisappear({ action: key } as never);
	});

	it("renders a rate limit with its wait time", async () => {
		const { action } = makeAction([
			jsonResponse({ body: configFixture }),
			jsonResponse({
				status: 429,
				headers: { "Retry-After": "30" },
				body: { kind: "rate_limited", message: "Too many requests" },
			}),
		]);

		const key = createKey("key-rate-limit");
		await action.onWillAppear(appearEvent(key, { metric: "kd", period: "24h", playlist: "ranked" }));

		expect(key.images.at(-1)).toContain("WAIT 30S");
		action.onWillDisappear({ action: key } as never);
	});

	it("does not repaint an unchanged value on manual refresh", async () => {
		const { action } = makeAction([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: summaryFixture }),
			jsonResponse({ body: summaryFixture }),
		]);

		const key = createKey("key-refresh");
		await action.onWillAppear(appearEvent(key, { metric: "kd", period: "24h", playlist: "ranked" }));
		const callsAfterAppear = key.setImage.mock.calls.length;

		await action.onKeyDown({ action: key, payload: { settings: {} } } as never);

		expect(key.setImage.mock.calls.length).toBe(callsAfterAppear);
		// A press gives no success feedback: the green checkmark is gone.
		expect(key.showOk).not.toHaveBeenCalled();

		action.onWillDisappear({ action: key } as never);
	});

	it("paints the current and peak rank into the key instead of the Title", async () => {
		// The rank path asks for the profile and the config together, profile first.
		const { action } = makeAction([
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
		]);

		const key = createKey("key-rank");
		await action.onWillAppear(appearEvent(key, { metric: "rank" }));
		// The Title is cleared: the rank icon and text are fitted inside the key image.
		expect(key.titles).toEqual([""]);
		expect(key.images.at(-1)).toContain("data:image/webp;base64,AAAA");
		expect(key.images.at(-1)).toContain("Gold II");
		expect(key.images.at(-1)).toContain("3,612 RP");

		await action.onDidReceiveSettings(settingEvent(key, { metric: "peak-rank" }));
		expect(key.images.at(-1)).toContain("data:image/webp;base64,AAAA");
		expect(key.images.at(-1)).toContain("Champion I");
		expect(key.images.at(-1)).toContain("4,508 RP");

		// The Display menu keeps the rank icon and chooses the text under it.
		await action.onDidReceiveSettings(settingEvent(key, { metric: "rank", rankDisplay: "rank" }));
		expect(key.images.at(-1)).toContain("data:image/webp;base64,AAAA");
		expect(key.images.at(-1)).toContain("Gold II");
		expect(key.images.at(-1)).not.toContain("3,612");

		await action.onDidReceiveSettings(settingEvent(key, { metric: "rank", rankDisplay: "rp" }));
		expect(key.images.at(-1)).toContain("data:image/webp;base64,AAAA");
		expect(key.images.at(-1)).toContain("3,612");
		expect(key.images.at(-1)).not.toContain("Gold II");

		// The icon-only option still draws the artwork, without text.
		await action.onDidReceiveSettings(settingEvent(key, { metric: "rank", rankDisplay: "badge" }));
		expect(key.images.at(-1)).toContain("data:image/webp;base64,AAAA");
		expect(key.images.at(-1)).not.toContain("Gold II");
		expect(key.images.at(-1)).not.toContain("3,612");
		expect(key.titles).toEqual([""]);

		action.onWillDisappear({ action: key } as never);
	});

	it("paints the most played attacker and defender with the operator icon, statistic and playlist label", async () => {
		const { action, mock } = makeAction([
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: operatorsFixture }),
		]);

		const key = createKey("key-operator");
		await action.onWillAppear(appearEvent(key, { metric: "attack-operator", playlist: "ranked" }));
		// The operator name is replaced by the operator icon, one statistic and the playlist label.
		expect(key.images.at(-1)).toContain("<g transform=");
		expect(key.images.at(-1)).toContain("K/D 0.83");
		expect(key.images.at(-1)).toContain("FLEX");
		expect(key.images.at(-1)).not.toContain("Winrate");
		expect(key.images.at(-1)).not.toContain("Thermite");
		expect(key.titles).toEqual([]);

		// Both keys share the cached operator response; only the side changes.
		await action.onDidReceiveSettings(settingEvent(key, { metric: "defense-operator", playlist: "ranked" }));
		expect(key.images.at(-1)).toContain("<g transform=");
		expect(key.images.at(-1)).toContain("K/D 1.04");
		expect(key.images.at(-1)).toContain("FLEX");
		expect(key.images.at(-1)).not.toContain("Bandit");
		expect(mock.callCount).toBe(2);

		action.onWillDisappear({ action: key } as never);
	});

	it("cycles an operator key through K/D, winrate and rounds played", async () => {
		vi.useFakeTimers();
		try {
			const { action } = makeAction([jsonResponse({ body: configFixture }), jsonResponse({ body: operatorsFixture })]);

			const key = createKey("key-operator-cycle");
			await action.onWillAppear(appearEvent(key, { metric: "attack-operator", playlist: "ranked", rotateSeconds: 3 }));
			expect(key.images.at(-1)).toContain("K/D 0.83");
			expect(key.images.at(-1)).toContain("FLEX");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("Winrate 53.3%");
			expect(key.images.at(-1)).toContain("FLEX");
			expect(key.images.at(-1)).not.toContain("K/D");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("Rounds 45");
			expect(key.images.at(-1)).toContain("FLEX");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("K/D 0.83");

			action.onWillDisappear({ action: key } as never);
		} finally {
			vi.useRealTimers();
		}
	});

	it("paints the season RP as a number with the board caption", async () => {
		const { action } = makeAction([
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
		]);

		const key = createKey("key-rp");
		await action.onWillAppear(appearEvent(key, { metric: "current-rp", playlist: "ranked" }));
		expect(key.images.at(-1)).toContain("3,612");
		expect(key.images.at(-1)).toContain("RANKED");
		// Only the rank badges own the Title; a number leaves it untouched.
		expect(key.titles).toEqual([]);

		await action.onDidReceiveSettings(settingEvent(key, { metric: "peak-rp", playlist: "ranked" }));
		expect(key.images.at(-1)).toContain("4,508");

		// No Legend Division record in the fixture: the key says so instead of showing 0.
		await action.onDidReceiveSettings(settingEvent(key, { metric: "peak-rp", playlist: "legend-division" }));
		expect(key.images.at(-1)).toContain("No rank");

		action.onWillDisappear({ action: key } as never);
	});

	it("rotates an Any Ranked rank key through the boards it has a record on", async () => {
		vi.useFakeTimers();
		try {
			const { action } = makeAction([jsonResponse({ body: profileFixture }), jsonResponse({ body: configFixture })]);

			const key = createKey("key-rank-rotate");
			await action.onWillAppear(appearEvent(key, { metric: "rank", playlist: "any-ranked" }));
			expect(key.images.at(-1)).toContain("Gold II");
			// Any Ranked names the board on screen before the RP.
			expect(key.images.at(-1)).toContain("FLEX · 3,612 RP");
			expect(key.titles).toEqual([""]);

			// Flex then Solo/Duo, every five seconds, without another request.
			await vi.advanceTimersByTimeAsync(5000);
			expect(key.images.at(-1)).toContain("Champion I");
			expect(key.images.at(-1)).toContain("S/D · 1,204 RP");

			await vi.advanceTimersByTimeAsync(5000);
			expect(key.images.at(-1)).toContain("Gold II");
			expect(key.images.at(-1)).toContain("FLEX · 3,612 RP");

			action.onWillDisappear({ action: key } as never);
		} finally {
			vi.useRealTimers();
		}
	});

	it("rotates an Any Ranked RP key with the caption of the displayed board", async () => {
		vi.useFakeTimers();
		try {
			const { action } = makeAction([jsonResponse({ body: profileFixture }), jsonResponse({ body: configFixture })]);

			const key = createKey("key-rp-rotate");
			await action.onWillAppear(appearEvent(key, { metric: "current-rp", playlist: "any-ranked" }));
			expect(key.images.at(-1)).toContain("3,612");
			expect(key.images.at(-1)).toContain("FLEX");

			await vi.advanceTimersByTimeAsync(5000);
			expect(key.images.at(-1)).toContain("1,204");
			expect(key.images.at(-1)).toContain("S/D");

			// A number leaves the Title to other metrics, rotating or not.
			expect(key.titles).toEqual([]);

			action.onWillDisappear({ action: key } as never);
		} finally {
			vi.useRealTimers();
		}
	});

	it("rotates any statistic on Any Ranked at the key's own interval", async () => {
		vi.useFakeTimers();
		try {
			const { action, mock } = makeAction([
				jsonResponse({ body: configFixture }),
				jsonResponse({ body: summaryFixture }),
				jsonResponse({ body: { ...summaryFixture, matches: 8, kills: 10, deaths: 10 } }),
				// Legend Division has no matches in the window, so it is skipped.
				jsonResponse({
					body: { ...summaryFixture, matches: 0, wins: 0, losses: 0, kills: 0, deaths: 0, draws: 0, abandons: 0 },
				}),
			]);

			const key = createKey("key-kd-rotate");
			await action.onWillAppear(
				appearEvent(key, { metric: "kd", period: "24h", playlist: "any-ranked", rotateSeconds: 3 }),
			);
			expect(key.images.at(-1)).toContain("1.42");
			expect(key.images.at(-1)).toContain("FLEX");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("1.00");
			expect(key.images.at(-1)).toContain("S/D");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("1.42");

			// One config request and one summary per board, then nothing per flip.
			expect(mock.callCount).toBe(4);

			action.onWillDisappear({ action: key } as never);
		} finally {
			vi.useRealTimers();
		}
	});

	it("does not paint a late result after the key disappeared", async () => {
		const base = createFetchMock([jsonResponse({ body: configFixture }), jsonResponse({ body: summaryFixture })]);
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let summaryCalls = 0;
		const client = new StatsApiClient({
			fetchImpl: async (url, init) => {
				if (String(url).includes("summary")) {
					summaryCalls += 1;
					await gate;
				}
				return base.fetchImpl(url, init);
			},
			sleep: async () => undefined,
		});
		const service = new StatisticsService(client, { now: () => NOW, maxMatchPages: 2 });
		sdk.settings.getGlobalSettings.mockResolvedValue({ profileId: PROFILE_ID });
		const action = new R6StatisticAction({ client, service });
		const key = createKey("key-disposed");

		const appearing = action.onWillAppear(appearEvent(key, { metric: "kd", period: "24h", playlist: "ranked" }));
		await vi.waitFor(() => expect(summaryCalls).toBe(1));
		action.onWillDisappear({ action: key } as never);
		const imagesAtDisappear = key.setImage.mock.calls.length;

		release();
		await appearing;
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(key.setImage.mock.calls.length).toBe(imagesAtDisappear);
	});

	it("cycles the operator on Any Ranked through each playlist's statistics", async () => {
		vi.useFakeTimers();
		try {
			const soloOnly = operatorsFixture.filter((row) => row.operator === "ace");
			const legendOnly = soloOnly.map((row) => ({ ...row, kills: 10, deaths: 20 }));
			const { action, mock } = makeAction([
				jsonResponse({ body: configFixture }),
				jsonResponse({ body: operatorsFixture }),
				jsonResponse({ body: soloOnly }),
				jsonResponse({ body: legendOnly }),
			]);

			const key = createKey("key-operator-rotate");
			await action.onWillAppear(
				appearEvent(key, { metric: "attack-operator", playlist: "any-ranked", rotateSeconds: 3 }),
			);
			expect(key.images.at(-1)).toContain("K/D 0.83");
			expect(key.images.at(-1)).toContain("FLEX");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("Winrate 53.3%");
			expect(key.images.at(-1)).toContain("FLEX");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("Rounds 45");
			expect(key.images.at(-1)).toContain("FLEX");

			// The Solo/Duo playlist repeats the same cycle for its own operator.
			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("K/D 1.33");
			expect(key.images.at(-1)).toContain("S/D");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("Winrate 73.3%");
			expect(key.images.at(-1)).toContain("S/D");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("Rounds 30");
			expect(key.images.at(-1)).toContain("S/D");

			await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("K/D 0.50");
			expect(key.images.at(-1)).toContain("LEGEND");

			// After the Legend board the cycle returns to Flex.
			for (let step = 0; step < 3; step += 1) await vi.advanceTimersByTimeAsync(3000);
			expect(key.images.at(-1)).toContain("K/D 0.83");
			expect(key.images.at(-1)).toContain("FLEX");

			// One config request and one operator request per ranked playlist, then nothing per flip.
			expect(mock.callCount).toBe(4);

			action.onWillDisappear({ action: key } as never);
		} finally {
			vi.useRealTimers();
		}
	});

	it("shows the rank name on top and cycles the ticked statistics on the bottom line", async () => {
		vi.useFakeTimers();
		try {
			const mock = createFetchMock([
				jsonResponse({ body: profileFixture }),
				jsonResponse({ body: configFixture }),
				// 24-hour window shared by K/D and Winrate, then the 7-day window of RP gained/lost.
				jsonResponse({ body: summaryFixture }),
				jsonResponse({ body: { ...summaryFixture, rank_points_delta: -37 } }),
			]);
			const client = new StatsApiClient({ fetchImpl: mock.fetchImpl, sleep: async () => undefined });
			const service = new StatisticsService(client, { now: () => NOW, maxMatchPages: 2 });
			sdk.settings.getGlobalSettings.mockResolvedValue({ profileId: PROFILE_ID });
			const action = new R6RankInfobarAction({ client, service });
			const bar = createInfobar("infobar-stats");

			await action.onWillAppear(
				appearEvent(bar as never, {
					playlist: "ranked",
					stats: ["kd", "win-rate", "rp-change"],
					kdPeriod: "24h",
					winRatePeriod: "24h",
					rpChangePeriod: "7d",
					rotateSeconds: 5,
				}),
			);
			const first = bar.feedbacks.at(-1);
			expect(first?.title?.value).toBe("Gold II");
			expect(first?.subtitle?.value).toBe("K/D 1.42 | 24H");
			expect(first?.icon?.value).toBe("imgs/ranks/v7-gold-ii.webp");

			await vi.advanceTimersByTimeAsync(5000);
			expect(bar.feedbacks.at(-1)?.title?.value).toBe("Gold II");
			expect(bar.feedbacks.at(-1)?.subtitle?.value).toBe("Winrate 60.0% | 24H");

			await vi.advanceTimersByTimeAsync(5000);
			expect(bar.feedbacks.at(-1)?.title?.value).toBe("Gold II");
			expect(bar.feedbacks.at(-1)?.subtitle?.value).toBe("RP Lost: -37 | 7D");

			await vi.advanceTimersByTimeAsync(5000);
			expect(bar.feedbacks.at(-1)?.subtitle?.value).toBe("K/D 1.42 | 24H");

			// Nothing is fetched per flip: the faces come from data already held.
			expect(mock.callCount).toBe(4);

			action.onWillDisappear({ action: bar } as never);
		} finally {
			vi.useRealTimers();
		}
	});

	it("answers property inspector requests with the shared context", async () => {
		const { action } = makeAction([jsonResponse({ body: configFixture })]);

		await action.onSendToPlugin({ action: createKey("key-pi"), payload: { event: "context" } } as never);

		const calls = sdk.ui.sendToPropertyInspector.mock.calls as unknown as Array<[Record<string, unknown>]>;
		const payload = calls.at(-1)?.[0];
		expect(payload).toMatchObject({ event: "context", profileId: PROFILE_ID });
		expect(payload).not.toHaveProperty("hasApiKey");
		expect(payload).not.toHaveProperty("timezone");
	});
});
