/* Property inspector for the R6 Statistic action. Plain browser JavaScript: no build step. */
(function () {
	"use strict";

	const client = SDPIComponents.streamDeckClient;

	/** Statistics the gauge ring can draw: every statistic that is a single number. */
	const GAUGE_METRICS = ["kd", "rp-change", "win-rate", "kills", "deaths", "kpm", "matches", "headshot-percentage"];
	/** Statistics painted from the season record: no period or display style; the playlist picks the board. */
	const RANK_METRICS = ["rank", "peak-rank"];
	/** The same season records as numbers: no period, but the display style still applies. */
	const RP_METRICS = ["current-rp", "peak-rp"];
	/** Most played operator per side: season-only like the rank records. */
	const OPERATOR_METRICS = ["attack-operator", "defense-operator"];
	/** Labels and documented order of the statistics the "next statistic" step walks. */
	const METRIC_NAMES = {
		kd: "K/D ratio",
		"rp-change": "RP change",
		wl: "Wins / losses",
		streak: "W/L streak",
		"win-rate": "Win rate",
		kills: "Kills",
		deaths: "Deaths",
		kpm: "Kills per match (KPM)",
		matches: "Matches played",
		"headshot-percentage": "Headshot %",
		rank: "Current rank",
		"peak-rank": "Peak rank",
		"current-rp": "Current RP",
		"peak-rp": "Peak RP",
		"attack-operator": "Most played attacker",
		"defense-operator": "Most played defender",
	};
	const METRIC_IDS = Object.keys(METRIC_NAMES);
	/** Bounds of the per-key rotation interval while Any Ranked is selected. */
	const MIN_ROTATE_SECONDS = 3;
	const MAX_ROTATE_SECONDS = 60;
	const DEFAULT_ROTATE_SECONDS = 5;

	const elements = {
		backgroundColor: document.getElementById("backgroundColor"),
		resetBackground: document.getElementById("resetBackground"),
		backgroundState: document.getElementById("backgroundState"),
		platform: document.getElementById("platform"),
		username: document.getElementById("username"),
		search: document.getElementById("search"),
		profiles: document.getElementById("profiles"),
		profileState: document.getElementById("profileState"),
		refreshInterval: document.getElementById("refreshInterval"),
		animationMode: document.getElementById("animationMode"),
		saveSettings: document.getElementById("saveSettings"),
		validate: document.getElementById("validate"),
		status: document.getElementById("status"),
		pressAction: document.getElementById("pressAction"),
		displayStyle: document.getElementById("displayStyle"),
		rankDisplay: document.getElementById("rankDisplay"),
		periodItem: document.getElementById("periodItem"),
		playlistItem: document.getElementById("playlistItem"),
		rotationSection: document.getElementById("rotationSection"),
		rotateSeconds: document.getElementById("rotateSeconds"),
		displayItem: document.getElementById("displayItem"),
		rankDisplayItem: document.getElementById("rankDisplayItem"),
		displayGaugeOption: document.getElementById("displayGaugeOption"),
		rankNote: document.getElementById("rankNote"),
		operatorNote: document.getElementById("operatorNote"),
		pressPeriodOption: document.getElementById("pressPeriodOption"),
		pressPlaylistOption: document.getElementById("pressPlaylistOption"),
		pressDisplayOption: document.getElementById("pressDisplayOption"),
		metricOrderSection: document.getElementById("metricOrderSection"),
		metricOrderList: document.getElementById("metricOrderList"),
		gaugeSection: document.getElementById("gaugeSection"),
		gaugeBounds: document.getElementById("gaugeBounds"),
		gaugeMin: document.getElementById("gaugeMin"),
		gaugeMax: document.getElementById("gaugeMax"),
	};

	/** Pending profile selection, persisted when the user picks a search result. */
	let pendingProfile = null;
	let searchRequestId = 0;
	/** Last settings read from Stream Deck, used when writing the background colour. */
	let currentSettings = {};
	let settingsWriteQueue = Promise.resolve();
	let globalSettingsWriteQueue = Promise.resolve();

	function persistSettings(value) {
		const snapshot = {
			...value,
			...(Array.isArray(value.metricOrder) ? { metricOrder: [...value.metricOrder] } : {}),
		};
		settingsWriteQueue = settingsWriteQueue.catch(() => {}).then(() => client.setSettings(snapshot));
		return settingsWriteQueue;
	}
	/** Statistic order currently painted in the inspector. */
	let metricOrder = [...METRIC_IDS];

	function normalizeMetricOrder(value) {
		const selected = Array.isArray(value) ? value.filter((entry) => METRIC_IDS.includes(entry)) : [];
		return [...new Set([...selected, ...METRIC_IDS])];
	}

	function orderButton(label, title, disabled, onClick) {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "pi-button pi-button--tiny";
		button.textContent = label;
		button.title = title;
		button.setAttribute("aria-label", title);
		button.disabled = disabled;
		button.addEventListener("click", onClick);
		return button;
	}

	/** The list follows the saved order; arrows rewrite it immediately. */
	function renderMetricOrder() {
		elements.metricOrderList.replaceChildren();
		metricOrder.forEach((metric, index) => {
			const row = document.createElement("div");
			row.className = "pi-order-item";
			const name = document.createElement("span");
			name.textContent = METRIC_NAMES[metric] || metric;
			row.append(
				name,
				orderButton("↑", "Move up", index === 0, () => moveMetric(index, -1)),
				orderButton("↓", "Move down", index === metricOrder.length - 1, () => moveMetric(index, 1)),
			);
			elements.metricOrderList.append(row);
		});
	}

	function moveMetric(index, delta) {
		const target = index + delta;
		if (target < 0 || target >= metricOrder.length) return;
		const next = [...metricOrder];
		[next[index], next[target]] = [next[target], next[index]];
		metricOrder = next;
		currentSettings = Object.assign({}, currentSettings, { metricOrder: next });
		renderMetricOrder();
		void persistSettings(currentSettings).catch(() => setStatus("Could not save the statistic order.", "error"));
	}

	function applyMetricOrder(settings) {
		metricOrder = normalizeMetricOrder(settings.metricOrder);
		renderMetricOrder();
		const fields = Array.isArray(settings.cycleFields) ? settings.cycleFields : [];
		elements.metricOrderSection.hidden = !(settings.pressCycle === true && fields[0] === "metric");
	}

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

	async function readGlobalSettings() {
		try {
			return (await client.getGlobalSettings()) || {};
		} catch {
			return {};
		}
	}

	async function writeGlobalSettings(patch) {
		const write = globalSettingsWriteQueue
			.catch(() => {})
			.then(async () => {
				const current = await readGlobalSettings();
				const next = Object.assign({}, current, patch);
				await client.setGlobalSettings(next);
				return next;
			});
		globalSettingsWriteQueue = write;
		return write;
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

	async function applyContext(context) {
		renderPlatforms(context.platforms || [], context.platform || "pc");
		elements.refreshInterval.value = String(context.refreshInterval || 300);
		elements.animationMode.value = ["subtle", "off"].includes(context.animationMode) ? context.animationMode : "full";
		pendingProfile = context.profileId
			? { id: context.profileId, username: context.profileName || context.profileId }
			: null;
		renderProfileState(context.profileName);
	}

	function applyBackground(value) {
		const custom = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
		elements.backgroundColor.value = custom ? value : "#232324";
		elements.backgroundState.textContent = custom ? "Custom background." : "Default dark background.";
	}

	async function saveBackground(value) {
		currentSettings = Object.assign({}, currentSettings, { backgroundColor: value });
		try {
			await persistSettings(currentSettings);
		} catch {
			setStatus("Could not save the background colour.", "error");
			return;
		}
		applyBackground(value);
	}

	/** One press action at a time: nothing, or the next value of one setting. */
	function applyPressAction() {
		const field = Array.isArray(currentSettings.cycleFields) ? currentSettings.cycleFields[0] : undefined;
		const metric = typeof currentSettings.metric === "string" ? currentSettings.metric : "kd";
		const fixedFace = RANK_METRICS.includes(metric) || OPERATOR_METRICS.includes(metric);
		const usable = fixedFace ? ["refresh", "metric", "playlist"] : null;
		const value = currentSettings.pressCycle === true && typeof field === "string" ? field : "refresh";
		elements.pressAction.value = usable && !usable.includes(value) ? "refresh" : value;
	}

	async function saveActionSettings(patch) {
		currentSettings = Object.assign({}, currentSettings, patch);
		try {
			await persistSettings(currentSettings);
		} catch {
			setStatus("Could not save the key settings.", "error");
			return;
		}
		applyPressAction();
		applyMetricOrder(currentSettings);
	}

	/**
	 * Hides controls the selected statistic cannot use: rank and operator keys pick
	 * their text on the Display menu instead of a layout, and only a few statistics
	 * can be drawn as a gauge ring. The playlist stays visible because it selects
	 * the Ranked Flex or Solo/Duo board.
	 */
	function applySupport(settings) {
		const metric = typeof settings.metric === "string" ? settings.metric : "kd";
		const rank = RANK_METRICS.includes(metric);
		const operator = OPERATOR_METRICS.includes(metric);
		const seasonOnly = rank || RP_METRICS.includes(metric) || operator;
		const gaugeMetric = GAUGE_METRICS.includes(metric);
		const fixedFace = rank || operator;
		elements.periodItem.hidden = seasonOnly;
		// Operator keys always cycle their statistics; other statistics rotate on Any Ranked.
		const rotating = settings.playlist === "any-ranked" || operator;
		elements.rotationSection.hidden = !rotating;
		elements.rotateSeconds.disabled = !rotating;
		const seconds = Number(settings.rotateSeconds);
		elements.rotateSeconds.value = String(Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_ROTATE_SECONDS);
		elements.displayItem.hidden = fixedFace;
		elements.rankDisplayItem.hidden = !rank;
		elements.rankNote.hidden = !rank;
		elements.operatorNote.hidden = !operator;
		elements.displayGaugeOption.hidden = !gaugeMetric;
		elements.displayGaugeOption.disabled = !gaugeMetric;
		elements.pressPeriodOption.hidden = seasonOnly;
		elements.pressDisplayOption.hidden = fixedFace;

		const field = Array.isArray(settings.cycleFields) ? settings.cycleFields[0] : undefined;
		const unsupportedPress = fixedFace && settings.pressCycle === true && ["period", "displayStyle"].includes(field);
		if (unsupportedPress) void saveActionSettings({ pressCycle: false, cycleFields: [] });
	}

	/** Rank keys choose the icon-only, rank name, RP or both on the Display menu. */
	function applyRankDisplay(settings) {
		const value = typeof settings.rankDisplay === "string" ? settings.rankDisplay : "both";
		elements.rankDisplay.value = ["badge", "both", "rank", "rp"].includes(value) ? value : "both";
	}

	/** The gauge section only appears where the key can actually draw a ring. */
	function applyGauge(settings) {
		const metric = typeof settings.metric === "string" ? settings.metric : "kd";
		let style = typeof settings.displayStyle === "string" ? settings.displayStyle : "label-value";
		const custom = settings.gaugeRange === "manual";
		applySupport(settings);

		// A gauge saved for a statistic that cannot draw one falls back to the plain layout.
		if (style === "gauge" && !GAUGE_METRICS.includes(metric)) {
			style = "label-value";
			if (settings.displayStyle !== "label-value") {
				currentSettings = Object.assign({}, settings, { displayStyle: "label-value" });
				void persistSettings(currentSettings).catch(() => setStatus("Could not save the display style.", "error"));
			}
		}
		elements.displayStyle.value = style;
		applyRankDisplay(settings);
		const applicable = style === "gauge" && GAUGE_METRICS.includes(metric);
		elements.gaugeSection.hidden = !applicable;
		elements.gaugeBounds.hidden = !applicable || !custom;
		elements.gaugeMin.disabled = !applicable || !custom;
		elements.gaugeMax.disabled = !applicable || !custom;

		const min = Number(settings.gaugeMin);
		const max = Number(settings.gaugeMax);
		elements.gaugeMin.value =
			settings.gaugeMin === null || settings.gaugeMin === undefined || !Number.isFinite(min) ? "" : String(min);
		elements.gaugeMax.value =
			settings.gaugeMax === null || settings.gaugeMax === undefined || !Number.isFinite(max) ? "" : String(max);
		applyMetricOrder(settings);
	}

	/** Writes one gauge bound, re-reading settings so other controls are not reverted. */
	async function saveGaugeBound(key, raw) {
		const parsed = raw.trim() === "" ? null : Number(raw);
		const value = parsed !== null && Number.isFinite(parsed) ? parsed : null;
		const patch = {};
		patch[key] = value;
		currentSettings = Object.assign({}, currentSettings, patch);
		try {
			await persistSettings(currentSettings);
		} catch {
			setStatus("Could not save the gauge range.", "error");
			return;
		}
		applyGauge(currentSettings);
	}

	async function refreshActionSettings() {
		try {
			const payload = await client.getSettings();
			currentSettings = payload && payload.settings ? payload.settings : {};
			applyBackground(currentSettings.backgroundColor);
			applyPressAction();
			applyGauge(currentSettings);
		} catch {
			applyPressAction();
		}
	}

	function sendToPlugin(payload) {
		return client.send("sendToPlugin", payload);
	}

	function requestContext() {
		return sendToPlugin({ event: "context" });
	}

	function requestValidation() {
		setStatus("Checking the key and profile…");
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

	elements.backgroundColor.addEventListener("change", () => {
		void saveBackground(elements.backgroundColor.value);
	});

	elements.resetBackground.addEventListener("click", () => {
		void saveBackground("");
	});

	elements.rotateSeconds.addEventListener("change", () => {
		const parsed = Number.parseInt(elements.rotateSeconds.value, 10);
		const seconds = Math.min(
			MAX_ROTATE_SECONDS,
			Math.max(MIN_ROTATE_SECONDS, Number.isFinite(parsed) ? parsed : DEFAULT_ROTATE_SECONDS),
		);
		elements.rotateSeconds.value = String(seconds);
		void saveActionSettings({ rotateSeconds: seconds });
	});

	elements.gaugeMin.addEventListener("change", () => void saveGaugeBound("gaugeMin", elements.gaugeMin.value));
	elements.gaugeMax.addEventListener("change", () => void saveGaugeBound("gaugeMax", elements.gaugeMax.value));

	// sdpi-select elements persist on their own; re-read them so the gauge section
	// follows the Display and Statistic choices immediately.
	document.addEventListener(
		"change",
		(event) => {
			const target = event.target;
			if (target && target.closest && target.closest("sdpi-select")) {
				window.setTimeout(() => void refreshActionSettings(), 80);
			}
		},
		true,
	);

	elements.displayStyle.addEventListener("change", () => {
		void saveActionSettings({ displayStyle: elements.displayStyle.value }).then(() => applyGauge(currentSettings));
	});

	elements.rankDisplay.addEventListener("change", () => {
		void saveActionSettings({ rankDisplay: elements.rankDisplay.value });
	});

	elements.pressAction.addEventListener("change", () => {
		const value = elements.pressAction.value;
		void saveActionSettings({
			pressCycle: value !== "refresh",
			cycleFields: value === "refresh" ? [] : [value],
		});
	});

	elements.saveSettings.addEventListener("click", async () => {
		const refresh = Number.parseInt(elements.refreshInterval.value, 10);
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
		await requestContext();
	});

	elements.validate.addEventListener("click", () => {
		void requestValidation();
	});

	client.sendToPropertyInspector.subscribe((event) => {
		const payload = event && event.payload ? event.payload : {};
		switch (payload.event) {
			case "context":
				void applyContext(payload);
				break;
			case "profiles":
				if (String(payload.requestId ?? "") === String(searchRequestId)) {
					renderProfiles(payload.results);
				}
				break;
			case "validation":
				setStatus(payload.message || "Validation finished.", toneForValidation(payload.status));
				if (payload.status === "ok" && payload.profile) {
					pendingProfile = { id: payload.profile.id, username: payload.profile.username };
					renderProfileState(payload.profile.username);
				}
				break;
			case "error":
				if (!payload.requestId || String(payload.requestId) === String(searchRequestId)) {
					setStatus(payload.message || "Something went wrong.", "error");
				}
				break;
			default:
				break;
		}
	});

	client.didReceiveSettings.subscribe((event) => {
		const settings = event && event.payload && event.payload.settings ? event.payload.settings : {};
		currentSettings = settings;
		applyBackground(settings.backgroundColor);
		applyPressAction();
		applyGauge(settings);
	});

	// Hydrate once the socket is registered; requests before that have nowhere to go.
	void (async function initialise() {
		try {
			await client.getConnectionInfo();
		} catch {
			// Registration failure is reported by Stream Deck itself.
		}
		await requestContext();
		await refreshActionSettings();
	})();
})();

/* Plugin-wide accent and the per-key player override (shared helpers). */
(function () {
	"use strict";
	const client = SDPIComponents.streamDeckClient;
	const mode = document.getElementById("globalAccentMode");
	const color = document.getElementById("globalAccentColor");
	const reset = document.getElementById("resetGlobalAccent");
	const DEFAULTS = "#d9ba87";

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
