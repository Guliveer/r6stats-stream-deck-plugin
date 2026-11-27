import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The info bar layout is generated from the user's settings instead of shipping a
 * file per combination: that is what makes moving the rank name, growing it when
 * RP is hidden and adding the last-match line possible at all. Stream Deck only
 * accepts a layout path (not an inline layout), so the generated file is written
 * once per distinct layout into `layouts/dynamic/`.
 */
export const INFOBAR_WIDTH = 232;
export const INFOBAR_HEIGHT = 50;

export const INFOBAR_DIRECTORY = "layouts/dynamic";

/** Horizontal alignment of the text items; it lives in the layout file itself. */
export type InfobarAlign = "left" | "center" | "right";

export interface InfobarLayoutOptions {
	showIcon: boolean;
	/** Alignment written into the generated text items, one layout per value. */
	align: InfobarAlign;
	hasSubtitle: boolean;
	hasMatch: boolean;
	/** Pixels the text block is shifted; clamped so it cannot leave the bar. */
	titleOffsetX: number;
	titleOffsetY: number;
}

export interface InfobarRow {
	y: number;
	height: number;
	fontSize: number;
}

export interface InfobarGeometry {
	x: number;
	width: number;
	title: InfobarRow;
	subtitle?: InfobarRow;
	match?: InfobarRow;
}

const ICON_RECT = { x: 8, y: 8, size: 34 } as const;
const TEXT_WITH_ICON_X = 52;
const TEXT_WITHOUT_ICON_X = 14;
const RIGHT_PADDING = 8;

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function finite(value: unknown, fallback = 0): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function rows(options: Omit<InfobarLayoutOptions, "titleOffsetX" | "titleOffsetY">): {
	title: InfobarRow;
	subtitle?: InfobarRow;
	match?: InfobarRow;
} {
	if (options.hasSubtitle && options.hasMatch) {
		return {
			title: { y: 0, height: 22, fontSize: 20 },
			subtitle: { y: 22, height: 12, fontSize: 11 },
			match: { y: 34, height: 12, fontSize: 11 },
		};
	}
	if (options.hasSubtitle || options.hasMatch) {
		return {
			title: { y: 1, height: 26, fontSize: 22 },
			...(options.hasSubtitle
				? { subtitle: { y: 28, height: 14, fontSize: 12 } }
				: { match: { y: 28, height: 14, fontSize: 11 } }),
		};
	}
	// Only the rank name: it takes the whole bar and grows.
	return { title: { y: 3, height: 42, fontSize: 30 } };
}

/** Text block geometry for one combination of infobar options. */
export function infobarGeometry(options: InfobarLayoutOptions): InfobarGeometry {
	const baseX = options.showIcon ? TEXT_WITH_ICON_X : TEXT_WITHOUT_ICON_X;
	const minX = options.showIcon ? ICON_RECT.x + ICON_RECT.size + 2 : 6;
	const x = clamp(baseX + finite(options.titleOffsetX), minX, 150);
	const width = INFOBAR_WIDTH - x - RIGHT_PADDING;
	const computed = rows(options);

	// Keep the whole text block inside the bar when it is shifted vertically.
	const bottoms = [computed.title, computed.subtitle, computed.match].filter(
		(row): row is InfobarRow => row !== undefined,
	);
	const lowestBottom = Math.max(...bottoms.map((row) => row.y + row.height));
	const offsetY = clamp(finite(options.titleOffsetY), -computed.title.y, INFOBAR_HEIGHT - 1 - lowestBottom);
	const shift = (row: InfobarRow): InfobarRow => ({ ...row, y: row.y + offsetY });

	return {
		x,
		width,
		title: shift(computed.title),
		...(computed.subtitle ? { subtitle: shift(computed.subtitle) } : {}),
		...(computed.match ? { match: shift(computed.match) } : {}),
	};
}

/** Stable id for a set of options; the same settings always reuse one file. */
export function infobarLayoutId(options: InfobarLayoutOptions): string {
	const signature = [
		options.align,
		options.showIcon ? "icon" : "noicon",
		options.hasSubtitle ? "sub" : "nosub",
		options.hasMatch ? "match" : "nomatch",
		Math.round(finite(options.titleOffsetX)),
		Math.round(finite(options.titleOffsetY)),
	].join("-");
	let hash = 5381;
	for (let index = 0; index < signature.length; index += 1) {
		hash = ((hash << 5) + hash + signature.charCodeAt(index)) >>> 0;
	}
	return `infobar-${hash.toString(36)}`;
}

export function infobarLayoutPath(options: InfobarLayoutOptions): string {
	return `${INFOBAR_DIRECTORY}/${infobarLayoutId(options)}.json`;
}

/** The layout document Stream Deck reads from the path above. */
export function buildInfobarLayout(options: InfobarLayoutOptions) {
	const geometry = infobarGeometry(options);
	const items: Record<string, unknown>[] = [
		{
			key: "bg",
			type: "bar",
			rect: [0, 0, INFOBAR_WIDTH, INFOBAR_HEIGHT],
			subtype: 0,
			border_w: 0,
			value: 100,
			bar_bg_c: "#10141B",
			bar_fill_c: "#10141B",
			bar_border_c: "#10141B",
		},
		{
			key: "accent",
			type: "bar",
			rect: [0, 0, 5, INFOBAR_HEIGHT],
			subtype: 0,
			border_w: 0,
			zOrder: 1,
			value: 100,
			bar_bg_c: "#E4B33F",
			bar_fill_c: "#E4B33F",
			bar_border_c: "#E4B33F",
		},
	];

	if (options.showIcon) {
		items.push({
			key: "icon",
			type: "pixmap",
			rect: [ICON_RECT.x, ICON_RECT.y, ICON_RECT.size, ICON_RECT.size],
			zOrder: 1,
			value: "imgs/ranks/v7-unranked.webp",
		});
	}

	const text = (key: string, row: InfobarRow, overrides: Record<string, unknown> = {}) => ({
		key,
		type: "text",
		rect: [geometry.x, row.y, geometry.width, row.height],
		zOrder: 1,
		alignment: options.align,
		color: "#F5F7FA",
		font: { size: row.fontSize, weight: 700 },
		"text-overflow": "ellipsis",
		value: "",
		...overrides,
	});

	items.push(text("title", geometry.title));
	if (geometry.subtitle)
		items.push(text("subtitle", geometry.subtitle, { font: { size: geometry.subtitle.fontSize, weight: 500 } }));
	if (geometry.match) {
		items.push(
			text("match", geometry.match, {
				font: { size: geometry.match.fontSize, weight: 600 },
			}),
		);
	}

	return {
		id: infobarLayoutId(options),
		controller: "Neo",
		items,
	};
}

const written = new Set<string>();

/**
 * Writes the layout file once and returns its plugin-relative path. `undefined`
 * means the filesystem refused the write; the caller then falls back to a static
 * layout shipped with the plugin.
 */
export function ensureInfobarLayout(options: InfobarLayoutOptions): string | undefined {
	const relative = infobarLayoutPath(options);
	if (written.has(relative)) return relative;
	try {
		const directory = fileURLToPath(new URL(`../${INFOBAR_DIRECTORY}/`, import.meta.url));
		mkdirSync(directory, { recursive: true });
		writeFileSync(
			fileURLToPath(new URL(`../${relative}`, import.meta.url)),
			`${JSON.stringify(buildInfobarLayout(options), null, "\t")}\n`,
			"utf8",
		);
		written.add(relative);
		return relative;
	} catch {
		return undefined;
	}
}
