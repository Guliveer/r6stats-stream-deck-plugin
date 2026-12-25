import { afterEach, describe, expect, it } from "vitest";

import { clearSharedCacheTtl, createSharedService, setSharedCacheTtl } from "../src/shared";

describe("shared cache refresh policy", () => {
	const service = createSharedService();

	afterEach(() => {
		clearSharedCacheTtl("test-statistics");
		clearSharedCacheTtl("test-last-match");
	});

	it("uses the shortest refresh interval registered by any action", () => {
		setSharedCacheTtl("test-statistics", 120_000);
		setSharedCacheTtl("test-last-match", 30_000);
		expect(service.getCacheTtlMs()).toBe(30_000);

		setSharedCacheTtl("test-statistics", 15_000);
		expect(service.getCacheTtlMs()).toBe(15_000);

		clearSharedCacheTtl("test-statistics");
		expect(service.getCacheTtlMs()).toBe(30_000);
	});

	it("returns to the default cache TTL when no action has active keys", () => {
		setSharedCacheTtl("test-statistics", 45_000);
		clearSharedCacheTtl("test-statistics");
		expect(service.getCacheTtlMs()).toBe(300_000);
	});
});
