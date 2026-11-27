import streamDeck, {
	action,
	SingletonAction,
	type DidReceiveSettingsEvent,
	type KeyAction,
	type KeyDownEvent,
	type SendToPluginEvent,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";

import type { StatsApiClient } from "../api/client";
import { isStatsApiError } from "../api/errors";
import type { RankEntity } from "../api/types";
import { fetchProfileAvatar } from "../api/avatar";
import { bundledIconDataUri } from "../render/bundled-icons";
import { toImageDataUrl } from "../render/key-image";
import { buildLinkSvg, buildLinkView } from "../render/link-image";
import { normalizeLinkSettings } from "../settings/link-settings";
import type { LinkSettings, NormalizedLinkSettings } from "../settings/link-settings";
import { effectiveTarget, normalizeGlobalSettings } from "../settings/normalize";
import { DEFAULT_GLOBAL_SETTINGS, type GlobalSettings, type NormalizedGlobalSettings } from "../settings/types";
import { rankDisplayName } from "../statistics/playlists";
import { rankIconRelativePath } from "../statistics/ranks";
import { buildProfileUrl, LINK_SITES } from "../statistics/profile-links";
import type { StatisticsService } from "../statistics/service";
import { createSharedService, sharedClient } from "../shared";
import { R6_LINK_UUID } from "./ids";
import { parsePiRequest, type PiResponse, type ProfileSearchResult } from "./pi-messages";

/** Bundled badge used when the player is unplaced or the rank lookup failed. */
const UNRANKED_ARTWORK = "imgs/ranks/v7-unranked.webp";

interface LinkRuntime {
	action: KeyAction<LinkSettings>;
	settings: NormalizedLinkSettings;
	lastImage: string | undefined;
	lastTitle: string | undefined;
}

export interface R6ProfileLinkActionOptions {
	client?: StatsApiClient;
	service?: StatisticsService;
}

/**
 * Opens the player's profile on a third-party stat site. The key shows the site's
 * icon and name; a press opens the URL in the default browser.
 */
@action({ UUID: R6_LINK_UUID })
export class R6ProfileLinkAction extends SingletonAction<LinkSettings> {
	private readonly client: StatsApiClient;
	private readonly service: StatisticsService;
	private readonly runtimes = new Map<string, LinkRuntime>();
	private globals: NormalizedGlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
	private globalsLoaded = false;

	constructor(options: R6ProfileLinkActionOptions = {}) {
		super();
		this.client = options.client ?? sharedClient;
		this.service = options.service ?? createSharedService();
	}

	override async onWillAppear(ev: WillAppearEvent<LinkSettings>): Promise<void> {
		if (!ev.action.isKey()) return;
		this.runtimes.set(ev.action.id, {
			action: ev.action,
			settings: normalizeLinkSettings(ev.payload.settings),
			lastImage: undefined,
			lastTitle: undefined,
		});
		try {
			await this.ensureGlobals();
		} catch {
			// Without global settings the key still renders the site icon.
		}
		await this.paint(ev.action.id);
	}

	override onWillDisappear(ev: WillDisappearEvent<LinkSettings>): void {
		this.runtimes.delete(ev.action.id);
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<LinkSettings>): Promise<void> {
		const runtime = this.runtimes.get(ev.action.id);
		if (!runtime) return;
		runtime.settings = normalizeLinkSettings(ev.payload.settings);
		runtime.lastImage = undefined;
		runtime.lastTitle = undefined;
		await this.paint(ev.action.id);
	}

	override async onKeyDown(ev: KeyDownEvent<LinkSettings>): Promise<void> {
		const runtime = this.runtimes.get(ev.action.id);
		const settings = runtime ? runtime.settings : normalizeLinkSettings(ev.payload.settings);
		const target = effectiveTarget(this.globals, runtime?.settings);
		const url = buildProfileUrl(settings.target, {
			profileId: target.profileId,
			profileName: target.profileName,
			platform: target.platform,
		});

		if (!url) {
			streamDeck.logger.info("Profile link pressed without a configured player.");
			await ev.action.showAlert();
			return;
		}

		try {
			await streamDeck.system.openUrl(url);
		} catch (error) {
			streamDeck.logger.warn(`Could not open the profile URL: ${error instanceof Error ? error.message : "unknown"}`);
			await ev.action.showAlert();
		}
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, LinkSettings>): Promise<void> {
		const request = parsePiRequest(ev.payload);
		if (!request) return;

		try {
			switch (request.event) {
				case "context": {
					const globals = await this.ensureGlobals(true);
					this.respond({
						event: "context",
						requestId: request.requestId,
						platform: globals.platform,
						profileId: globals.profileId ?? null,
						profileName: globals.profileName ?? null,
						refreshInterval: globals.refreshInterval,
						platforms: await this.loadPlatformOptions(),
						accentColor: globals.accentColor,
					});
					return;
				}

				case "search-profiles": {
					const results = await this.searchProfiles(request.username, request.platform);
					this.respond({ event: "profiles", requestId: request.requestId, results });
					return;
				}

				case "validate": {
					const globals = await this.ensureGlobals(true);
					const validation = await this.service.validateConfiguration(globals);
					this.respond({ event: "validation", requestId: request.requestId, ...validation });
					if (validation.status === "ok") await this.refreshAll();
					return;
				}

				case "refresh": {
					await this.paint(ev.action.id);
					return;
				}
			}
		} catch (error) {
			const kind = isStatsApiError(error) ? error.kind : "unknown";
			const message = isStatsApiError(error) ? error.message : "Unexpected error.";
			streamDeck.logger.warn(`Link property inspector request failed: ${message}`);
			this.respond({ event: "error", requestId: request.requestId, message, kind });
		}
	}

	/** Called by the plugin entry point when global settings change in the UI. */
	async onGlobalSettingsChanged(settings: GlobalSettings): Promise<void> {
		this.applyGlobals(settings);
		await this.refreshAll();
	}

	async refreshAll(): Promise<void> {
		await Promise.all([...this.runtimes.keys()].map((id) => this.paint(id)));
	}

	private async ensureGlobals(force = false): Promise<NormalizedGlobalSettings> {
		if (this.globalsLoaded && !force) return this.globals;
		const raw = await streamDeck.settings.getGlobalSettings<GlobalSettings>();
		this.applyGlobals(raw);
		return this.globals;
	}

	private applyGlobals(raw: GlobalSettings): void {
		this.globals = normalizeGlobalSettings(raw);
		this.globalsLoaded = true;
	}

	private async paint(id: string): Promise<void> {
		const runtime = this.runtimes.get(id);
		if (!runtime) return;
		const settings = runtime.settings;
		// The plugin owns the key title: it writes the site name on every repaint, so the
		// caption stays correct even when the site changes. The graphic is a PNG handed to
		// Stream Deck as the key image itself; bitmaps embedded inside an SVG are not
		// rendered, so the fallback SVG only carries the site name.
		let graphic: string | undefined;
		const target = effectiveTarget(this.globals, settings);
		if (target.profileId && settings.graphic === "avatar") {
			try {
				const profile = await this.service.getProfile(target.profileId);
				graphic = await fetchProfileAvatar(profile);
			} catch {
				// A missing picture falls back to the site icon below.
			}
		} else if (target.profileId && settings.graphic === "rank") {
			try {
				const rank = await this.service.getCurrentRank(target.profileId);
				graphic = bundledIconDataUri(rankIconRelativePath(rank.slug) ?? UNRANKED_ARTWORK);
			} catch {
				// A failed rank lookup shows the unranked badge rather than a blank key.
				graphic = bundledIconDataUri(UNRANKED_ARTWORK);
			}
		}

		const icon = graphic ?? bundledIconDataUri(LINK_SITES[settings.target].icon);
		const site = LINK_SITES[settings.target].short;
		const image = icon ?? toImageDataUrl(buildLinkSvg(buildLinkView(site)));

		try {
			if (image !== runtime.lastImage) {
				runtime.lastImage = image;
				await runtime.action.setImage(image);
			}
			if (runtime.lastTitle !== site) {
				runtime.lastTitle = site;
				await runtime.action.setTitle(site);
			}
		} catch (error) {
			streamDeck.logger.debug(`Could not update the link key: ${error instanceof Error ? error.message : "unknown"}`);
		}
	}

	private async searchProfiles(username: string, platform: string): Promise<ProfileSearchResult[]> {
		const profiles = await this.service.searchProfiles(username, platform);
		let ranks: Record<string, RankEntity> | undefined;
		try {
			ranks = (await this.service.getConfig()).ranks;
		} catch {
			// A missing config only costs the rank label in the search list.
		}
		return profiles.map((entry) => ({
			id: entry.profile.id,
			username: entry.profile.username,
			platform: entry.profile.platform,
			level: entry.profile.level,
			rank: rankDisplayName(ranks, entry.profile.ranked_season_record?.rank) ?? null,
		}));
	}

	private async loadPlatformOptions(): Promise<Array<{ slug: string; display: string }>> {
		try {
			const config = await this.service.getConfig();
			return Object.values(config.platforms).map((platform) => ({
				slug: platform.slug,
				display: platform.display,
			}));
		} catch {
			return [
				{ slug: "pc", display: "PC" },
				{ slug: "playstation", display: "PlayStation" },
				{ slug: "xbox", display: "Xbox" },
			];
		}
	}

	private respond(payload: PiResponse): void {
		void streamDeck.ui.sendToPropertyInspector(payload as unknown as JsonValue).catch(() => {
			// No property inspector is open; nothing to deliver.
		});
	}
}
