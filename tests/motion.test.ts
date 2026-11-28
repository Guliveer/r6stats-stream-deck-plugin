import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KeyAnimator } from "../src/render/animation";
import {
	FRAME_MS,
	MAX_STAGGER_MS,
	animationScale,
	easeInOutCubic,
	easeOutCubic,
	formatKeyNumber,
	interpolate,
	planTransition,
	staggerFor,
} from "../src/render/motion";
import type { KeyView } from "../src/render/view";

function gaugeView(overrides: Partial<KeyView> = {}): KeyView {
	return {
		label: "K/D",
		value: "1.00",
		caption: "24H · RANKED",
		period: "24H",
		tone: "default",
		style: "gauge",
		numeric: { value: 1, kind: "ratio", deaths: 10 },
		gauge: { value: 1, min: 0, max: 2 },
		...overrides,
	};
}

function valueView(overrides: Partial<KeyView> = {}): KeyView {
	return gaugeView({ style: "label-value", gauge: undefined, ...overrides });
}

describe("easing", () => {
	it("starts at 0, ends at 1 and never overshoots", () => {
		for (const ease of [easeOutCubic, easeInOutCubic]) {
			expect(ease(0)).toBe(0);
			expect(ease(1)).toBe(1);
			let previous = -1;
			for (let step = 0; step <= 20; step += 1) {
				const value = ease(step / 20);
				expect(value).toBeGreaterThanOrEqual(0);
				expect(value).toBeLessThanOrEqual(1);
				expect(value).toBeGreaterThanOrEqual(previous);
				previous = value;
			}
		}
	});

	it("clamps its input", () => {
		expect(easeOutCubic(-1)).toBe(0);
		expect(easeOutCubic(2)).toBe(1);
		expect(interpolate(10, 20, 0.5)).toBe(15);
		expect(interpolate(10, 20, -1)).toBe(10);
		expect(interpolate(10, 20, 2)).toBe(20);
	});

	it("scales duration by mode", () => {
		expect(animationScale("full")).toBe(1);
		expect(animationScale("subtle")).toBeLessThan(1);
		expect(animationScale("off")).toBe(0);
	});
});

describe("formatKeyNumber", () => {
	it("uses the same formatters as the final key image", () => {
		expect(formatKeyNumber({ value: 1.234, kind: "ratio", deaths: 3 })).toBe("1.23");
		expect(formatKeyNumber({ value: 4, kind: "ratio", deaths: 0 })).toBe("4");
		expect(formatKeyNumber({ value: 62.44, kind: "percent" })).toBe("62.4%");
		expect(formatKeyNumber({ value: -37, kind: "delta" })).toBe("-37");
		expect(formatKeyNumber({ value: 1234, kind: "count" })).toBe("1,234");
	});
});

describe("staggerFor", () => {
	it("is deterministic and bounded", () => {
		const first = staggerFor("key-1", "full");
		expect(staggerFor("key-1", "full")).toBe(first);
		expect(first).toBeGreaterThanOrEqual(0);
		expect(first).toBeLessThanOrEqual(MAX_STAGGER_MS);
		expect(staggerFor("key-1", "subtle")).toBe(0);
		expect(staggerFor("key-1", "off")).toBe(0);
	});
});

describe("planTransition", () => {
	it("interpolates a gauge and ends exactly on the reported value", () => {
		const from = gaugeView({ value: "1.00", gauge: { value: 1, min: 0, max: 2 } });
		const to = gaugeView({
			value: "1.60",
			numeric: { value: 1.6, kind: "ratio", deaths: 10 },
			gauge: { value: 1.6, min: 0, max: 2 },
		});
		const plan = planTransition(from, to, "full", "key-1");

		expect(plan).not.toBeNull();
		expect(plan!.frames.at(-1)).toBe(to);
		expect(plan!.frames.length).toBeLessThanOrEqual(Math.ceil(700 / FRAME_MS) + 1);
		const values = plan!.frames.map((frame) => frame.gauge?.value ?? Number.NaN);
		expect(values[0]).toBeGreaterThan(1);
		expect(values[0]).toBeLessThan(1.6);
		// Monotonic increase, and the last intermediate frame is fully settled.
		for (let index = 1; index < values.length - 1; index += 1) {
			expect(values[index]!).toBeGreaterThanOrEqual(values[index - 1]!);
		}
		expect(plan!.frames.at(-1)?.value).toBe("1.60");
	});

	it("animates downwards and from zero", () => {
		const high = valueView({ value: "8", numeric: { value: 8, kind: "count" } });
		const low = valueView({ value: "2", numeric: { value: 2, kind: "count" } });
		const down = planTransition(high, low, "full", "key");
		expect(down!.frames.map((frame) => frame.numeric?.value)).toEqual(
			[...down!.frames.map((frame) => frame.numeric?.value)].sort((a, b) => (b ?? 0) - (a ?? 0)),
		);
		expect(down!.frames.at(-1)?.value).toBe("2");

		const zero = valueView({ value: "0", numeric: { value: 0, kind: "count" } });
		const plan = planTransition(zero, high, "full", "key");
		expect(plan!.frames.at(-1)).toBe(high);
		expect(plan!.frames.every((frame) => (frame.numeric?.value ?? -1) >= 0)).toBe(true);
	});

	it("adds one directional frame after an increase and one after a decrease", () => {
		const from = valueView({ value: "10", numeric: { value: 10, kind: "count" } });
		const up = valueView({ value: "12", numeric: { value: 12, kind: "count" } });
		const upPlan = planTransition(from, up, "full", "seed");
		expect(upPlan!.frames.some((frame) => frame.direction === "up")).toBe(true);
		expect(upPlan!.frames.at(-1)?.direction).toBeUndefined();

		const down = valueView({ value: "8", numeric: { value: 8, kind: "count" } });
		expect(planTransition(from, down, "full", "seed")!.frames.some((frame) => frame.direction === "down")).toBe(true);
	});

	it("skips the tint when the tone already carries the sign", () => {
		const from = valueView({ value: "+10", numeric: { value: 10, kind: "delta" }, tone: "positive" });
		const to = valueView({ value: "+12", numeric: { value: 12, kind: "delta" }, tone: "positive" });
		const plan = planTransition(from, to, "full", "seed");
		expect(plan!.frames.some((frame) => frame.direction !== undefined)).toBe(false);
	});

	it("paints once for off motion, equal values, text values and new statistics", () => {
		const from = gaugeView();
		const to = gaugeView({
			value: "1.60",
			numeric: { value: 1.6, kind: "ratio", deaths: 10 },
			gauge: { value: 1.6, min: 0, max: 2 },
		});
		expect(planTransition(from, to, "off", "key")).toBeNull();
		expect(planTransition(from, from, "full", "key")).toBeNull();
		expect(planTransition(undefined, to, "full", "key")).toBeNull();
		expect(
			planTransition(gaugeView({ numeric: undefined }), gaugeView({ numeric: undefined }), "full", "key"),
		).toBeNull();
		expect(planTransition(gaugeView(), gaugeView({ label: "KILLS" }), "full", "key")).toBeNull();
		expect(
			planTransition(
				gaugeView(),
				gaugeView({
					value: "1.60",
					numeric: { value: 1.6, kind: "ratio", deaths: 10 },
					gauge: { value: 1.6, min: 0, max: 5 },
				}),
				"full",
				"key",
			),
		).toBeNull();
	});

	it("shortens the flipbook in subtle mode and starts without a stagger", () => {
		const from = valueView({ value: "10", numeric: { value: 10, kind: "count" } });
		const to = valueView({ value: "12", numeric: { value: 12, kind: "count" } });
		const full = planTransition(from, to, "full", "key")!;
		const subtle = planTransition(from, to, "subtle", "key")!;
		expect(subtle.frames.length).toBeLessThan(full.frames.length);
		expect(subtle.staggerMs).toBe(0);
		expect(full.staggerMs).toBeGreaterThanOrEqual(0);
		expect(full.staggerMs).toBeLessThanOrEqual(MAX_STAGGER_MS);
	});
});

describe("KeyAnimator", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const plan = (frames: KeyView[]) => ({ frames, frameMs: 100, staggerMs: 0 });

	it("plays every frame in order and then goes idle", () => {
		const animator = new KeyAnimator();
		const seen: string[] = [];
		const frames = [valueView({ value: "1" }), valueView({ value: "2" }), valueView({ value: "3" })];
		animator.play(plan(frames), (view) => seen.push(view.value));

		expect(animator.active).toBe(true);
		// The first frame lands immediately; the rest follow one interval apart.
		vi.advanceTimersByTime(0);
		expect(seen).toEqual(["1"]);
		vi.advanceTimersByTime(99);
		expect(seen).toEqual(["1"]);
		vi.advanceTimersByTime(1);
		expect(seen).toEqual(["1", "2"]);
		vi.advanceTimersByTime(100);
		expect(seen).toEqual(["1", "2", "3"]);
		expect(animator.active).toBe(false);
	});

	it("honours the stagger before the first frame", () => {
		const animator = new KeyAnimator();
		const seen: number[] = [];
		animator.play({ frames: [valueView()], frameMs: 100, staggerMs: 130 }, () => seen.push(1));
		vi.advanceTimersByTime(129);
		expect(seen).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(seen).toEqual([1]);
	});

	it("cancels pending frames when a newer update arrives", () => {
		const animator = new KeyAnimator();
		const seen: string[] = [];
		animator.play(plan([valueView({ value: "old-1" }), valueView({ value: "old-2" })]), (view) =>
			seen.push(view.value),
		);
		vi.advanceTimersByTime(50);
		animator.play(plan([valueView({ value: "new" })]), (view) => seen.push(view.value));
		vi.advanceTimersByTime(500);

		expect(seen).toEqual(["old-1", "new"]);
	});

	it("cancels everything on shutdown / disappearance", () => {
		const animator = new KeyAnimator();
		const seen: string[] = [];
		animator.play(plan([valueView({ value: "1" }), valueView({ value: "2" })]), (view) => seen.push(view.value));
		animator.cancel();
		vi.advanceTimersByTime(1000);

		expect(seen).toEqual([]);
		expect(animator.active).toBe(false);
	});
});
