import type { KeyTone, KeyView } from "./view";

/**
 * Stream Deck keys are rendered at 144×144 CSS pixels (72 pt @2x). The image is a
 * complete SVG with a dark background, so the key looks identical on hardware and
 * in the app regardless of the user's profile background.
 */
export const KEY_SIZE = 144;

/**
 * Key palette, taken from DESIGN.md: near-black surfaces, thin borders, white text
 * and gold as the single accent. Up/down feedback keeps a muted green and the
 * system error red so direction stays readable without competing with the gold.
 */
export const KEY_COLORS = {
	backgroundTop: "#232324",
	backgroundBottom: "#19191A",
	border: "#374151",
	text: "#FFFFFF",
	textMuted: "#BFBFBF",
	caption: "#A3A3A5",
	gaugeTrack: "#2F2F31",
} as const;

const TONE_ACCENTS: Record<KeyTone, string> = {
	default: "#D9BA87",
	positive: "#A9CBA6",
	negative: "#D95C5C",
	muted: "#8A8A8C",
	warning: "#D9BA87",
	error: "#D95C5C",
};

const FONT_STACK = "Roboto, 'Segoe UI', 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";

/** Rough advance width of the font stack, used to fit text without measuring. */
const CHAR_WIDTH_RATIO = 0.6;

const MAX_TEXT_WIDTH = 118;

/** Icon layout: icon top-centre, text lines bottom-centre. */
const ICON_SIZE = 78;
const ICON_TOP = 6;
const ICON_TEXT_WIDTH = 124;
const ICON_LINE_X = 72;
const ICON_TITLE_Y = 111;
const ICON_CAPTION_Y = 131;
const ICON_SINGLE_Y = 123;

const GAUGE_CENTER_X = 72;
const GAUGE_CENTER_Y = 80;
const GAUGE_RADIUS = 40;
const GAUGE_STROKE = 7;
/** Value width inside the ring; fits "66.7%" comfortably. */
const GAUGE_VALUE_WIDTH = 56;
/** The ring starts at the bottom-left, sweeps over the top and ends bottom-right. */
const GAUGE_START_ANGLE = 135;
const GAUGE_SWEEP = 270;
/** Half of the gap at the bottom (90° in total, about a quarter of the ring). */
const GAUGE_END_ANGLE = 45;

const XML_ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&apos;",
};

export function escapeXml(text: string): string {
	return text.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);
}

export function estimateTextWidth(text: string, fontSize: number): number {
	return text.length * fontSize * CHAR_WIDTH_RATIO;
}

/**
 * Largest font size at which `text` fits `maxWidth`, clamped to the style's
 * preferred and minimum sizes. Text that is still too wide scrolls.
 */
export function fitFontSize(text: string, maxWidth: number, preferred: number, minimum: number): number {
	if (text.length === 0) return preferred;
	const fitted = maxWidth / (text.length * CHAR_WIDTH_RATIO);
	return Math.max(minimum, Math.min(preferred, Math.floor(fitted)));
}

/** Largest font size at which `text` fits `maxWidth`, with no minimum floor. */
function fitFontSizeExactly(text: string, maxWidth: number, preferred: number): number {
	if (text.length === 0) return preferred;
	const fitted = maxWidth / (text.length * CHAR_WIDTH_RATIO);
	return Math.max(1, Math.min(preferred, Math.floor(fitted)));
}

interface TextSpec {
	x: number;
	y: number;
	text: string;
	size: number;
	fill: string;
	weight: number;
	anchor: "start" | "middle" | "end";
	letterSpacing?: number;
	/** Widest allowed run in pixels; wider text scrolls inside this area. */
	maxWidth: number;
}

interface ScrollOptions {
	/** Marquee progress, 0 = start of the text, 1 = fully scrolled by one loop. */
	scrollPhase?: number;
}

function areaLeft(spec: TextSpec): number {
	switch (spec.anchor) {
		case "start":
			return spec.x;
		case "end":
			return spec.x - spec.maxWidth;
		default:
			return spec.x - spec.maxWidth / 2;
	}
}

function textAttributes(spec: TextSpec, x: number, anchor: string): string {
	const letterSpacing = spec.letterSpacing ? ` letter-spacing="${spec.letterSpacing}"` : "";
	return (
		`x="${x}" y="${spec.y}" text-anchor="${anchor}" ` +
		`font-family="${FONT_STACK}" font-size="${spec.size}" font-weight="${spec.weight}" ` +
		`fill="${spec.fill}"${letterSpacing}`
	);
}

/**
 * Renders one text run. Runs that do not fit their area are clipped and shifted
 * by the scroll phase instead of being squeezed, so nothing is lost on the key.
 */
function textElement(spec: TextSpec, index: number, phase: number): string {
	const natural = estimateTextWidth(spec.text, spec.size);
	const content = escapeXml(spec.text);
	if (natural <= spec.maxWidth) {
		return `<text ${textAttributes(spec, spec.x, spec.anchor)}>${content}</text>`;
	}

	const left = areaLeft(spec);
	const gap = spec.size * 1.4;
	const travel = natural - spec.maxWidth + gap;
	const x = left - phase * travel;
	const clipId = `keyclip-${index}`;
	const clipY = spec.y - spec.size * 1.1;
	const clipHeight = spec.size * 1.4;
	return (
		`<defs><clipPath id="${clipId}"><rect x="${left}" y="${clipY}" width="${spec.maxWidth}" height="${clipHeight}"/></clipPath></defs>` +
		`<g clip-path="url(#${clipId})"><text ${textAttributes(spec, x, "start")}>${content}</text></g>`
	);
}

interface Layout {
	labelY?: number;
	labelSize: number;
	valueY: number;
	valueSize: number;
	valueMinimum: number;
	captionY?: number;
	captionSize: number;
}

/**
 * Type sizes are tuned for the smallest hardware: a 144 px image is shown on a
 * 72 px key, so every run must stay comfortably above ~6 physical pixels. That is
 * why no text is smaller than 11 px here, and why captions/labels shrink only a
 * little before they start scrolling.
 */
function layoutFor(view: KeyView): Layout {
	switch (view.style) {
		case "value":
			return { labelSize: 0, valueY: 86, valueSize: 62, valueMinimum: 26, captionY: 121, captionSize: 15 };
		case "gauge":
			// A gauge the statistic cannot draw falls back to the label layout. A ring
			// without ends keeps the ring, so the style stays visibly different and the
			// caption can explain the missing range.
			if (!isGaugeView(view)) {
				return {
					labelY: 42,
					labelSize: 18,
					valueY: 90,
					valueSize: 52,
					valueMinimum: 24,
					captionY: 123,
					captionSize: 15,
				};
			}
			return view.gauge
				? { labelY: 27, labelSize: 14, valueY: 88, valueSize: 24, valueMinimum: 15, captionSize: 12 }
				: { labelY: 27, labelSize: 14, valueY: 88, valueSize: 24, valueMinimum: 15, captionY: 126, captionSize: 11 };
		case "label-value":
		default:
			return {
				labelY: 41,
				labelSize: 18,
				valueY: 90,
				valueSize: 52,
				valueMinimum: 24,
				captionY: 123,
				captionSize: 15,
			};
	}
}

function isGaugeView(view: KeyView): boolean {
	return view.style === "gauge" && (view.gauge !== undefined || view.rangeMissing === true);
}

/** True when the key uses the icon layout instead of the label/value layout. */
function isIconView(view: KeyView): boolean {
	return view.icon !== undefined || view.lines !== undefined;
}

function iconTextSpecs(view: KeyView): TextSpec[] {
	const lines = view.lines ?? [];
	if (lines.length === 0) return [];
	const fit = (text: string, preferred: number): number =>
		view.fitText === true
			? fitFontSizeExactly(text, ICON_TEXT_WIDTH, preferred)
			: fitFontSize(text, ICON_TEXT_WIDTH, preferred, 10);

	if (lines.length === 1) {
		const line = lines[0]!;
		return [
			{
				x: ICON_LINE_X,
				y: ICON_SINGLE_Y,
				text: line.text,
				size: fit(line.text, 26),
				fill: line.role === "caption" ? KEY_COLORS.caption : KEY_COLORS.text,
				weight: line.role === "caption" ? 600 : 700,
				anchor: "middle",
				maxWidth: ICON_TEXT_WIDTH,
			},
		];
	}

	return lines.slice(0, 2).map((line, index): TextSpec => {
		const title = index === 0;
		return {
			x: ICON_LINE_X,
			y: title ? ICON_TITLE_Y : ICON_CAPTION_Y,
			text: line.text,
			size: fit(line.text, title ? 20 : 15),
			fill: title ? KEY_COLORS.text : KEY_COLORS.caption,
			weight: title ? 700 : 600,
			anchor: "middle",
			maxWidth: ICON_TEXT_WIDTH,
		};
	});
}

function parseViewBox(viewBox: string): [number, number, number, number] {
	const parts = viewBox
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return [0, 0, 0, 0];
	return parts as [number, number, number, number];
}

function iconElement(view: KeyView): string | undefined {
	const icon = view.icon;
	if (!icon) return undefined;
	const x = (KEY_SIZE - ICON_SIZE) / 2;
	const y = ICON_TOP;
	if (icon.dataUri) {
		const href = escapeXml(icon.dataUri);
		return (
			`<image x="${x}" y="${y}" width="${ICON_SIZE}" height="${ICON_SIZE}" ` +
			`preserveAspectRatio="xMidYMid meet" href="${href}" xlink:href="${href}"/>`
		);
	}
	if (icon.vector) {
		const [minX, minY, width, height] = parseViewBox(icon.vector.viewBox);
		if (width <= 0 || height <= 0) return undefined;
		const scale = Math.min(ICON_SIZE / width, ICON_SIZE / height);
		const tx = x + (ICON_SIZE - width * scale) / 2 - minX * scale;
		const ty = y + (ICON_SIZE - height * scale) / 2 - minY * scale;
		const fmt = (value: number): number => Number(value.toFixed(4));
		return `<g transform="translate(${fmt(tx)} ${fmt(ty)}) scale(${fmt(scale)})">` + `${icon.vector.content}</g>`;
	}
	return undefined;
}

/** All text runs of the key, in painting order. Shared by rendering and scroll detection. */
function textSpecs(view: KeyView): TextSpec[] {
	if (isIconView(view)) return iconTextSpecs(view);
	const layout = layoutFor(view);
	const gauge = isGaugeView(view);
	const specs: TextSpec[] = [];
	const fit = (text: string, maxWidth: number, preferred: number, minimum: number): number =>
		view.fitText === true
			? fitFontSizeExactly(text, maxWidth, preferred)
			: fitFontSize(text, maxWidth, preferred, minimum);

	if (view.style !== "value") {
		const labelWidth = gauge ? 56 : 100;
		specs.push({
			x: 22,
			y: layout.labelY ?? 44,
			text: view.label,
			size: fit(view.label, labelWidth, layout.labelSize, 11),
			fill: KEY_COLORS.textMuted,
			weight: 700,
			anchor: "start",
			letterSpacing: 0.5,
			maxWidth: labelWidth,
		});
		if (gauge && view.period) {
			specs.push({
				x: 122,
				y: layout.labelY ?? 34,
				text: view.period,
				size: fit(view.period, 44, layout.labelSize, 11),
				fill: KEY_COLORS.caption,
				weight: 600,
				anchor: "end",
				letterSpacing: 0.4,
				maxWidth: 44,
			});
		}
	}

	const valueWidth = gauge ? GAUGE_VALUE_WIDTH : MAX_TEXT_WIDTH;
	// A changed value is tinted for one frame, then returns to the normal palette.
	const valueFill =
		view.direction === "up"
			? TONE_ACCENTS.positive
			: view.direction === "down"
				? TONE_ACCENTS.negative
				: view.tone === "muted"
					? KEY_COLORS.textMuted
					: KEY_COLORS.text;
	specs.push({
		x: 72,
		y: layout.valueY,
		text: view.value,
		size: fit(
			view.value,
			valueWidth,
			layout.valueSize,
			gauge ? layout.valueMinimum : (view.valueMinimum ?? layout.valueMinimum),
		),
		fill: valueFill,
		weight: 700,
		anchor: "middle",
		maxWidth: valueWidth,
	});

	if (layout.captionY !== undefined && view.caption.length > 0) {
		specs.push({
			x: 72,
			y: layout.captionY,
			text: view.caption,
			size: fit(view.caption, MAX_TEXT_WIDTH, layout.captionSize, layout.captionSize - 2),
			fill: KEY_COLORS.caption,
			weight: 600,
			anchor: "middle",
			letterSpacing: 0.2,
			maxWidth: MAX_TEXT_WIDTH,
		});
	}

	return specs;
}

/** True when at least one run is too wide and the key should animate it. */
export function keyNeedsScroll(view: KeyView): boolean {
	return textSpecs(view).some((spec) => estimateTextWidth(spec.text, spec.size) > spec.maxWidth);
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}

/** Compact label for a gauge bound: integers stay whole, ratios keep one decimal. */
export function formatGaugeBound(value: number): string {
	if (!Number.isFinite(value)) return "";
	if (Number.isInteger(value) || Math.abs(value) >= 100) return String(Math.round(value));
	return value.toFixed(1);
}

/** Point on the ring for an angle in degrees (0° right, 90° down). */
function gaugePoint(angle: number): { x: number; y: number } {
	const radians = (angle * Math.PI) / 180;
	return {
		x: GAUGE_CENTER_X + GAUGE_RADIUS * Math.cos(radians),
		y: GAUGE_CENTER_Y + GAUGE_RADIUS * Math.sin(radians),
	};
}

/**
 * The gauge ring: a circle with a gap at the bottom (90°, about a quarter of the
 * circumference). The accent arc runs from the bottom-left, over the top, towards
 * the bottom-right, and the two bounds sit under the ring's open ends.
 */
function gaugeElement(view: KeyView, accent: string): string {
	const gauge = view.gauge;
	const start = gaugePoint(GAUGE_START_ANGLE);
	const end = gaugePoint(GAUGE_END_ANGLE + 360);
	const parts = [
		`<path d="M ${round(start.x)} ${round(start.y)} A ${GAUGE_RADIUS} ${GAUGE_RADIUS} 0 1 1 ${round(end.x)} ${round(end.y)}" ` +
			`fill="none" stroke="${KEY_COLORS.gaugeTrack}" stroke-width="${GAUGE_STROKE}" stroke-linecap="round"/>`,
	];
	// An empty ring still marks the style when no range could be resolved.
	if (!gauge) return parts.join("");
	const span = gauge.max - gauge.min;
	const fraction = span > 0 ? Math.min(1, Math.max(0, (gauge.value - gauge.min) / span)) : 0.5;
	const sweep = GAUGE_SWEEP * fraction;
	const progressEnd = gaugePoint(GAUGE_START_ANGLE + sweep);
	if (fraction > 0.002) {
		const largeArc = sweep > 180 ? 1 : 0;
		parts.push(
			`<path d="M ${round(start.x)} ${round(start.y)} A ${GAUGE_RADIUS} ${GAUGE_RADIUS} 0 ${largeArc} 1 ${round(progressEnd.x)} ${round(progressEnd.y)}" ` +
				`fill="none" stroke="${accent}" stroke-width="${GAUGE_STROKE}" stroke-linecap="round"/>`,
		);
	}
	const boundY = GAUGE_CENTER_Y + GAUGE_RADIUS + 16;
	const boundInset = GAUGE_RADIUS * Math.SQRT1_2;
	parts.push(
		`<text x="${round(GAUGE_CENTER_X - boundInset)}" y="${boundY}" text-anchor="middle" font-family="${FONT_STACK}" ` +
			`font-size="13" font-weight="600" fill="${KEY_COLORS.textMuted}">${escapeXml(formatGaugeBound(gauge.min))}</text>`,
		`<text x="${round(GAUGE_CENTER_X + boundInset)}" y="${boundY}" text-anchor="middle" font-family="${FONT_STACK}" ` +
			`font-size="13" font-weight="600" fill="${KEY_COLORS.textMuted}">${escapeXml(formatGaugeBound(gauge.max))}</text>`,
	);
	return parts.join("");
}

/**
 * Builds the SVG for a key. Texts that fit are drawn normally; texts that do not
 * are clipped to their area and marquee-scrolled by `scrollPhase`.
 */
export function buildKeySvg(view: KeyView, options: ScrollOptions = {}): string {
	const accent = TONE_ACCENTS[view.tone];
	const phase = Math.min(1, Math.max(0, options.scrollPhase ?? 0));

	const parts: string[] = [
		'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">',
		"<defs>",
		'<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">',
		`<stop offset="0" stop-color="${KEY_COLORS.backgroundTop}"/>`,
		`<stop offset="1" stop-color="${KEY_COLORS.backgroundBottom}"/>`,
		"</linearGradient>",
		"</defs>",
	];

	// A custom background replaces the gradient; the border stays for definition.
	if (view.backgroundColor) {
		parts.push(`<rect width="144" height="144" rx="12" fill="${escapeXml(view.backgroundColor)}"/>`);
	} else {
		parts.push('<rect width="144" height="144" rx="12" fill="url(#bg)"/>');
	}
	parts.push(
		`<rect x="0.75" y="0.75" width="142.5" height="142.5" rx="11.25" fill="none" stroke="${KEY_COLORS.border}" stroke-width="1.5"/>`,
	);

	// The gauge already carries the accent on its arc; a second bar would clutter it.
	// Icon keys keep their top area clear for the artwork.
	if (view.style !== "value" && !isGaugeView(view) && !isIconView(view)) {
		parts.push(`<rect x="22" y="20" width="20" height="3" rx="1.5" fill="${accent}"/>`);
	}

	if (isGaugeView(view)) {
		parts.push(gaugeElement(view, accent));
	}

	const icon = iconElement(view);
	if (icon) parts.push(icon);

	textSpecs(view).forEach((spec, index) => {
		parts.push(textElement(spec, index, phase));
	});

	parts.push("</svg>");
	return parts.join("");
}

/** Data URL accepted by `action.setImage`. */
export function toImageDataUrl(svg: string): string {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
