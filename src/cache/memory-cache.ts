/**
 * A small in-memory cache with per-entry TTL, explicit invalidation and request
 * deduplication: concurrent callers of `getOrLoad` for the same key share one
 * in-flight promise, so several Stream Deck keys never trigger duplicate requests.
 */
export interface CacheEntryOptions {
	now?: () => number;
	/** Upper bound on live entries; the oldest inserted entry is evicted first. */
	maxEntries?: number;
}

interface Entry<T> {
	value: T;
	createdAt: number;
	expiresAt: number;
	ttlMs: number;
}

export class MemoryCache {
	private readonly entries = new Map<string, Entry<unknown>>();
	private readonly inFlight = new Map<string, Promise<unknown>>();
	private readonly ttlOverrides = new Map<string, number>();
	private readonly now: () => number;
	private readonly maxEntries: number;

	constructor(options: CacheEntryOptions = {}) {
		this.now = options.now ?? Date.now;
		this.maxEntries = options.maxEntries ?? 250;
	}

	get<T>(key: string): T | undefined {
		const entry = this.entries.get(key);
		if (!entry) return undefined;
		if (entry.expiresAt <= this.now()) {
			this.entries.delete(key);
			return undefined;
		}
		return entry.value as T;
	}

	has(key: string): boolean {
		return this.get(key) !== undefined;
	}

	set<T>(key: string, value: T, ttlMs: number): void {
		const effectiveTtlMs = this.resolveTtl(key, ttlMs);
		if (effectiveTtlMs <= 0) return;
		const createdAt = this.now();
		this.entries.delete(key);
		this.entries.set(key, { value, createdAt, expiresAt: createdAt + effectiveTtlMs, ttlMs: effectiveTtlMs });
		while (this.entries.size > this.maxEntries) {
			const oldest = this.entries.keys().next();
			if (oldest.done) break;
			this.entries.delete(oldest.value);
		}
	}

	/**
	 * Returns the cached value, or awaits `loader` once for every concurrent
	 * caller with the same key. A rejected load is never cached.
	 */
	async getOrLoad<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
		const cached = this.get<T>(key);
		if (cached !== undefined) return cached;

		const pending = this.inFlight.get(key);
		if (pending) return pending as Promise<T>;

		// Defer the loader to a microtask so the in-flight identity is installed
		// before it can settle. Invalidation removes that identity; an older load
		// may still resolve for its original caller, but must never repopulate cache
		// or delete a newer request's in-flight entry.
		const promise = Promise.resolve()
			.then(loader)
			.then((value) => {
				if (this.inFlight.get(key) === promise) this.set(key, value, ttlMs);
				return value;
			})
			.finally(() => {
				if (this.inFlight.get(key) === promise) this.inFlight.delete(key);
			});

		this.inFlight.set(key, promise);
		return promise;
	}

	/** Updates the TTL policy for matching keys, including entries and loads that settle later. */
	setTtlForPrefix(prefix: string, ttlMs: number): void {
		this.ttlOverrides.set(prefix, ttlMs);
		for (const [key, entry] of this.entries) {
			if (!key.startsWith(prefix)) continue;
			entry.ttlMs = ttlMs;
			entry.expiresAt = entry.createdAt + ttlMs;
			if (entry.expiresAt <= this.now()) this.entries.delete(key);
		}
	}

	private resolveTtl(key: string, fallback: number): number {
		let selectedPrefix = "";
		let selectedTtl = fallback;
		for (const [prefix, ttlMs] of this.ttlOverrides) {
			if (key.startsWith(prefix) && prefix.length > selectedPrefix.length) {
				selectedPrefix = prefix;
				selectedTtl = ttlMs;
			}
		}
		return selectedTtl;
	}

	/** Removes a single key, including any in-flight entry, so the next read reloads. */
	delete(key: string): void {
		this.entries.delete(key);
		this.inFlight.delete(key);
	}

	/** Removes every key that starts with `prefix`. */
	invalidate(prefix: string): void {
		for (const key of [...this.entries.keys()]) {
			if (key.startsWith(prefix)) this.entries.delete(key);
		}
		for (const key of [...this.inFlight.keys()]) {
			if (key.startsWith(prefix)) this.inFlight.delete(key);
		}
	}

	clear(): void {
		this.entries.clear();
		this.inFlight.clear();
	}

	get size(): number {
		return this.entries.size;
	}
}
