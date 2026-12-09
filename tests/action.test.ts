import { beforeEach, describe, expect, it, vi } from "vitest";

import { StatsApiClient } from "../src/api/client";
import { R6StatisticAction } from "../src/actions/r6-statistic";
import { StatisticsService } from "../src/statistics/service";
import { configFixture, profileFixture, summaryFixture } from "./fixtures/stats-cc";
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

	it("paints the current and peak rank with the name and RP in the title", async () => {
		// The rank path asks for the profile and the config together, profile first.
		const { action } = makeAction([
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
			jsonResponse({ body: profileFixture }),
			jsonResponse({ body: configFixture }),
		]);

		const key = createKey("key-rank");
		await action.onWillAppear(appearEvent(key, { metric: "rank" }));
		expect(key.titles.at(-1)).toBe("Gold II · 3,612 RP");
		expect(key.images.at(-1)).toContain("Gold II");

		await action.onDidReceiveSettings(settingEvent(key, { metric: "peak-rank" }));
		expect(key.titles.at(-1)).toBe("Champion I · 4,508 RP");
		expect(key.images.at(-1)).toContain("Champion I");

		action.onWillDisappear({ action: key } as never);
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
			// Any Ranked names the playlist on screen: the badge alone cannot.
			expect(key.titles.at(-1)).toBe("FLEX · Gold II · 3,612 RP");

			// Flex then Solo/Duo, every five seconds, without another request.
			await vi.advanceTimersByTimeAsync(5000);
			expect(key.images.at(-1)).toContain("Champion I");
			expect(key.titles.at(-1)).toBe("SOLO/DUO · Champion I · 1,204 RP");

			await vi.advanceTimersByTimeAsync(5000);
			expect(key.images.at(-1)).toContain("Gold II");
			expect(key.titles.at(-1)).toBe("FLEX · Gold II · 3,612 RP");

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
			expect(key.images.at(-1)).toContain("SOLO/DUO");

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
			expect(key.images.at(-1)).toContain("SOLO/DUO");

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
