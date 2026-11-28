/* Property inspector for the R6 Profile Link action. Plain browser JavaScript: no build step. */
(function () {
	"use strict";

	const client = SDPIComponents.streamDeckClient;

	const elements = {
		target: document.getElementById("target"),
		targetHint: document.getElementById("targetHint"),
		graphic: document.getElementById("graphic"),
		platform: document.getElementById("platform"),
		username: document.getElementById("username"),
		search: document.getElementById("search"),
		profiles: document.getElementById("profiles"),
		profileState: document.getElementById("profileState"),
		defaultRefresh: document.getElementById("defaultRefresh"),
		animationMode: document.getElementById("animationMode"),
		saveSettings: document.getElementById("saveSettings"),
		validate: document.getElementById("validate"),
		status: document.getElementById("status"),
	};

	let actionSettings = {};
	let pendingProfile = null;
	let searchRequestId = 0;

	function setStatus(message, tone) {
		elements.status.textContent = message || "";
		if (tone) {
			elements.status.setAttribute("data-tone", tone);
		} else {
			elements.status.removeAttribute("data-tone");
		}
	}

	function toneForValidation(status) {
		if (status === "ok") return "ok";
		if (status === "rate-limited" || status === "invalid-settings") return "warn";
		return "error";
	}

	function applyActionSettings(settings) {
		actionSettings = settings || {};
		const target = ["statscc", "tracker"].includes(actionSettings.target) ? actionSettings.target : "statscc";
		elements.target.value = target;
		elements.graphic.value = ["avatar", "rank"].includes(actionSettings.graphic) ? actionSettings.graphic : "site";
	}

	async function persistActionSettings() {
		actionSettings = Object.assign({}, actionSettings, {
			target: elements.target.value,
			graphic: elements.graphic.value,
		});
		try {
			await client.setSettings(actionSettings);
		} catch {
			setStatus("Could not save the button settings.", "error");
		}
	}

	async function readGlobalSettings() {
		try {
			return (await client.getGlobalSettings()) || {};
		} catch {
			return {};
		}
	}

	async function writeGlobalSettings(patch) {
		const current = await readGlobalSettings();
		await client.setGlobalSettings(Object.assign({}, current, patch));
		return Object.assign({}, current, patch);
	}

	function renderPlatforms(platforms, selected) {
		elements.platform.replaceChildren();
		const seen = new Set();
		for (const platform of platforms) {
			if (!platform || !platform.slug || seen.has(platform.slug)) continue;
			seen.add(platform.slug);
			const option = document.createElement("option");
			option.value = platform.slug;
			option.textContent = platform.display || platform.slug;
			elements.platform.append(option);
		}
		elements.platform.value = seen.has(selected) ? selected : seen.has("pc") ? "pc" : selected;
	}

	function renderProfileState(profileName) {
		elements.profileState.textContent = profileName ? `Showing ${profileName}.` : "No player selected yet.";
	}

	function applyContext(context) {
		renderPlatforms(context.platforms || [], context.platform || "pc");
		elements.defaultRefresh.value = String(context.refreshInterval || 300);
		elements.animationMode.value = ["subtle", "off"].includes(context.animationMode) ? context.animationMode : "full";
		pendingProfile = context.profileId
			? { id: context.profileId, username: context.profileName || context.profileId }
			: null;
		renderProfileState(context.profileName);
		renderTargetHint();
	}

	function sendToPlugin(payload) {
		return client.send("sendToPlugin", payload);
	}

	function requestValidation() {
		setStatus("Checking the profile…");
		return sendToPlugin({ event: "validate" });
	}

	function renderProfiles(results) {
		elements.profiles.replaceChildren();
		if (!results || results.length === 0) {
			elements.profiles.hidden = true;
			setStatus("No profiles matched that username.", "warn");
			return;
		}
		for (const result of results) {
			const option = document.createElement("option");
			option.value = result.id;
			const rank = result.rank ? ` · ${result.rank}` : "";
			option.textContent = `${result.username} (${result.platform}, lvl ${result.level})${rank}`;
			elements.profiles.append(option);
			option.dataset.username = result.username;
		}
		elements.profiles.hidden = false;
		setStatus(`${results.length} profile${results.length === 1 ? "" : "s"} found. Select the right one.`);
	}

	async function selectProfile() {
		const option = elements.profiles.selectedOptions[0];
		if (!option) return;
		const profileId = option.value;
		const profileName = option.dataset.username || option.textContent;
		pendingProfile = { id: profileId, username: profileName };
		await writeGlobalSettings({ profileId: profileId, profileName: profileName });
		renderProfileState(profileName);
		await requestValidation();
	}

	const TARGET_HINTS = {
		statscc: "Opens the player profile on Stats.CC.",
		tracker: "Opens the player profile on Tracker Network.",
	};

	function renderTargetHint() {
		elements.targetHint.textContent = TARGET_HINTS[elements.target.value] || TARGET_HINTS.statscc;
	}

	elements.target.addEventListener("change", () => {
		renderTargetHint();
		void persistActionSettings();
	});
	elements.graphic.addEventListener("change", () => void persistActionSettings());

	elements.search.addEventListener("click", async () => {
		const username = elements.username.value.trim();
		if (!username) {
			setStatus("Enter an Ubisoft username to search for.", "warn");
			return;
		}
		searchRequestId += 1;
		elements.search.disabled = true;
		setStatus("Searching Stats.CC…");
		try {
			await sendToPlugin({
				event: "search-profiles",
				requestId: String(searchRequestId),
				username: username,
				platform: elements.platform.value || "pc",
			});
		} finally {
			elements.search.disabled = false;
		}
	});

	elements.username.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			elements.search.click();
		}
	});

	elements.profiles.addEventListener("change", () => {
		void selectProfile();
	});

	elements.saveSettings.addEventListener("click", async () => {
		const refresh = Number.parseInt(elements.defaultRefresh.value, 10);
		if (!Number.isFinite(refresh) || refresh < 60 || refresh > 3600) {
			setStatus("Default refresh must be between 60 and 3600 seconds.", "error");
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
		await writeGlobalSettings(patch);
		setStatus("Settings saved.", "ok");
		await sendToPlugin({ event: "context" });
	});

	elements.validate.addEventListener("click", () => {
		void requestValidation();
	});

	client.sendToPropertyInspector.subscribe((event) => {
		const payload = event && event.payload ? event.payload : {};
		switch (payload.event) {
			case "context":
				applyContext(payload);
				break;
			case "profiles":
				renderProfiles(payload.results);
				break;
			case "validation":
				setStatus(payload.message || "Validation finished.", toneForValidation(payload.status));
				if (payload.status === "ok" && payload.profile) {
					pendingProfile = { id: payload.profile.id, username: payload.profile.username };
					renderProfileState(payload.profile.username);
				}
				break;
			case "error":
				setStatus(payload.message || "Something went wrong.", "error");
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

/* Plugin-wide accent and the per-key player override (shared helpers). */
(function () {
	"use strict";
	const client = SDPIComponents.streamDeckClient;
	const mode = document.getElementById("globalAccentMode");
	const color = document.getElementById("globalAccentColor");
	const reset = document.getElementById("resetGlobalAccent");
	const DEFAULTS = "#e4b33f";

	function apply(value) {
		const custom = typeof value === "string" && value !== "rank" && /^#[0-9a-f]{6}$/i.test(value);
		mode.value = custom ? "custom" : "rank";
		color.value = custom ? value : DEFAULTS;
		color.disabled = !custom;
	}

	mode.addEventListener("change", async () => {
		const custom = mode.value === "custom";
		color.disabled = !custom;
		await window.PiUtils.writeGlobal(client, { accentColor: custom ? color.value : "rank" });
	});
	color.addEventListener("change", () => {
		if (mode.value === "custom") void window.PiUtils.writeGlobal(client, { accentColor: color.value });
	});
	reset.addEventListener("click", async () => {
		apply("rank");
		await window.PiUtils.writeGlobal(client, { accentColor: "rank" });
	});
	client.sendToPropertyInspector.subscribe((event) => {
		const payload = event && event.payload;
		if (payload && payload.event === "context") apply(payload.accentColor);
	});
	window.PiPlayerOverride.init(client);
})();
