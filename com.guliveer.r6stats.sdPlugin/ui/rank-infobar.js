/* Property inspector for the R6 Rank (Infobar) action. Plain browser JavaScript: no build step. */
(function () {
	"use strict";

	const client = SDPIComponents.streamDeckClient;
	const U = window.PiUtils;

	const DEFAULTS = {
		backgroundColor: "#19191a",
		textColor: "#ffffff",
		accentColor: "#d9ba87",
		accentMode: "plugin",
		stats: ["kd"],
		kdPeriod: "season",
		winRatePeriod: "season",
		rpChangePeriod: "season",
		align: "left",
		titleOffsetX: 0,
		titleOffsetY: 0,
		globalAccent: "rank",
		refreshInterval: 0,
		playlist: "ranked",
		rotateSeconds: 5,
	};

	const MIN_ROTATE_SECONDS = 3;
	const MAX_ROTATE_SECONDS = 60;

	/** Every playlist filter the statistic keys offer, in the same order. */
	const PLAYLISTS = ["all", "ranked", "ranked-solo", "legend-division", "any-ranked", "quick-match", "unranked"];

	const STAT_CONTENTS = ["kd", "win-rate", "rp-change"];

	const PERIODS = ["6h", "12h", "24h", "today", "7d", "30d", "season"];

	const elements = {
		backgroundColor: U.el("backgroundColor"),
		resetBackground: U.el("resetBackground"),
		textColor: U.el("textColor"),
		resetText: U.el("resetText"),
		accentMode: U.el("accentMode"),
		accentColor: U.el("accentColor"),
		resetAccent: U.el("resetAccent"),
		showIcon: U.el("showIcon"),
		statKd: U.el("statKd"),
		statWinRate: U.el("statWinRate"),
		statRpChange: U.el("statRpChange"),
		kdPeriod: U.el("kdPeriod"),
		winRatePeriod: U.el("winRatePeriod"),
		rpChangePeriod: U.el("rpChangePeriod"),
		align: U.el("align"),
		titleOffsetX: U.el("titleOffsetX"),
		titleOffsetY: U.el("titleOffsetY"),
		resetOffset: U.el("resetOffset"),
		refreshInterval: U.el("refreshInterval"),
		playlist: U.el("playlist"),
		rotationSection: U.el("rotationSection"),
		rotateSeconds: U.el("rotateSeconds"),
		overridePlayer: U.el("overridePlayer"),
		overrideFields: U.el("overrideFields"),
		overridePlatform: U.el("overridePlatform"),
		overrideUsername: U.el("overrideUsername"),
		overrideSearch: U.el("overrideSearch"),
		overrideProfiles: U.el("overrideProfiles"),
		overrideState: U.el("overrideState"),
		platform: U.el("platform"),
		username: U.el("username"),
		search: U.el("search"),
		profiles: U.el("profiles"),
		profileState: U.el("profileState"),
		globalAccentMode: U.el("globalAccentMode"),
		globalAccentColor: U.el("globalAccentColor"),
		resetGlobalAccent: U.el("resetGlobalAccent"),
		animationMode: U.el("animationMode"),
		defaultRefresh: U.el("defaultRefresh"),
		saveSettings: U.el("saveSettings"),
		validate: U.el("validate"),
		status: U.el("status"),
	};

	let actionSettings = {};
	let globals = {};
	let pendingProfile = null;
	let pendingOverrideProfile = null;
	let searchSeq = 0;

	function setOverrideVisible(visible) {
		elements.overrideFields.hidden = !visible;
	}

	function statBoxes() {
		return [
			["kd", elements.statKd],
			["win-rate", elements.statWinRate],
			["rp-change", elements.statRpChange],
		];
	}

	function checkedStats() {
		return STAT_CONTENTS.filter((content) => {
			const entry = statBoxes().find(([value]) => value === content);
			return entry ? entry[1].checked : false;
		});
	}

	/** The rotation interval matters on Any Ranked and while two or more statistics cycle. */
	function applyRotationVisibility() {
		const rotating = elements.playlist.value === "any-ranked" || checkedStats().length >= 2;
		elements.rotationSection.hidden = !rotating;
		elements.rotateSeconds.disabled = !rotating;
	}

	/** Ticked statistics from the saved settings, with older line choices migrated. */
	function savedStats(settings) {
		if (Array.isArray(settings.stats)) {
			return STAT_CONTENTS.filter((content) => settings.stats.includes(content));
		}
		if (settings.line1 !== undefined || settings.line2 !== undefined) {
			const lines = [settings.line1, settings.line2];
			return STAT_CONTENTS.filter((content) => lines.includes(content));
		}
		return [...DEFAULTS.stats];
	}

	/** Period of one statistic: its own value, else the old single period, else the default. */
	function savedPeriod(value, fallback, legacyPeriod) {
		if (PERIODS.includes(value)) return value;
		if (legacyPeriod) return legacyPeriod;
		return fallback;
	}

	function applyActionSettings(settings) {
		actionSettings = settings || {};
		const accentMode = ["plugin", "tier", "custom"].includes(actionSettings.accentMode)
			? actionSettings.accentMode
			: DEFAULTS.accentMode;
		elements.backgroundColor.value = U.hexOr(actionSettings.backgroundColor, DEFAULTS.backgroundColor);
		elements.textColor.value = U.hexOr(actionSettings.textColor, DEFAULTS.textColor);
		elements.accentMode.value = accentMode;
		elements.accentColor.value = U.hexOr(actionSettings.accentColor, DEFAULTS.accentColor);
		elements.accentColor.disabled = accentMode !== "custom";
		elements.showIcon.checked = actionSettings.showIcon !== false;
		const stats = savedStats(actionSettings);
		const legacyPeriod = PERIODS.includes(actionSettings.period) ? actionSettings.period : null;
		elements.statKd.checked = stats.includes("kd");
		elements.statWinRate.checked = stats.includes("win-rate");
		elements.statRpChange.checked = stats.includes("rp-change");
		elements.kdPeriod.value = savedPeriod(actionSettings.kdPeriod, DEFAULTS.kdPeriod, legacyPeriod);
		elements.winRatePeriod.value = savedPeriod(actionSettings.winRatePeriod, DEFAULTS.winRatePeriod, legacyPeriod);
		elements.rpChangePeriod.value = savedPeriod(actionSettings.rpChangePeriod, DEFAULTS.rpChangePeriod, legacyPeriod);
		elements.align.value = ["left", "center", "right"].includes(actionSettings.align)
			? actionSettings.align
			: DEFAULTS.align;
		elements.titleOffsetX.value = String(Number(actionSettings.titleOffsetX) || 0);
		elements.titleOffsetY.value = String(Number(actionSettings.titleOffsetY) || 0);
		elements.refreshInterval.value = String(actionSettings.refreshInterval || 0);
		elements.playlist.value = PLAYLISTS.includes(actionSettings.playlist) ? actionSettings.playlist : DEFAULTS.playlist;
		elements.rotateSeconds.value = String(Number(actionSettings.rotateSeconds) || DEFAULTS.rotateSeconds);
		applyRotationVisibility();
		const override = actionSettings.overridePlayer === true;
		elements.overridePlayer.checked = override;
		setOverrideVisible(override);
		elements.overridePlatform.value = actionSettings.platform || "pc";
		elements.overrideState.textContent = override
			? actionSettings.profileName
				? `Showing ${actionSettings.profileName}.`
				: "Search for the player this info bar should show."
			: "Same player as the plugin default.";
	}

	function collectActionSettings() {
		const collected = Object.assign({}, actionSettings, {
			backgroundColor: elements.backgroundColor.value,
			textColor: elements.textColor.value,
			accentMode: elements.accentMode.value,
			accentColor: elements.accentColor.value,
			showIcon: elements.showIcon.checked,
			stats: checkedStats(),
			kdPeriod: elements.kdPeriod.value,
			winRatePeriod: elements.winRatePeriod.value,
			rpChangePeriod: elements.rpChangePeriod.value,
			align: elements.align.value,
			titleOffsetX: Number.parseInt(elements.titleOffsetX.value, 10) || 0,
			titleOffsetY: Number.parseInt(elements.titleOffsetY.value, 10) || 0,
			refreshInterval: Number.parseInt(elements.refreshInterval.value, 10) || 0,
			playlist: elements.playlist.value,
			rotateSeconds: Math.min(
				MAX_ROTATE_SECONDS,
				Math.max(MIN_ROTATE_SECONDS, Number.parseInt(elements.rotateSeconds.value, 10) || DEFAULTS.rotateSeconds),
			),
			overridePlayer: elements.overridePlayer.checked,
			platform: elements.overridePlatform.value || actionSettings.platform || "",
			profileId: actionSettings.profileId || "",
			profileName: actionSettings.profileName || "",
		});
		// The old per-line choices are replaced by `stats`; drop them from the saved settings.
		delete collected.line1;
		delete collected.line2;
		delete collected.period;
		return collected;
	}

	let saveTimer = null;
	function persist(immediate) {
		actionSettings = collectActionSettings();
		if (saveTimer) clearTimeout(saveTimer);
		const write = async () => {
			try {
				await client.setSettings(actionSettings);
			} catch {
				U.setStatus(elements.status, "Could not save the info bar settings.", "error");
			}
		};
		if (immediate) {
			void write();
		} else {
			saveTimer = setTimeout(() => {
				saveTimer = null;
				void write();
			}, 120);
		}
	}

	function applyGlobalSettings(settings) {
		globals = settings || {};
		elements.defaultRefresh.value = String(globals.refreshInterval || 300);
		U.renderPlatforms(elements.platform, globals.platforms || [], globals.platform || "pc");
		U.renderPlatforms(elements.overridePlatform, globals.platforms || [], actionSettings.platform || globals.platform);
		pendingProfile = globals.profileId
			? { id: globals.profileId, username: globals.profileName || globals.profileId }
			: null;
		elements.profileState.textContent = globals.profileName
			? `Showing ${globals.profileName}.`
			: "No player selected yet.";

		const accent = globals.accentColor === "rank" ? "rank" : "custom";
		elements.globalAccentMode.value = accent;
		elements.globalAccentColor.value = U.hexOr(globals.accentColor, DEFAULTS.accentColor);
		elements.globalAccentColor.disabled = accent !== "custom";
		elements.animationMode.value = ["subtle", "off"].includes(globals.animationMode) ? globals.animationMode : "full";
	}

	function sendToPlugin(payload) {
		return client.send("sendToPlugin", payload);
	}

	function requestValidation() {
		U.setStatus(elements.status, "Checking the profile…");
		return sendToPlugin({ event: "validate" });
	}

	function nextRequestId(prefix) {
		searchSeq += 1;
		return `${prefix}-${searchSeq}`;
	}

	async function runSearch(prefix, usernameInput, platformSelect) {
		const username = usernameInput.value.trim();
		if (!username) {
			U.setStatus(elements.status, "Enter an Ubisoft username to search for.", "warn");
			return;
		}
		const requestId = nextRequestId(prefix);
		usernameInput.dataset.requestId = requestId;
		U.setStatus(elements.status, "Searching Stats.CC…");
		await sendToPlugin({
			event: "search-profiles",
			requestId,
			username,
			platform: platformSelect.value || "pc",
		});
	}

	// Action settings: every change is persisted.
	for (const element of [
		elements.backgroundColor,
		elements.textColor,
		elements.accentMode,
		elements.accentColor,
		elements.showIcon,
		elements.statKd,
		elements.statWinRate,
		elements.statRpChange,
		elements.kdPeriod,
		elements.winRatePeriod,
		elements.rpChangePeriod,
		elements.align,
		elements.titleOffsetX,
		elements.titleOffsetY,
		elements.refreshInterval,
		elements.playlist,
		elements.rotateSeconds,
	]) {
		element.addEventListener("change", () => {
			if (element === elements.accentMode) {
				elements.accentColor.disabled = elements.accentMode.value !== "custom";
			}
			persist(true);
		});
		element.addEventListener("input", () => persist(false));
	}

	elements.playlist.addEventListener("change", applyRotationVisibility);
	for (const [, box] of statBoxes()) box.addEventListener("change", applyRotationVisibility);

	elements.resetBackground.addEventListener("click", () => {
		elements.backgroundColor.value = DEFAULTS.backgroundColor;
		persist(true);
	});
	elements.resetText.addEventListener("click", () => {
		elements.textColor.value = DEFAULTS.textColor;
		persist(true);
	});
	elements.resetAccent.addEventListener("click", () => {
		elements.accentMode.value = DEFAULTS.accentMode;
		elements.accentColor.value = DEFAULTS.accentColor;
		elements.accentColor.disabled = true;
		persist(true);
	});
	elements.resetOffset.addEventListener("click", () => {
		elements.titleOffsetX.value = "0";
		elements.titleOffsetY.value = "0";
		persist(true);
	});

	elements.overridePlayer.addEventListener("change", () => {
		setOverrideVisible(elements.overridePlayer.checked);
		persist(true);
	});

	elements.overrideSearch.addEventListener("click", () => {
		void runSearch("override", elements.overrideUsername, elements.overridePlatform);
	});
	elements.overrideUsername.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			elements.overrideSearch.click();
		}
	});
	elements.overrideProfiles.addEventListener("change", () => {
		const option = elements.overrideProfiles.selectedOptions[0];
		if (!option) return;
		actionSettings = Object.assign({}, actionSettings, {
			overridePlayer: true,
			profileId: option.value,
			profileName: option.dataset.username || option.textContent,
			platform: elements.overridePlatform.value || "pc",
		});
		elements.overrideState.textContent = `Showing ${actionSettings.profileName}.`;
		void client.setSettings(actionSettings).catch(() => {
			U.setStatus(elements.status, "Could not save the player override.", "error");
		});
	});

	elements.search.addEventListener("click", () => {
		void runSearch("global", elements.username, elements.platform);
	});
	elements.username.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			elements.search.click();
		}
	});
	elements.profiles.addEventListener("change", async () => {
		const option = elements.profiles.selectedOptions[0];
		if (!option) return;
		pendingProfile = { id: option.value, username: option.dataset.username || option.textContent };
		await U.writeGlobal(client, {
			profileId: pendingProfile.id,
			profileName: pendingProfile.username,
			platform: elements.platform.value || "pc",
		});
		elements.profileState.textContent = `Showing ${pendingProfile.username}.`;
		await requestValidation();
	});

	elements.globalAccentMode.addEventListener("change", async () => {
		const custom = elements.globalAccentMode.value === "custom";
		elements.globalAccentColor.disabled = !custom;
		await U.writeGlobal(client, { accentColor: custom ? elements.globalAccentColor.value : "rank" });
	});
	elements.globalAccentColor.addEventListener("change", () => {
		if (elements.globalAccentMode.value !== "custom") return;
		void U.writeGlobal(client, { accentColor: elements.globalAccentColor.value });
	});
	elements.resetGlobalAccent.addEventListener("click", async () => {
		elements.globalAccentMode.value = "rank";
		elements.globalAccentColor.disabled = true;
		await U.writeGlobal(client, { accentColor: "rank" });
	});

	elements.saveSettings.addEventListener("click", async () => {
		const refresh = Number.parseInt(elements.defaultRefresh.value, 10);
		if (!Number.isFinite(refresh) || refresh < 60 || refresh > 3600) {
			U.setStatus(elements.status, "Default refresh must be between 60 and 3600 seconds.", "error");
			return;
		}
		const patch = {
			platform: elements.platform.value || "pc",
			refreshInterval: refresh,
			animationMode: elements.animationMode.value,
		};
		if (pendingProfile) {
			patch.profileId = pendingProfile.id;
			patch.profileName = pendingProfile.username;
		}
		await U.writeGlobal(client, patch);
		U.setStatus(elements.status, "Settings saved.", "ok");
		await sendToPlugin({ event: "context" });
	});

	elements.validate.addEventListener("click", () => {
		void requestValidation();
	});

	client.sendToPropertyInspector.subscribe((event) => {
		const payload = event && event.payload ? event.payload : {};
		switch (payload.event) {
			case "context":
				applyGlobalSettings(payload);
				break;
			case "profiles": {
				const target = payload.requestId && String(payload.requestId).startsWith("override-") ? "override" : "global";
				const found =
					target === "override"
						? U.renderProfiles(elements.overrideProfiles, payload.results)
						: U.renderProfiles(elements.profiles, payload.results);
				if (!found) {
					U.setStatus(elements.status, "No profiles matched that username.", "warn");
				} else {
					U.setStatus(
						elements.status,
						`${payload.results.length} profile${payload.results.length === 1 ? "" : "s"} found. Select the right one.`,
					);
				}
				if (target === "override") {
					elements.overrideState.textContent = "Select the player from the list above.";
				}
				break;
			}
			case "validation":
				U.setStatus(elements.status, payload.message || "Validation finished.", U.toneForValidation(payload.status));
				if (payload.status === "ok" && payload.profile) {
					pendingProfile = { id: payload.profile.id, username: payload.profile.username };
					elements.profileState.textContent = `Showing ${payload.profile.username}.`;
				}
				break;
			case "error":
				U.setStatus(elements.status, payload.message || "Something went wrong.", "error");
				break;
			default:
				break;
		}
	});

	client.didReceiveSettings.subscribe((event) => {
		const settings = event && event.payload ? event.payload.settings : {};
		applyActionSettings(settings);
	});

	void (async function initialise() {
		try {
			await client.getConnectionInfo();
		} catch {
			// Registration failure is reported by Stream Deck itself.
		}
		try {
			const payload = await client.getSettings();
			applyActionSettings(payload && payload.settings ? payload.settings : {});
		} catch {
			applyActionSettings({});
		}
		await sendToPlugin({ event: "context" });
	})();
})();
