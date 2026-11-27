import { StatsApiClient } from "./api/client";
import { MemoryCache } from "./cache/memory-cache";
import { StatisticsService } from "./statistics/service";

/**
 * One transport and one cache for the whole plugin, shared by the key action and the
 * Neo info bar action, so the API key, rate-limit state and in-flight requests are
 * common to every action instance.
 */
export const sharedClient = new StatsApiClient();
export const sharedCache = new MemoryCache();

/** Services keep their own cache TTL, but share the client and the cached responses. */
export function createSharedService(): StatisticsService {
	return new StatisticsService(sharedClient, { cache: sharedCache });
}
