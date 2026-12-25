import { describe, expect, it, vi } from "vitest";

import { MemoryCache } from "../src/cache/memory-cache";

describe("MemoryCache", () => {
	it("caches values until the TTL elapses", () => {
		let now = 1_000;
		const cache = new MemoryCache({ now: () => now });
		cache.set("key", "value", 500);

		expect(cache.get("key")).toBe("value");
		now += 499;
		expect(cache.get("key")).toBe("value");
		now += 2;
		expect(cache.get("key")).toBeUndefined();
	});

	it("deduplicates concurrent loads into a single request", async () => {
		const cache = new MemoryCache();
		const loader = vi.fn(async () => {
			await new Promise((resolve) => setTimeout(resolve, 5));
			return { value: 42 };
		});

		const [first, second, third] = await Promise.all([
			cache.getOrLoad("same", 1_000, loader),
			cache.getOrLoad("same", 1_000, loader),
			cache.getOrLoad("same", 1_000, loader),
		]);

		expect(loader).toHaveBeenCalledTimes(1);
		expect(first).toEqual(second);
		expect(second).toEqual(third);
	});

	it("does not cache a rejected load", async () => {
		const cache = new MemoryCache();
		const loader = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("ok");

		await expect(cache.getOrLoad("key", 1_000, loader)).rejects.toThrow("boom");
		await expect(cache.getOrLoad("key", 1_000, loader)).resolves.toBe("ok");
		expect(loader).toHaveBeenCalledTimes(2);
	});

	it("invalidates by prefix", () => {
		const cache = new MemoryCache();
		cache.set("summary:a", 1, 1_000);
		cache.set("summary:b", 2, 1_000);
		cache.set("config", 3, 1_000);

		cache.invalidate("summary:");

		expect(cache.get("summary:a")).toBeUndefined();
		expect(cache.get("summary:b")).toBeUndefined();
		expect(cache.get("config")).toBe(3);
	});

	it("evicts the oldest entry beyond the configured size", () => {
		const cache = new MemoryCache({ maxEntries: 2 });
		cache.set("a", 1, 1_000);
		cache.set("b", 2, 1_000);
		cache.set("c", 3, 1_000);

		expect(cache.get("a")).toBeUndefined();
		expect(cache.get("b")).toBe(2);
		expect(cache.get("c")).toBe(3);
		expect(cache.size).toBe(2);
	});

	it("applies a shorter TTL to existing entries based on their original age", () => {
		let now = 1_000;
		const cache = new MemoryCache({ now: () => now });
		cache.set("summary:player", "cached", 1_000);

		now += 500;
		cache.setTtlForPrefix("summary:", 100);

		expect(cache.get("summary:player")).toBeUndefined();
	});

	it("applies a changed TTL policy to loads that are already in flight", async () => {
		let now = 1_000;
		const cache = new MemoryCache({ now: () => now });
		let resolve!: (value: string) => void;
		const load = cache.getOrLoad(
			"summary:player",
			5_000,
			() =>
				new Promise<string>((done) => {
					resolve = done;
				}),
		);

		cache.setTtlForPrefix("summary:", 50);
		await Promise.resolve();
		resolve("fresh");
		await load;
		now += 51;

		expect(cache.get("summary:player")).toBeUndefined();
	});

	it("ignores non-positive TTLs", () => {
		const cache = new MemoryCache();
		cache.set("key", "value", 0);
		expect(cache.get("key")).toBeUndefined();
	});

	it("does not cache a result from a load invalidated while it was pending", async () => {
		const cache = new MemoryCache();
		let resolveOld!: (value: string) => void;
		const oldLoad = cache.getOrLoad(
			"profile:player",
			1_000,
			() =>
				new Promise<string>((resolve) => {
					resolveOld = resolve;
				}),
		);

		cache.invalidate("profile:");
		await expect(cache.getOrLoad("profile:player", 1_000, async () => "fresh")).resolves.toBe("fresh");
		resolveOld("stale");
		await expect(oldLoad).resolves.toBe("stale");

		expect(cache.get("profile:player")).toBe("fresh");
	});

	it("does not let an invalidated load remove a newer in-flight request", async () => {
		const cache = new MemoryCache();
		let resolveOld!: (value: string) => void;
		let resolveNew!: (value: string) => void;
		const oldLoad = cache.getOrLoad(
			"summary:player",
			1_000,
			() =>
				new Promise<string>((resolve) => {
					resolveOld = resolve;
				}),
		);

		cache.invalidate("summary:");
		const newLoader = vi.fn(
			() =>
				new Promise<string>((resolve) => {
					resolveNew = resolve;
				}),
		);
		const newLoad = cache.getOrLoad("summary:player", 1_000, newLoader);
		await Promise.resolve();
		resolveOld("old");
		await oldLoad;

		const joinedLoad = cache.getOrLoad("summary:player", 1_000, newLoader);
		expect(newLoader).toHaveBeenCalledTimes(1);
		resolveNew("new");
		await expect(Promise.all([newLoad, joinedLoad])).resolves.toEqual(["new", "new"]);
		expect(cache.get("summary:player")).toBe("new");
	});
});
