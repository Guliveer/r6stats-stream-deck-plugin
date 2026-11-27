/* Property inspector for the R6 Rank (Infobar) action. Plain browser JavaScript: no build step. */
(function () {
	"use strict";

	const client = SDPIComponents.streamDeckClient;
	const U = window.PiUtils;

	const MATCH_FIELDS = [
		["result", "Result"],
		["score", "Match score"],
		["kda", "Kills / deaths / assists"],
		["kd", "K/D ratio"],
		["kills", "Kills"],
		["deaths", "Deaths"],
		["assists", "Assists"],
		["hs", "Headshots"],
		["rp", "RP change"],
		["map", "Map"],
		["mode", "Mode"],
	];

	const DEFAULTS = {
		backgroundColor: "#10141b",
		textColor: "#f5f7fa",
		accentColor: "#e4b33f",
		accentMode: "plugin",
		align: "left",
		titleOffsetX: 0,
		titleOffsetY: 0,
		matchPlaylist: "all",
		matchCycleSeconds: 6,
		matchFields: ["kda", "rp", "score"],
		globalAccent: "rank",
		refreshInterval: 0,
	};

	const elements = {
		backgroundColor: U.el("backgroundColor"),
		resetBackground: U.el("resetBackground"),
		textColor: U.el("textColor"),
		resetText: U.el("resetText"),
		accentMode: U.el("accentMode"),
		accentColor: U.el("accentColor"),
		resetAccent: U.el("resetAccent"),
		label: U.el("label"),
		showIcon: U.el("showIcon"),
		showRp: U.el("showRp"),
		align: U.el("align"),
		titleOffsetX: U.el("titleOffsetX"),
		titleOffsetY: U.el("titleOffsetY"),
		resetOffset: U.el("resetOffset"),
		refreshInterval: U.el("refreshInterval"),
		matchEnabled: U.el("matchEnabled"),
		matchPlaylist: U.el("matchPlaylist"),
		matchFields: U.el("matchFields"),
		matchCycle: U.el("matchCycle"),
		matchCycleSeconds: U.el("matchCycleSeconds"),
		matchCycleSecondsField: U.el("matchCycleSecondsField"),
		matchOptions: U.el("matchOptions"),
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

	/** Checkbox list for the last-match fields. */
	const fieldInputs = new Map();
	const fieldWrappers = new Map();
	function buildFieldList() {
		elements.matchFields.replaceChildren();
		for (const [value, label] of MATCH_FIELDS) {
			const wrapper = document.createElement("label");
			wrapper.className = "pi-check";
			const input = document.createElement("input");
			input.type = "checkbox";
			input.value = value;
			input.addEventListener("change", () => void persist());
			const span = document.createElement("span");
			span.textContent = label;
			wrapper.append(input, span);
			elements.matchFields.append(wrapper);
			fieldInputs.set(value, input);
			fieldWrappers.set(value, wrapper);
		}
	}

	function readFields() {
		const selected = [];
		for (const [value, input] of fieldInputs) {
			if (input.checked) selected.push(value);
		}
		return selected;
	}

	function applyFields(fields) {
		const wanted = Array.isArray(fields) && fields.length > 0 ? fields : DEFAULTS.matchFields;
		for (const [value, input] of fieldInputs) {
			input.checked = wanted.includes(value);
		}
	}

	function setOverrideVisible(visible) {
		elements.overrideFields.hidden = !visible;
	}

	/** Last-match controls only make sense while the second field is enabled. */
	function setMatchEnabled(enabled) {
		elements.matchOptions.hidden = !enabled;
		elements.matchPlaylist.disabled = !enabled;
		elements.matchCycle.disabled = !enabled;
		elements.matchFields.dataset.disabled = enabled ? "false" : "true";
		for (const input of fieldInputs.values()) input.disabled = !enabled;
		setMatchEnabledForCycle();
	}

	/** RP change only exists on ranked sessions, so it is hidden for unranked queues. */
	function updateFieldSupport() {
		const allowed = elements.matchPlaylist.value === "all" || elements.matchPlaylist.value === "ranked";
		const wrapper = fieldWrappers.get("rp");
		const input = fieldInputs.get("rp");
		if (wrapper) wrapper.hidden = !allowed;
		if (!allowed && input && input.checked) {
			input.checked = false;
			return true;
		}
		return false;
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
		elements.label.value = actionSettings.label || "";
		elements.showIcon.checked = actionSettings.showIcon !== false;
		elements.showRp.checked = actionSettings.showRp !== false;
		elements.align.value = ["left", "center", "right"].includes(actionSettings.align)
			? actionSettings.align
			: DEFAULTS.align;
		elements.titleOffsetX.value = String(Number(actionSettings.titleOffsetX) || 0);
		elements.titleOffsetY.value = String(Number(actionSettings.titleOffsetY) || 0);
		elements.refreshInterval.value = String(actionSettings.refreshInterval || 0);
		elements.matchEnabled.checked = actionSettings.matchEnabled === true;
		elements.matchPlaylist.value = ["all", "ranked", "quick-match", "unranked"].includes(actionSettings.matchPlaylist)
			? actionSettings.matchPlaylist
			: DEFAULTS.matchPlaylist;
		elements.matchCycle.checked = actionSettings.matchCycle === true;
		elements.matchCycleSeconds.value = String(Number(actionSettings.matchCycleSeconds) || DEFAULTS.matchCycleSeconds);
		applyFields(actionSettings.matchFields);
		setMatchEnabled(elements.matchEnabled.checked);
		if (updateFieldSupport()) persist(true);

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

	function setMatchEnabledForCycle() {
		const disabled = !elements.matchEnabled.checked || !elements.matchCycle.checked;
		elements.matchCycleSeconds.disabled = disabled;
		elements.matchCycleSecondsField.hidden = disabled;
	}

	function collectActionSettings() {
		return Object.assign({}, actionSettings, {
			backgroundColor: elements.backgroundColor.value,
			textColor: elements.textColor.value,
			accentMode: elements.accentMode.value,
			accentColor: elements.accentColor.value,
			label: elements.label.value.trim(),
			showIcon: elements.showIcon.checked,
			showRp: elements.showRp.checked,
			align: elements.align.value,
			titleOffsetX: Number.parseInt(elements.titleOffsetX.value, 10) || 0,
			titleOffsetY: Number.parseInt(elements.titleOffsetY.value, 10) || 0,
			refreshInterval: Number.parseInt(elements.refreshInterval.value, 10) || 0,
			matchEnabled: elements.matchEnabled.checked,
			matchPlaylist: elements.matchPlaylist.value,
			matchFields: readFields(),
			matchCycle: elements.matchCycle.checked,
			matchCycleSeconds: Number.parseInt(elements.matchCycleSeconds.value, 10) || DEFAULTS.matchCycleSeconds,
			overridePlayer: elements.overridePlayer.checked,
			platform: elements.overridePlatform.value || actionSettings.platform || "",
			profileId: actionSettings.profileId || "",
			profileName: actionSettings.profileName || "",
		});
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
		elements.label,
		elements.showIcon,
		elements.showRp,
		elements.align,
		elements.titleOffsetX,
		elements.titleOffsetY,
		elements.refreshInterval,
		elements.matchEnabled,
		elements.matchPlaylist,
		elements.matchCycle,
		elements.matchCycleSeconds,
	]) {
		element.addEventListener("change", () => {
			if (element === elements.accentMode) {
				elements.accentColor.disabled = elements.accentMode.value !== "custom";
			}
			if (element === elements.matchEnabled) {
				setMatchEnabled(elements.matchEnabled.checked);
			}
			if (element === elements.matchCycle) {
				setMatchEnabledForCycle();
			}
			if (element === elements.matchPlaylist) {
				updateFieldSupport();
			}
			persist(true);
		});
		element.addEventListener("input", () => persist(false));
	}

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
		buildFieldList();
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
