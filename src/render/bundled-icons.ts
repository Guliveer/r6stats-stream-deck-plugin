import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Plugin assets are read from disk once and handed to the SVG renderer as data URIs.
 * The bundle lives in `bin/plugin.js`, so `../` reaches the plugin folder.
 */
const MIME: Record<string, string> = { png: "image/png", webp: "image/webp", svg: "image/svg+xml" };

const cache = new Map<string, string | undefined>();

export function bundledIconDataUri(relativePath: string): string | undefined {
	if (cache.has(relativePath)) return cache.get(relativePath);

	let uri: string | undefined;
	try {
		const extension = relativePath.split(".").pop()?.toLowerCase() ?? "";
		const mime = MIME[extension];
		if (!mime) return undefined;
		const file = fileURLToPath(new URL(`../${relativePath}`, import.meta.url));
		uri = `data:${mime};base64,${readFileSync(file).toString("base64")}`;
	} catch {
		// A missing asset only costs the picture; the key still renders its label.
		uri = undefined;
	}

	cache.set(relativePath, uri);
	return uri;
}
