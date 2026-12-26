/**
 * Settings shapes shared by the plugin and the property inspector. Values are
 * JSON primitives so they satisfy the Stream Deck SDK's `JsonObject` constraint.
 */

export const METRIC_IDS = [
	"kd",
	"rp-change",
	"wl",
	"streak",
	"win-rate",
	"kills",
	"deaths",
	"kpm",
	"matches",
	"headshot-percentage",
	"rank",
	"peak-rank",
	"current-rp",
	"peak-rp",
	"attack-operator",
	"defense-operator",
] as const;

export type MetricId = (typeof METRIC_IDS)[number];

export const METRIC_LABELS: Record<MetricId, string> = {
	kd: "K/D",
	"rp-change": "RP",
	wl: "W/L",
	streak: "STREAK",
	"win-rate": "WIN %",
	kills: "KILLS",
	deaths: "DEATHS",
	kpm: "KPM",
	matches: "MATCHES",
	"headshot-percentage": "HS %",
	rank: "RANK",
	"peak-rank": "PEAK",
	"current-rp": "CURRENT RP",
	"peak-rp": "PEAK RP",
	"attack-operator": "ATTACK OP",
	"defense-operator": "DEFENCE OP",
};

export const METRIC_DESCRIPTIONS: Record<MetricId, string> = {
	kd: "Kills divided by deaths in the period. With no deaths, Stats.CC's convention applies: the kill count is shown.",
	"rp-change": "Rank points gained or lost in the period, as reported by the Stats.CC summary's rank_points_delta.",
	wl: "Matches won and lost in the period.",
	streak:
		"The run of wins (positive) or losses and abandons (negative) the period ends on, from the Stats.CC summary's streak: 3 is shown as W3, -2 as L2.",
	"win-rate": "Matches won divided by matches played (wins, losses, abandons and draws), as a percentage.",
	kills: "Kills of opponents in the period.",
	deaths: "Deaths by any cause in the period.",
	kpm: "Kills divided by matches played in the period: the average kills per match.",
	matches: "Matches won, lost, abandoned or drawn in the period.",
	"headshot-percentage":
		"Headshot kills divided by kills across the matches in the period. Unavailable when the match history needed for the period exceeds the plugin's paging limit.",
	rank: "Current-season rank: the key always paints the rank icon at the top, and the rank name and/or its RP at the bottom; the Display menu picks the text.",
	"peak-rank":
		"Peak rank reached in the current season: the key always paints the rank icon at the top, and that rank's name and/or its peak RP at the bottom; the Display menu picks the text.",
	"current-rp":
		"Rank points of the current-season rank on the selected board: the same record as Current rank, shown as the number instead of the badge.",
	"peak-rp":
		"Highest rank points reached this season on the selected board: the same record as Peak rank, shown as the number instead of the badge.",
	"attack-operator":
		"Most played attacker this season on the selected playlist, by rounds played. The key shows the operator icon with their K/D, winrate and rounds played cycling, and the playlist label.",
	"defense-operator":
		"Most played defender this season on the selected playlist, by rounds played. The key shows the operator icon with their K/D, winrate and rounds played cycling, and the playlist label.",
};

export const PERIOD_IDS = ["6h", "12h", "24h", "today", "7d", "30d", "season"] as const;

export type PeriodId = (typeof PERIOD_IDS)[number];

/** Short label rendered on the key. */
export const PERIOD_LABELS: Record<PeriodId, string> = {
	"6h": "6H",
	"12h": "12H",
	"24h": "24H",
	today: "TODAY",
	"7d": "7D",
	"30d": "30D",
	season: "SEASON",
};

/** Full label used in the property inspector. */
export const PERIOD_NAMES: Record<PeriodId, string> = {
	"6h": "Last 6 hours",
	"12h": "Last 12 hours",
	"24h": "Last 24 hours",
	today: "Today",
	"7d": "Last 7 days",
	"30d": "Last 30 days",
	season: "Current season",
};

export const PLAYLIST_FILTERS = [
	"all",
	"ranked",
	"ranked-solo",
	"legend-division",
	"any-ranked",
	"quick-match",
	"unranked",
] as const;

export type PlaylistFilter = (typeof PLAYLIST_FILTERS)[number];

export const PLAYLIST_NAMES: Record<PlaylistFilter, string> = {
	all: "All playlists",
	ranked: "Flex",
	"ranked-solo": "Solo/Duo",
	"legend-division": "Legend",
	"any-ranked": "Any Ranked",
	"quick-match": "Quick match",
	unranked: "Unranked",
};

/** Short caption rendered under the value on a key. */
export const PLAYLIST_CAPTIONS: Record<PlaylistFilter, string> = {
	all: "",
	ranked: "RANKED",
	"ranked-solo": "SOLO/DUO",
	"legend-division": "LEGEND",
	"any-ranked": "ANY RANKED",
	"quick-match": "QUICK MATCH",
	unranked: "UNRANKED",
};

/**
 * Seconds between the boards an Any Ranked key flips through. The info bar and
 * the statistic keys share these bounds; the minimum is 3 s so a flip can be read.
 */
export const MIN_ROTATE_SECONDS = 3;
export const MAX_ROTATE_SECONDS = 60;
export const DEFAULT_ROTATE_SECONDS = 5;

export const DISPLAY_STYLES = ["value", "label-value", "gauge"] as const;

export type DisplayStyle = (typeof DISPLAY_STYLES)[number];

export const DISPLAY_STYLE_NAMES: Record<DisplayStyle, string> = {
	value: "Value only",
	"label-value": "Label + value",
	gauge: "Gauge ring",
};

/** What a rank key paints: the bundled badge, the rank name, its RP, or both. */
export const RANK_DISPLAYS = ["badge", "both", "rank", "rp"] as const;

export type RankDisplay = (typeof RANK_DISPLAYS)[number];

export const RANK_DISPLAY_NAMES: Record<RankDisplay, string> = {
	badge: "Icon only",
	both: "Icon + rank + RP",
	rank: "Icon + rank name",
	rp: "Icon + RP points",
};

/** Where the gauge's minimum and maximum come from. */
export const GAUGE_RANGES = ["week", "month", "season", "all-time", "manual"] as const;

export type GaugeRange = (typeof GAUGE_RANGES)[number];

/** Presets that are resolved from match history; `manual` is entered by the user. */
export type GaugePreset = Exclude<GaugeRange, "manual">;

export const GAUGE_RANGE_NAMES: Record<GaugeRange, string> = {
	week: "Last 7 days",
	month: "Last 30 days",
	season: "Current season",
	"all-time": "All time",
	manual: "Custom minimum / maximum",
};

/**
 * Statistics a gauge can show: any statistic that resolves to a single number.
 * A W/L record and the rank badges are not one number, so they stay out.
 */
export const GAUGE_METRICS = [
	"kd",
	"rp-change",
	"win-rate",
	"kills",
	"deaths",
	"kpm",
	"matches",
	"headshot-percentage",
] as const;

export function isGaugeMetric(metric: MetricId): boolean {
	return (GAUGE_METRICS as readonly string[]).includes(metric);
}

/**
 * Every style a statistic can actually be painted in, in cycle order. Without a
 * numeric value the gauge would degrade to the label layout, which makes the
 * style cycle look like it skipped a step, so it is left out instead.
 */
export function displayStylesForMetric(metric: MetricId): readonly DisplayStyle[] {
	return isGaugeMetric(metric) ? DISPLAY_STYLES : DISPLAY_STYLES.filter((style) => style !== "gauge");
}

/**
 * Range preset whose ends a gauge key should request. Custom ends need no
 * history; a half-filled custom range falls back to the week preset so the ring
 * still gets ends.
 */
export function gaugePresetFor(settings: {
	gaugeRange: GaugeRange;
	gaugeMin: number | null;
	gaugeMax: number | null;
}): GaugePreset | undefined {
	if (settings.gaugeRange !== "manual") return settings.gaugeRange;
	return settings.gaugeMin !== null && settings.gaugeMax !== null ? undefined : "week";
}

/** Settings stored per statistic key. */
export type KeySettings = {
	metric?: MetricId;
	period?: PeriodId;
	playlist?: PlaylistFilter;
	/** Seconds between the boards an Any Ranked key flips through. */
	rotateSeconds?: number;
	/** Seconds; 0 or absent means "use the plugin-wide interval". */
	refreshInterval?: number;
	displayStyle?: DisplayStyle;
	/** Rank keys only: the rank name, its RP, or both inside the key. */
	rankDisplay?: RankDisplay;
	/** Optional key background colour; empty keeps the default dark gradient. */
	backgroundColor?: string;
	/** Pressing the key advances the selected settings instead of only refreshing. */
	pressCycle?: boolean;
	cycleFields?: string[];
	/** Order the key steps through when the statistic cycles; missing ones follow. */
	metricOrder?: MetricId[];
	/** Range preset for the gauge ring's ends, or custom values. */
	gaugeRange?: GaugeRange;
	/** Custom gauge bounds, used when `gaugeRange` is `manual`; strings come from the inspector. */
	gaugeMin?: number | string | null;
	gaugeMax?: number | string | null;
	overridePlayer?: boolean;
	platform?: string;
	profileId?: string;
	profileName?: string;
};

/** Per-action player override; an empty id means "use the plugin default". */
export interface PlayerOverride {
	overridePlayer: boolean;
	platform: string;
	profileId: string;
	profileName: string;
}

export interface PlayerOverrideSettings {
	overridePlayer?: boolean;
	platform?: string;
	profileId?: string;
	profileName?: string;
}

/** The profile and platform an action actually uses. */
export interface EffectiveTarget {
	profileId: string | undefined;
	profileName: string | undefined;
	platform: string;
}

/** Plugin-wide settings, stored with `setGlobalSettings`. */
export type GlobalSettings = {
	platform?: string;
	profileId?: string;
	profileName?: string;
	/** Seconds between refreshes. */
	refreshInterval?: number;
	/** Default accent: `rank` follows the rank tier colour, anything else is a hex colour. */
	accentColor?: string;
	/** Motion on the keys: full, subtle, or none. */
	animationMode?: AnimationMode;
};

/** Motion levels the keys actually implement; never required to read a value. */
export const ANIMATION_MODES = ["full", "subtle", "off"] as const;

export type AnimationMode = (typeof ANIMATION_MODES)[number];

export const DEFAULT_ANIMATION_MODE: AnimationMode = "full";

export function isAnimationMode(value: unknown): value is AnimationMode {
	return typeof value === "string" && (ANIMATION_MODES as readonly string[]).includes(value);
}

export interface NormalizedKeySettings extends PlayerOverride {
	metric: MetricId;
	period: PeriodId;
	playlist: PlaylistFilter;
	/** Seconds between the boards on Any Ranked; ignored by the other playlists. */
	rotateSeconds: number;
	refreshInterval: number;
	displayStyle: DisplayStyle;
	/** Rank keys only: the rank name, its RP, or both inside the key. */
	rankDisplay: RankDisplay;
	/** `""` means the default dark gradient. */
	backgroundColor: string;
	pressCycle: boolean;
	/** Which settings advance on press; empty means "refresh only". */
	cycleFields: ("metric" | "period" | "playlist" | "displayStyle")[];
	/** Full, ordered list of statistics the "next statistic" step walks through. */
	metricOrder: MetricId[];
	gaugeRange: GaugeRange;
	/** `null` means "not set": the gauge falls back to the period's own bounds. */
	gaugeMin: number | null;
	gaugeMax: number | null;
}

export interface NormalizedGlobalSettings {
	platform: string;
	profileId: string | undefined;
	profileName: string | undefined;
	refreshInterval: number;
	/** `"rank"` or a hex colour. */
	accentColor: string;
	animationMode: AnimationMode;
}

export const DEFAULT_KEY_SETTINGS: NormalizedKeySettings = {
	metric: "kd",
	period: "24h",
	playlist: "ranked",
	rotateSeconds: DEFAULT_ROTATE_SECONDS,
	refreshInterval: 0,
	displayStyle: "label-value",
	rankDisplay: "both",
	backgroundColor: "",
	pressCycle: false,
	cycleFields: [],
	metricOrder: [...METRIC_IDS],
	gaugeRange: "week",
	gaugeMin: null,
	gaugeMax: null,
	overridePlayer: false,
	platform: "",
	profileId: "",
	profileName: "",
};

export const DEFAULT_GLOBAL_SETTINGS: NormalizedGlobalSettings = {
	platform: "pc",
	profileId: undefined,
	profileName: undefined,
	refreshInterval: 300,
	accentColor: "rank",
	animationMode: DEFAULT_ANIMATION_MODE,
};

/** Refresh interval bounds, in seconds. */
export const MIN_REFRESH_SECONDS = 60;
export const MAX_REFRESH_SECONDS = 3600;
export const DEFAULT_REFRESH_SECONDS = 300;
