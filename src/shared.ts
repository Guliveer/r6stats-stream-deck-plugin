import { StatsApiClient } from "./api/client";
import { MemoryCache } from "./cache/memory-cache";
import { StatisticsService } from "./statistics/service";

/**
 * One transport and one cache for the whole plugin, shared by every action, so the
 * rate-limit state and in-flight requests are common to every action instance.
 */
export const sharedClient = new StatsApiClient();
export const sharedCache = new MemoryCache();

/** One service owns the cache policy shared by every action instance. */
const sharedService = new StatisticsService(sharedClient, { cache: sharedCache });
const cacheTtls = new Map<string, number>();
const DEFAULT_CACHE_TTL_MS = 300_000;

/** Each action registers its shortest active refresh interval; the shared cache follows the minimum. */
export function setSharedCacheTtl(source: string, ttlMs: number): void {
	cacheTtls.set(source, ttlMs);
	sharedService.setCacheTtlMs(Math.min(...cacheTtls.values()));
}

/** Remove an action's contribution when it has no active keys left. */
export function clearSharedCacheTtl(source: string): void {
	cacheTtls.delete(source);
	sharedService.setCacheTtlMs(cacheTtls.size > 0 ? Math.min(...cacheTtls.values()) : DEFAULT_CACHE_TTL_MS);
}

export function createSharedService(): StatisticsService {
	return sharedService;
}
