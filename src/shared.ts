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

export function createSharedService(): StatisticsService {
	return sharedService;
}
