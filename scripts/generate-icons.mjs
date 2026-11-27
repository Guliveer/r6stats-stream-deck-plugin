/**
 * Generates the plugin's PNG assets without any image dependency: a tiny
 * software rasteriser plus a PNG encoder built on node:zlib.
 *
 * Run with `npm run icons`. Output is committed, so building the plugin never
 * needs this script.
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = "com.guliveer.r6stats.sdPlugin";

const COLORS = {
	background: [18, 22, 28, 255],
	backgroundEdge: [30, 36, 46, 255],
	muted: [122, 132, 148, 255],
	accent: [201, 162, 39, 255],
	accentSoft: [231, 199, 102, 255],
	glyph: [216, 222, 233, 255],
};

function crc32(buffer) {
	let crc = 0xffffffff;
	for (let index = 0; index < buffer.length; index += 1) {
		crc ^= buffer[index];
		for (let bit = 0; bit < 8; bit += 1) {
			crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);
	const typeBuffer = Buffer.from(type, "ascii");
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
	return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, rgba) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header[8] = 8; // bit depth
	header[9] = 6; // truecolour with alpha
	header[10] = 0; // deflate
	header[11] = 0; // adaptive filtering
	header[12] = 0; // no interlacing

	const stride = size * 4;
	const raw = Buffer.alloc((stride + 1) * size);
	for (let y = 0; y < size; y += 1) {
		raw[y * (stride + 1)] = 0;
		rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
	}

	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		pngChunk("IHDR", header),
		pngChunk("IDAT", deflateSync(raw, { level: 9 })),
		pngChunk("IEND", Buffer.alloc(0)),
	]);
}

function createCanvas(size) {
	return { size, data: Buffer.alloc(size * size * 4) };
}

/** Blends `color` into the canvas pixel with the given coverage (0–1). */
function blend(canvas, x, y, color, coverage) {
	if (x < 0 || y < 0 || x >= canvas.size || y >= canvas.size || coverage <= 0) return;
	const alpha = (color[3] / 255) * Math.min(1, coverage);
	const offset = (y * canvas.size + x) * 4;
	const destinationAlpha = canvas.data[offset + 3] / 255;
	const outAlpha = alpha + destinationAlpha * (1 - alpha);
	if (outAlpha <= 0) return;
	for (let channel = 0; channel < 3; channel += 1) {
		const source = color[channel] / 255;
		const destination = canvas.data[offset + channel] / 255;
		const value = (source * alpha + destination * destinationAlpha * (1 - alpha)) / outAlpha;
		canvas.data[offset + channel] = Math.round(value * 255);
	}
	canvas.data[offset + 3] = Math.round(outAlpha * 255);
}

const SAMPLES = 3;

function fillRoundedRect(canvas, x, y, width, height, radius, color) {
	const startX = Math.max(0, Math.floor(x));
	const startY = Math.max(0, Math.floor(y));
	const endX = Math.min(canvas.size, Math.ceil(x + width));
	const endY = Math.min(canvas.size, Math.ceil(y + height));
	for (let py = startY; py < endY; py += 1) {
		for (let px = startX; px < endX; px += 1) {
			let hits = 0;
			for (let sy = 0; sy < SAMPLES; sy += 1) {
				for (let sx = 0; sx < SAMPLES; sx += 1) {
					const sampleX = px + (sx + 0.5) / SAMPLES;
					const sampleY = py + (sy + 0.5) / SAMPLES;
					if (insideRoundedRect(sampleX, sampleY, x, y, width, height, radius)) hits += 1;
				}
			}
			blend(canvas, px, py, color, hits / (SAMPLES * SAMPLES));
		}
	}
}

function insideRoundedRect(px, py, x, y, width, height, radius) {
	if (px < x || py < y || px > x + width || py > y + height) return false;
	const clampedRadius = Math.min(radius, width / 2, height / 2);
	const innerX = Math.min(Math.max(px, x + clampedRadius), x + width - clampedRadius);
	const innerY = Math.min(Math.max(py, y + clampedRadius), y + height - clampedRadius);
	const dx = px - innerX;
	const dy = py - innerY;
	return dx * dx + dy * dy <= clampedRadius * clampedRadius;
}

/** The mark: four ascending bars, the tallest in the accent colour. */
function drawBars(canvas, box, barColor, accentColor) {
	const { x, y, size } = box;
	const barWidth = size * 0.13;
	const gap = size * 0.085;
	const heights = [0.34, 0.5, 0.66, 0.84];
	const radius = barWidth * 0.32;
	const totalWidth = heights.length * barWidth + (heights.length - 1) * gap;
	const startX = x + (size - totalWidth) / 2;
	const baseline = y + size * 0.86;

	heights.forEach((heightRatio, index) => {
		const height = size * heightRatio;
		const isAccent = index === heights.length - 1;
		fillRoundedRect(
			canvas,
			startX + index * (barWidth + gap),
			baseline - height,
			barWidth,
			height,
			radius,
			isAccent ? accentColor : barColor,
		);
	});
}

function drawMarketplaceIcon(size) {
	const canvas = createCanvas(size);
	fillRoundedRect(canvas, 0, 0, size, size, size * 0.22, COLORS.background);
	fillRoundedRect(
		canvas,
		size * 0.5 - size * 0.34,
		size * 0.5 - size * 0.34,
		size * 0.68,
		size * 0.68,
		size * 0.12,
		COLORS.backgroundEdge,
	);
	drawBars(canvas, { x: size * 0.2, y: size * 0.17, size: size * 0.6 }, COLORS.muted, COLORS.accentSoft);
	return canvas;
}

function drawKeyIcon(size) {
	const canvas = createCanvas(size);
	fillRoundedRect(canvas, 0, 0, size, size, size * 0.18, COLORS.background);
	drawBars(canvas, { x: size * 0.18, y: size * 0.16, size: size * 0.64 }, COLORS.muted, COLORS.accent);
	return canvas;
}

function drawGlyph(size, color) {
	const canvas = createCanvas(size);
	drawBars(canvas, { x: 0, y: size * 0.04, size: size * 0.92 }, color, color);
	return canvas;
}

const outputs = [
	["imgs/plugin/marketplace.png", drawMarketplaceIcon(256)],
	["imgs/plugin/marketplace@2x.png", drawMarketplaceIcon(512)],
	["imgs/actions/statistic/key.png", drawKeyIcon(72)],
	["imgs/actions/statistic/key@2x.png", drawKeyIcon(144)],
	["imgs/plugin/category-icon.png", drawGlyph(28, COLORS.accent)],
	["imgs/plugin/category-icon@2x.png", drawGlyph(56, COLORS.accent)],
	["imgs/actions/statistic/icon.png", drawGlyph(20, COLORS.glyph)],
	["imgs/actions/statistic/icon@2x.png", drawGlyph(40, COLORS.glyph)],
];

for (const [relativePath, canvas] of outputs) {
	const target = join(ROOT, relativePath);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, encodePng(canvas.size, canvas.data));
	console.log(`wrote ${target} (${canvas.size}×${canvas.size})`);
}
