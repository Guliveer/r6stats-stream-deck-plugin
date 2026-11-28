/**
 * Packs the plugin without the runtime-only entries.
 *
 * `streamdeck pack` zips whatever sits in the plugin folder, so anything the
 * plugin writes while it runs would ship with the release. The property
 * inspector and the manifest have to see a normal plugin folder, so the folder
 * is copied to a staging directory without those entries and the staging copy
 * is packed instead.
 */
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const PLUGIN_DIR = "com.guliveer.r6stats.sdPlugin";
/** Written by the plugin at runtime (or by the machine), never packaged. */
const EXCLUDED_PATHS = new Set(["logs", "layouts/dynamic"]);
const EXCLUDED_FILES = new Set([".DS_Store", "Thumbs.db"]);

const projectRoot = resolve(import.meta.dirname, "..");
const pluginRoot = join(projectRoot, PLUGIN_DIR);
const stagingRoot = mkdtempSync(join(tmpdir(), "r6stats-pack-"));
const stagingPlugin = join(stagingRoot, PLUGIN_DIR);

/** Whether a file or folder inside the plugin belongs in the package. */
function keep(source) {
	const path = relative(pluginRoot, source).split("\\").join("/");
	if (path === "") return true;
	if (EXCLUDED_PATHS.has(path)) return false;
	return !EXCLUDED_FILES.has(path.split("/").pop());
}

try {
	cpSync(pluginRoot, stagingPlugin, { recursive: true, filter: keep });
	const cli = join(projectRoot, "node_modules", "@elgato", "cli", "bin", "streamdeck.mjs");
	execFileSync(
		process.execPath,
		[cli, "pack", stagingPlugin, "--force", "--no-update-check", "--output", join(projectRoot, "dist")],
		{ stdio: "inherit" },
	);
} finally {
	rmSync(stagingRoot, { recursive: true, force: true });
}
