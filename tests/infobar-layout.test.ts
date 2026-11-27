import { describe, expect, it } from "vitest";

import {
	buildInfobarLayout,
	infobarGeometry,
	infobarLayoutId,
	infobarLayoutPath,
	type InfobarLayoutOptions,
} from "../src/render/infobar-layout";

const BASE: InfobarLayoutOptions = {
	align: "left",
	showIcon: true,
	hasSubtitle: true,
	hasMatch: false,
	titleOffsetX: 0,
	titleOffsetY: 0,
};

interface LayoutItem {
	key: string;
	rect: [number, number, number, number];
	alignment?: string;
}

describe("infobarGeometry", () => {
	it("starts the text after the icon and keeps it inside the bar", () => {
		const geometry = infobarGeometry(BASE);
		expect(geometry.x).toBe(52);
		expect(geometry.x + geometry.width).toBeLessThanOrEqual(232);
	});

	it("moves the block to the right but never over the icon", () => {
		expect(infobarGeometry({ ...BASE, titleOffsetX: 20 }).x).toBe(72);
		expect(infobarGeometry({ ...BASE, titleOffsetX: -40 }).x).toBe(44);
		expect(infobarGeometry({ ...BASE, showIcon: false, titleOffsetX: -40 }).x).toBe(6);
	});

	it("grows the title when nothing sits below it", () => {
		const plain = infobarGeometry(BASE);
		const bare = infobarGeometry({ ...BASE, hasSubtitle: false });
		expect(bare.title.fontSize).toBeGreaterThan(plain.title.fontSize);
		expect(bare.title.height).toBeGreaterThan(plain.title.height);
	});

	it("stacks three lines for rank, RP and the last match", () => {
		const geometry = infobarGeometry({ ...BASE, hasMatch: true });
		expect(geometry.subtitle).toBeDefined();
		expect(geometry.match).toBeDefined();
		expect(geometry.title.y + geometry.title.height).toBeLessThanOrEqual(geometry.subtitle!.y);
		expect(geometry.subtitle!.y + geometry.subtitle!.height).toBeLessThanOrEqual(geometry.match!.y);
		expect(geometry.match!.y + geometry.match!.height).toBeLessThanOrEqual(50);
	});

	it("clamps the vertical offset into the bar", () => {
		const geometry = infobarGeometry({ ...BASE, titleOffsetY: 40 });
		expect(geometry.title.y).toBeGreaterThanOrEqual(0);
		expect(geometry.subtitle!.y + geometry.subtitle!.height).toBeLessThanOrEqual(50);
	});
});

describe("buildInfobarLayout", () => {
	it("builds the items the feedback expects", () => {
		const layout = buildInfobarLayout(BASE);
		const items = layout.items as unknown as LayoutItem[];
		const keys = items.map((item) => item.key);
		expect(keys).toEqual(["bg", "accent", "icon", "title", "subtitle"]);
		expect(layout.controller).toBe("Neo");
	});

	it("omits the items that are turned off", () => {
		const layout = buildInfobarLayout({ ...BASE, showIcon: false, hasSubtitle: false, hasMatch: true });
		const keys = (layout.items as unknown as LayoutItem[]).map((item) => item.key);
		expect(keys).toEqual(["bg", "accent", "title", "match"]);
	});

	it("keeps the text items from overlapping", () => {
		const layout = buildInfobarLayout({ ...BASE, hasMatch: true });
		const items = layout.items as unknown as LayoutItem[];
		const rects = items.filter((item) => item.key !== "bg" && item.key !== "accent");
		for (let first = 0; first < rects.length; first += 1) {
			for (let second = first + 1; second < rects.length; second += 1) {
				const a = rects[first]!.rect;
				const b = rects[second]!.rect;
				const overlaps = a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
				expect(overlaps).toBe(false);
			}
		}
	});

	it("writes the alignment into every text item", () => {
		const layout = buildInfobarLayout({ ...BASE, align: "center", hasMatch: true });
		const texts = (layout.items as unknown as LayoutItem[]).filter((item) =>
			["title", "subtitle", "match"].includes(item.key),
		);
		expect(texts).toHaveLength(3);
		for (const item of texts) expect(item.alignment).toBe("center");
		expect(infobarLayoutId({ ...BASE, align: "center" })).not.toBe(infobarLayoutId(BASE));
	});

	it("reuses one file for the same options", () => {
		expect(infobarLayoutId(BASE)).toBe(infobarLayoutId({ ...BASE, titleOffsetX: 0.4 }));
		expect(infobarLayoutId(BASE)).not.toBe(infobarLayoutId({ ...BASE, titleOffsetX: 10 }));
		expect(infobarLayoutPath(BASE)).toBe(`layouts/dynamic/${infobarLayoutId(BASE)}.json`);
	});
});
