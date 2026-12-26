import { describe, expect, it } from "vitest";

import {
	formatAverage,
	formatCount,
	formatDelta,
	formatMetricValue,
	formatPercent,
	formatRatio,
	formatRecord,
	formatStreak,
} from "../src/render/format";
import { buildKeySvg, escapeXml, fitFontSize, keyNeedsScroll, toImageDataUrl } from "../src/render/key-image";
import { buildKeyView, type KeyViewInput } from "../src/render/view";
import { DEFAULT_KEY_SETTINGS, type NormalizedKeySettings } from "../src/settings/types";

function settings(overrides: Partial<NormalizedKeySettings> = {}): NormalizedKeySettings {
	return { ...DEFAULT_KEY_SETTINGS, ...overrides };
}

function viewInput(overrides: Partial<KeyViewInput> = {}): KeyViewInput {
	return {
		profileSelected: true,
		settings: settings(),
		loading: false,
		error: null,
		metricResult: { ok: true, value: { kind: "ratio", value: 1.4234, deaths: 100 } },
		...overrides,
	};
}

describe("metric formatting", () => {
	it("formats ratios with two decimals", () => {
		expect(formatRatio(1.4234, 100)).toBe("1.42");
		expect(formatRatio(0.5, 10)).toBe("0.50");
	});

	it("formats the no-deaths ratio as a whole kill count", () => {
		expect(formatRatio(17, 0)).toBe("17");
	});

	it("formats percentages and deltas", () => {
		expect(formatPercent(64.26)).toBe("64.3%");
		expect(formatDelta(124)).toBe("+124");
		expect(formatDelta(-37)).toBe("-37");
		expect(formatDelta(0)).toBe("0");
	});

	it("formats counts with thousands separators", () => {
		expect(formatCount(248)).toBe("248");
		expect(formatCount(12345)).toBe("12,345");
	});

	it("formats wins and losses", () => {
		expect(formatRecord(12, 8)).toBe("12W / 8L");
	});

	it("formats kills per match with two decimals", () => {
		expect(formatAverage(7.1)).toBe("7.10");
		expect(formatAverage(2.845)).toBe("2.85");
	});

	it("formats the streak as a signed run", () => {
		expect(formatStreak(3)).toBe("W3");
		expect(formatStreak(-2)).toBe("L2");
		expect(formatStreak(0)).toBe("0");
	});

	it("formats every metric value kind", () => {
		expect(formatMetricValue({ kind: "ratio", value: 1.42, deaths: 100 })).toBe("1.42");
		expect(formatMetricValue({ kind: "percent", value: 64.3 })).toBe("64.3%");
		expect(formatMetricValue({ kind: "delta", value: 124 })).toBe("+124");
		expect(formatMetricValue({ kind: "count", value: 248 })).toBe("248");
		expect(formatMetricValue({ kind: "average", value: 7.1 })).toBe("7.10");
		expect(formatMetricValue({ kind: "streak", value: -3 })).toBe("L3");
		expect(formatMetricValue({ kind: "record", wins: 12, losses: 8 })).toBe("12W / 8L");
	});
});

describe("buildKeyView", () => {
	it("asks for a profile when none is selected", () => {
		const view = buildKeyView(viewInput({ profileSelected: false }));
		expect(view.value).toBe("SET UP");
		expect(view.caption).toContain("player");
	});

	it("shows a loading view", () => {
		const view = buildKeyView(viewInput({ loading: true, metricResult: null }));
		expect(view.value).toBe("…");
		expect(view.label).toBe("K/D");
		expect(view.tone).toBe("muted");
	});

	it("renders a value with the metric label and period caption", () => {
		const view = buildKeyView(viewInput({ settings: settings({ metric: "kd", period: "24h", playlist: "ranked" }) }));
		expect(view.label).toBe("K/D");
		expect(view.value).toBe("1.42");
		expect(view.caption).toBe("24H · RANKED");
		expect(view.tone).toBe("default");
	});

	it("colours a rank-point gain and loss", () => {
		expect(
			buildKeyView(
				viewInput({
					settings: settings({ metric: "rp-change" }),
					metricResult: { ok: true, value: { kind: "delta", value: 124 } },
				}),
			).tone,
		).toBe("positive");
		expect(
			buildKeyView(
				viewInput({
					settings: settings({ metric: "rp-change" }),
					metricResult: { ok: true, value: { kind: "delta", value: -12 } },
				}),
			).tone,
		).toBe("negative");
	});

	it("names the playlist for every filter except all playlists", () => {
		const quick = buildKeyView(viewInput({ settings: settings({ playlist: "quick-match" }) }));
		expect(quick.caption).toContain("QUICK MATCH");
		const ranked = buildKeyView(viewInput({ settings: settings({ playlist: "ranked" }) }));
		expect(ranked.caption).toContain("RANKED");
		const all = buildKeyView(viewInput({ settings: settings({ playlist: "all" }) }));
		expect(all.caption).not.toContain("·");
	});

	it("names the board on a rotating gauge key, where a caption has no line", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "kd", displayStyle: "gauge" }),
				bounds: { min: 0.5, max: 2 },
				captionOverride: "24H · FLEX",
				boardLabel: "FLEX",
			}),
		);
		expect(view.gauge).toEqual({ value: 1.4234, min: 0.5, max: 2 });
		// The ring has no caption line, so the board takes the period's corner.
		expect(view.period).toBe("FLEX");
	});

	it("renders no-data, unsupported and history-limit states distinctly", () => {
		const noData = buildKeyView(viewInput({ metricResult: { ok: false, reason: "no-data" } }));
		expect(noData.value).toBe("—");
		expect(noData.caption).toBe("No matches");

		const unsupported = buildKeyView(viewInput({ metricResult: { ok: false, reason: "unsupported-playlist" } }));
		expect(unsupported.value).toBe("N/A");
		expect(unsupported.caption).toBe("Not ranked");

		const limited = buildKeyView(viewInput({ metricResult: { ok: false, reason: "insufficient-data" } }));
		expect(limited.value).toBe("N/A");
		expect(limited.caption).toBe("History limit");
	});

	it.each([
		["unauthorized", "ACCESS", "DENIED", "error"],
		["missing_scope", "ACCESS", "LIMITED", "error"],
		["not_found", "PROFILE", "NOT FOUND", "error"],
		["network", "NETWORK", "OFFLINE", "error"],
		["timeout", "TIMEOUT", "STATS.CC", "error"],
		["server", "STATS.CC", "ERROR", "error"],
		["invalid_response", "BAD DATA", "RESPONSE", "error"],
	] as const)("renders the %s error state", (kind, label, value, tone) => {
		const view = buildKeyView(viewInput({ error: { kind }, metricResult: null }));
		expect(view.label).toBe(label);
		expect(view.value).toBe(value);
		expect(view.tone).toBe(tone);
	});

	it("shows how long a rate limit lasts", () => {
		const view = buildKeyView(
			viewInput({ error: { kind: "rate_limited", retryAfterSeconds: 30 }, metricResult: null }),
		);
		expect(view.value).toBe("WAIT 30S");
		expect(view.tone).toBe("warning");
	});
});

describe("buildKeySvg", () => {
	it("produces a complete SVG with the dark key surface", () => {
		const svg = buildKeySvg(buildKeyView(viewInput()));
		expect(svg.startsWith("<svg")).toBe(true);
		expect(svg.endsWith("</svg>")).toBe(true);
		expect(svg).toContain('width="144" height="144"');
		expect(svg).toContain("linearGradient");
		expect(svg).toContain("1.42");
	});

	it("escapes XML in text nodes", () => {
		expect(escapeXml('<R&D "quoted">')).toBe("&lt;R&amp;D &quot;quoted&quot;&gt;");
		const svg = buildKeySvg({
			label: "<b>",
			value: "a&b",
			caption: "'q'",
			period: "24H",
			tone: "default",
			style: "label-value",
		});
		expect(svg).toContain("&lt;b&gt;");
		expect(svg).toContain("a&amp;b");
		expect(svg).not.toContain("<b>");
	});

	it("scrolls a value that does not fit instead of squeezing it", () => {
		const view = buildKeyView(
			viewInput({ metricResult: { ok: true, value: { kind: "record", wins: 1234, losses: 567 } } }),
		);
		expect(view.value).toBe("1234W / 567L");
		expect(keyNeedsScroll(view)).toBe(true);
		const svg = buildKeySvg(view);
		expect(svg).toContain("<clipPath");
		expect(svg).not.toContain("textLength");
		const size = /font-size="(\d+)"/g;
		const sizes = [...svg.matchAll(size)].map((match) => Number(match[1]));
		expect(Math.max(...sizes)).toBeLessThanOrEqual(50);
	});

	it("moves an overflowing text run with the scroll phase", () => {
		const view = buildKeyView(
			viewInput({ metricResult: { ok: true, value: { kind: "record", wins: 1234, losses: 567 } } }),
		);
		expect(keyNeedsScroll(view)).toBe(true);
		expect(buildKeySvg(view, { scrollPhase: 0.5 })).not.toBe(buildKeySvg(view));
	});

	it("does not scroll a value that fits", () => {
		expect(keyNeedsScroll(buildKeyView(viewInput()))).toBe(false);
	});

	it("shrinks every run of a fitText view to fit without scrolling", () => {
		const view = {
			label: "PEAK · SOLO/DUO",
			value: "Champion I",
			caption: "4,508 RP THIS SEASON",
			period: "SEASON",
			tone: "default" as const,
			style: "label-value" as const,
			fitText: true,
		};
		expect(keyNeedsScroll(view)).toBe(false);
		expect(buildKeySvg(view)).not.toContain("<clipPath");
	});

	it("draws a ring with a bottom gap and the preset's bounds", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "win-rate", displayStyle: "gauge" }),
				metricResult: { ok: true, value: { kind: "percent", value: 64.3 } },
				bounds: { min: 40, max: 90 },
			}),
		);
		expect(view.gauge).toEqual({ value: 64.3, min: 40, max: 90 });
		const svg = buildKeySvg(view);
		// The track is a 270° arc: from the bottom-left, over the top, to the
		// bottom-right, which needs the large-arc flag.
		expect(svg).toContain("A 40 40 0 1 1");
		// The progress arc closes towards the start, so it stays on the short path.
		expect(svg).toContain("A 40 40 0 0 1");
		expect(svg).toContain(">40</text>");
		expect(svg).toContain(">90</text>");
	});

	it("prefers custom gauge bounds and clamps the arc", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({
					metric: "kd",
					displayStyle: "gauge",
					gaugeRange: "manual",
					gaugeMin: 0,
					gaugeMax: 2,
				}),
				metricResult: { ok: true, value: { kind: "ratio", value: 3, deaths: 10 } },
				bounds: { min: 1, max: 1.5 },
			}),
		);
		expect(view.gauge).toEqual({ value: 3, min: 0, max: 2 });
	});

	it("draws a gauge for every numeric statistic", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "kills", displayStyle: "gauge" }),
				metricResult: { ok: true, value: { kind: "count", value: 248 } },
				bounds: { min: 10, max: 300 },
			}),
		);
		expect(view.gauge).toEqual({ value: 248, min: 10, max: 300 });
		expect(buildKeySvg(view)).toContain("A 40 40 0 1 1");
	});

	it("colours a win streak and a loss streak", () => {
		const wins = buildKeyView(
			viewInput({
				settings: settings({ metric: "streak" }),
				metricResult: { ok: true, value: { kind: "streak", value: 3 } },
			}),
		);
		expect(wins.label).toBe("STREAK");
		expect(wins.value).toBe("W3");
		expect(wins.tone).toBe("positive");
		const losses = buildKeyView(
			viewInput({
				settings: settings({ metric: "streak" }),
				metricResult: { ok: true, value: { kind: "streak", value: -2 } },
			}),
		);
		expect(losses.value).toBe("L2");
		expect(losses.tone).toBe("negative");
	});

	it("draws a gauge for kills per match", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "kpm", displayStyle: "gauge" }),
				metricResult: { ok: true, value: { kind: "average", value: 2.4 } },
				bounds: { min: 1, max: 4 },
			}),
		);
		expect(view.value).toBe("2.40");
		expect(view.gauge).toEqual({ value: 2.4, min: 1, max: 4 });
	});

	it("draws no gauge for a wins/losses record", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "wl", displayStyle: "gauge" }),
				metricResult: { ok: true, value: { kind: "record", wins: 12, losses: 8 } },
				bounds: { min: 10, max: 300 },
			}),
		);
		expect(view.gauge).toBeUndefined();
	});

	it("keeps the ring visible when no range can be resolved", () => {
		// A gauge without ends used to fall back to the label layout, so pressing
		// through the display styles looked like it repeated a step.
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "kd", displayStyle: "gauge", gaugeRange: "week" }),
				bounds: null,
			}),
		);
		expect(view.gauge).toBeUndefined();
		expect(view.rangeMissing).toBe(true);
		expect(view.caption).toBe("NO RANGE");
		const svg = buildKeySvg(view);
		expect(svg).toContain("A 40 40 0 1 1");
		expect(svg).toContain(">NO RANGE<");
		// The gauge layout keeps the small label and the ring's value size, so the
		// style never looks like the label layout.
		expect(svg).toContain('font-size="23"');
	});

	it("draws a centred gauge when a range has equal ends", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "win-rate", displayStyle: "gauge" }),
				metricResult: { ok: true, value: { kind: "percent", value: 60 } },
				bounds: { min: 60, max: 60 },
			}),
		);
		expect(view.gauge).toEqual({ value: 60, min: 60, max: 60 });
		expect(buildKeySvg(view)).toContain("A 40 40 0 1 1");
	});

	it("has no gauge without a usable range", () => {
		const view = buildKeyView(
			viewInput({
				settings: settings({ metric: "kd", displayStyle: "gauge" }),
				metricResult: { ok: true, value: { kind: "ratio", value: 1.42, deaths: 100 } },
				bounds: null,
			}),
		);
		expect(view.gauge).toBeUndefined();
	});

	it("keeps the value font size within bounds for an absurd value", () => {
		expect(fitFontSize("1", 118, 44, 18)).toBe(44);
		expect(fitFontSize("123456789012345678901234567890", 118, 44, 18)).toBe(18);
	});

	it("omits the label in value-only style", () => {
		const svg = buildKeySvg(buildKeyView(viewInput({ settings: settings({ displayStyle: "value" }) })));
		expect(svg).not.toContain(">K/D<");
	});

	it("uses the accent colour for a rank-point gain", () => {
		const svg = buildKeySvg(
			buildKeyView(
				viewInput({
					settings: settings({ metric: "rp-change" }),
					metricResult: { ok: true, value: { kind: "delta", value: 124 } },
				}),
			),
		);
		// Positive feedback is the muted green from the design palette, not a bright hue.
		expect(svg).toContain("#A9CBA6");
	});

	it("renders identically for identical views, so unchanged keys are not repainted", () => {
		const view = buildKeyView(viewInput());
		expect(buildKeySvg(view)).toBe(buildKeySvg(view));
	});

	it("uses a custom background colour instead of the gradient", () => {
		const svg = buildKeySvg(buildKeyView(viewInput({ settings: settings({ backgroundColor: "#102030" }) })));
		expect(svg).toContain('fill="#102030"');
		expect(svg).not.toContain('fill="url(#bg)"');
	});

	it("draws an icon key with the icon on top and centred lines at the bottom", () => {
		const svg = buildKeySvg({
			label: "CURRENT RANK",
			value: "Gold II",
			caption: "3,612 RP",
			period: "SEASON",
			tone: "default",
			style: "label-value",
			fitText: true,
			icon: { dataUri: "data:image/webp;base64,AAAA" },
			lines: [
				{ text: "Gold II", role: "title" },
				{ text: "3,612 RP", role: "caption" },
			],
		});
		expect(svg).toContain('<image x="33" y="6" width="78" height="78"');
		expect(svg).toContain('text-anchor="middle"');
		expect(svg).toContain(">Gold II</text>");
		expect(svg).toContain(">3,612 RP</text>");
		// No accent bar behind the icon area.
		expect(svg).not.toContain('x="22" y="20"');
	});

	it("wraps the SVG in an image data URL", () => {
		const url = toImageDataUrl('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
		expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
		expect(decodeURIComponent(url.split(",")[1] ?? "")).toBe('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
	});
});
