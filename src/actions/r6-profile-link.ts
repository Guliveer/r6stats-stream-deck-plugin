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
import { fetchProfileAvatar } from "../api/avatar";
import { bundledIconDataUri } from "../render/bundled-icons";
import { toImageDataUrl } from "../render/key-image";
import { buildLinkSvg, buildLinkView } from "../render/link-image";
import { normalizeLinkSettings } from "../settings/link-settings";
import type { LinkSettings, NormalizedLinkSettings } from "../settings/link-settings";
import { effectiveTarget, normalizeGlobalSettings } from "../settings/normalize";
import { DEFAULT_GLOBAL_SETTINGS, type GlobalSettings, type NormalizedGlobalSettings } from "../settings/types";
import { rankIconRelativePath } from "../statistics/ranks";
import { buildProfileUrl, LINK_SITES } from "../statistics/profile-links";
import type { StatisticsService } from "../statistics/service";
import { createSharedService, sharedClient } from "../shared";
import { R6_LINK_UUID } from "./ids";
import { handleCommonPiRequest, respondPiError, respondToInspector } from "./pi-common";
import { parsePiRequest } from "./pi-messages";

/** Bundled badge used when the player is unplaced or the rank lookup failed. */
const UNRANKED_ARTWORK = "imgs/ranks/v7-unranked.webp";

interface LinkRuntime {
	action: KeyAction<LinkSettings>;
	settings: NormalizedLinkSettings;
	lastImage: string | undefined;
	lastTitle: string | undefined;
	/** Set when the key disappeared; a late avatar download must not paint it. */
	disposed?: boolean;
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
		const runtime = this.runtimes.get(ev.action.id);
		if (runtime) runtime.disposed = true;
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
			const handled = await handleCommonPiRequest(request, {
				service: this.service,
				client: this.client,
				globals: () => this.globals,
				reloadGlobals: () => this.ensureGlobals(true),
				applyGlobals: (raw) => this.applyGlobals(raw),
				refreshAll: () => this.refreshAll(),
				respond: respondToInspector,
			});
			if (handled) return;
			if (request.event === "refresh") await this.paint(ev.action.id);
		} catch (error) {
			respondPiError(request, error, "Profile link");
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
		if (!runtime || runtime.disposed) return;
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
				if (runtime.disposed) return;
				graphic = await fetchProfileAvatar(profile);
				if (runtime.disposed) return;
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

		if (runtime.disposed) return;
		try {
			if (image !== runtime.lastImage) {
				await runtime.action.setImage(image);
				runtime.lastImage = image;
			}
			if (runtime.lastTitle !== site) {
				await runtime.action.setTitle(site);
				runtime.lastTitle = site;
			}
		} catch (error) {
			streamDeck.logger.debug(`Could not update the link key: ${error instanceof Error ? error.message : "unknown"}`);
		}
	}
}
