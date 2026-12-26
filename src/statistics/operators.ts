import type { ConfigEntity, ProfileOperatorStatsEntity } from "../api/types";

/** Side an operator plays on. */
export type OperatorSide = "attacker" | "defender";

/** One operator's combined record across the boards a filter reads. */
export interface OperatorRecord {
	operator: string;
	roundsPlayed: number;
	wins: number;
	losses: number;
	kills: number;
	deaths: number;
	headshots: number;
	assists: number;
}

/** Most played operator on one side, with the numbers the key shows next to it. */
export interface TopOperator extends OperatorRecord {
	display: string;
}

function counter(value: unknown): number {
	const numeric = Number(value);
	return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
}

function recordOf(entry: ProfileOperatorStatsEntity): OperatorRecord {
	return {
		operator: entry.operator,
		roundsPlayed: counter(entry.rounds_played),
		wins: counter(entry.wins),
		losses: counter(entry.losses),
		kills: counter(entry.kills),
		deaths: counter(entry.deaths),
		headshots: counter(entry.headshots),
		assists: counter(entry.assists),
	};
}

/**
 * Adds the records of several boards together. An Any Ranked key reads every
 * ranked board, so the same operator's rounds from each board are summed here.
 */
export function mergeOperatorRecords(entries: readonly ProfileOperatorStatsEntity[]): OperatorRecord[] {
	const byOperator = new Map<string, OperatorRecord>();
	for (const entry of entries) {
		if (!entry || typeof entry.operator !== "string" || entry.operator.length === 0) continue;
		const record = recordOf(entry);
		const total = byOperator.get(record.operator);
		if (!total) {
			byOperator.set(record.operator, record);
			continue;
		}
		total.roundsPlayed += record.roundsPlayed;
		total.wins += record.wins;
		total.losses += record.losses;
		total.kills += record.kills;
		total.deaths += record.deaths;
		total.headshots += record.headshots;
		total.assists += record.assists;
	}
	return [...byOperator.values()];
}

/** True when the config puts this operator on the requested side. */
function isOnSide(config: ConfigEntity, slug: string, side: OperatorSide): boolean {
	const entry = config.operators?.[slug];
	if (!entry) return false;
	return entry.side === side;
}

/**
 * Most used operator on a side, by rounds played. Ties prefer the operator with
 * more round wins, then kills, then the slug, so the pick is always stable.
 * Returns `null` when the player has no rounds on that side.
 */
export function topOperator(
	records: readonly OperatorRecord[],
	config: ConfigEntity,
	side: OperatorSide,
): TopOperator | null {
	let best: OperatorRecord | undefined;
	for (const record of records) {
		if (!isOnSide(config, record.operator, side)) continue;
		if (record.roundsPlayed <= 0) continue;
		if (!best || compareRecords(record, best) > 0) best = record;
	}
	if (!best) return null;
	const display = config.operators?.[best.operator]?.display ?? best.operator;
	return { ...best, display };
}

function compareRecords(a: OperatorRecord, b: OperatorRecord): number {
	if (a.roundsPlayed !== b.roundsPlayed) return a.roundsPlayed - b.roundsPlayed;
	if (a.wins !== b.wins) return a.wins - b.wins;
	if (a.kills !== b.kills) return a.kills - b.kills;
	return b.operator.localeCompare(a.operator);
}

/** K/D of an operator record; with no deaths the kill count is used, like the K/D metric. */
export function operatorKd(record: Pick<OperatorRecord, "kills" | "deaths">): number {
	return record.deaths === 0 ? record.kills : record.kills / record.deaths;
}
