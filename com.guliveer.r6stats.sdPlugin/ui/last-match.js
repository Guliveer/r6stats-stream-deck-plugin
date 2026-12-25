/* Property inspector for the R6 Last Match action. Plain browser JavaScript: no build step. */
(function () {
	"use strict";

	const client = SDPIComponents.streamDeckClient;
	const U = window.PiUtils;

	const FIELDS = [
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
		["duration", "Match duration"],
	];

	const ON_PRESS_VALUES = ["refresh", "step", "statscc", "tracker"];

	const ON_PRESS_HINTS = {
		refresh: "Each click refreshes the match and the shown field.",
		step: "Each click shows the next selected field. No request is made.",
		statscc: "A click opens the shown match on Stats.CC.",
		tracker: "A click opens the shown match on Tracker Network.",
	};

	const DISPLAY_STYLES = ["value", "label-value", "gauge"];
	const GAUGE_RANGES = ["week", "month", "season", "all-time", "manual"];

	const DEFAULTS = {
		fields: ["kda", "rp", "score"],
		playlist: "all",
		cycleSeconds: 6,
		autoCycle: false,
		backgroundColor: "#232324",
		onPress: "refresh",
		displayStyle: "label-value",
		gaugeRange: "week",
	};

	const elements = {
		playlist: U.el("playlist"),
		fields: U.el("fields"),
		cycleSeconds: U.el("cycleSeconds"),
		cycleSecondsField: U.el("cycleSecondsField"),
		onPress: U.el("onPress"),
		onClickHint: U.el("onClickHint"),
		autoCycle: U.el("autoCycle"),
		displayStyle: U.el("displayStyle"),
		gaugeSection: U.el("gaugeSection"),
		gaugeRange: U.el("gaugeRange"),
		gaugeBounds: U.el("gaugeBounds"),
		gaugeMin: U.el("gaugeMin"),
		gaugeMax: U.el("gaugeMax"),
		backgroundColor: U.el("backgroundColor"),
		resetBackground: U.el("resetBackground"),
		backgroundState: U.el("backgroundState"),
		refreshInterval: U.el("refreshInterval"),
	};

	let settings = {};
	let settingsWriteQueue = Promise.resolve();
	/** Ticked fields in the order the key steps through them. */
	let currentFields = [];
	const FIELD_VALUES = FIELDS.map(([value]) => value);
	const FIELD_LABELS = new Map(FIELDS);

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

	function rpAllowed() {
		return ["all", "ranked", "ranked-solo", "legend-division", "any-ranked"].includes(elements.playlist.value);
	}

	function moveField(value, delta) {
		const index = currentFields.indexOf(value);
		const target = index + delta;
		if (index < 0 || target < 0 || target >= currentFields.length) return;
		const next = [...currentFields];
		[next[index], next[target]] = [next[target], next[index]];
		currentFields = next;
		renderFields();
		void save({ fields: currentFields });
	}

	/** Ticked fields first in their saved order, then the remaining ones unchecked. */
	function renderFields() {
		elements.fields.replaceChildren();
		const ordered = [
			...currentFields,
			...FIELD_VALUES.filter((value) => !currentFields.includes(value) && (value !== "rp" || rpAllowed())),
		];
		for (const value of ordered) {
			const checked = currentFields.includes(value);
			const wrapper = document.createElement("label");
			wrapper.className = "pi-check";
			const input = document.createElement("input");
			input.type = "checkbox";
			input.value = value;
			input.checked = checked;
			input.addEventListener("change", () => {
				currentFields = input.checked ? [...currentFields, value] : currentFields.filter((field) => field !== value);
				renderFields();
				void save({ fields: currentFields });
			});
			const span = document.createElement("span");
			span.textContent = FIELD_LABELS.get(value) || value;
			wrapper.append(input, span);
			const row = document.createElement("div");
			row.className = "pi-order-item";
			row.append(wrapper);
			if (checked) {
				const index = currentFields.indexOf(value);
				row.append(
					orderButton("↑", "Move up", index === 0, () => moveField(value, -1)),
					orderButton("↓", "Move down", index === currentFields.length - 1, () => moveField(value, 1)),
				);
			}
			elements.fields.append(row);
		}
	}

	/** RP change only exists on ranked sessions, so it is hidden for unranked queues. */
	function updateFieldSupport() {
		if (rpAllowed() || !currentFields.includes("rp")) return false;
		currentFields = currentFields.filter((field) => field !== "rp");
		return true;
	}

	/** Display style plus the ring's range controls; the range only matters for a ring. */
	function applyDisplay(current) {
		const style = DISPLAY_STYLES.includes(current.displayStyle) ? current.displayStyle : DEFAULTS.displayStyle;
		elements.displayStyle.value = style;
		elements.gaugeSection.hidden = style !== "gauge";

		const range = GAUGE_RANGES.includes(current.gaugeRange) ? current.gaugeRange : DEFAULTS.gaugeRange;
		elements.gaugeRange.value = range;
		const custom = range === "manual";
		elements.gaugeBounds.hidden = !custom;
		elements.gaugeMin.disabled = !custom;
		elements.gaugeMax.disabled = !custom;
		elements.gaugeMin.value = typeof current.gaugeMin === "number" ? String(current.gaugeMin) : "";
		elements.gaugeMax.value = typeof current.gaugeMax === "number" ? String(current.gaugeMax) : "";
	}

	/** An empty or unreadable bound is stored as `null`: the preset fills the ends. */
	function optionalNumber(raw) {
		const parsed = String(raw).trim() === "" ? null : Number(raw);
		return parsed !== null && Number.isFinite(parsed) ? parsed : null;
	}

	function applyBackground(value) {
		const custom = U.isHex(value);
		elements.backgroundColor.value = custom ? value : DEFAULTS.backgroundColor;
		elements.backgroundState.textContent = custom ? "Custom background." : "Default dark background.";
	}

	function apply(fromDeck) {
		settings = fromDeck || {};
		elements.playlist.value = [
			"all",
			"ranked",
			"ranked-solo",
			"legend-division",
			"any-ranked",
			"quick-match",
			"unranked",
		].includes(settings.playlist)
			? settings.playlist
			: DEFAULTS.playlist;
		const incoming = Array.isArray(settings.fields)
			? [...new Set(settings.fields.filter((value) => FIELD_VALUES.includes(value)))]
			: [];
		currentFields = incoming.length > 0 ? incoming : [...DEFAULTS.fields];
		const dropped = updateFieldSupport();
		renderFields();
		if (dropped) void save({ fields: currentFields });
		// "auto" used to be an On click choice; it is now the separate checkbox.
		const legacyAuto = settings.onPress === "auto" || (settings.onPress === undefined && settings.cycle === true);
		const onPress =
			settings.onPress === "auto"
				? "step"
				: ON_PRESS_VALUES.includes(settings.onPress)
					? settings.onPress
					: DEFAULTS.onPress;
		elements.onPress.value = onPress;
		elements.cycleSeconds.value = String(Number(settings.cycleSeconds) || DEFAULTS.cycleSeconds);
		elements.autoCycle.checked = typeof settings.autoCycle === "boolean" ? settings.autoCycle : legacyAuto;
		applyCycleVisibility();
		elements.onClickHint.textContent = ON_PRESS_HINTS[onPress] || "";
		elements.refreshInterval.value = String(settings.refreshInterval || 0);
		applyBackground(settings.backgroundColor);
		applyDisplay(settings);
	}

	async function save(patch) {
		settings = Object.assign({}, settings, patch);
		const snapshot = { ...settings, ...(Array.isArray(settings.fields) ? { fields: [...settings.fields] } : {}) };
		settingsWriteQueue = settingsWriteQueue.catch(() => {}).then(() => client.setSettings(snapshot));
		try {
			await settingsWriteQueue;
		} catch {
			U.setStatus(U.el("status"), "Could not save the key settings.", "error");
		}
	}

	/** The interval only matters while the rotation is on. */
	function applyCycleVisibility() {
		elements.cycleSeconds.disabled = !elements.autoCycle.checked;
		elements.cycleSecondsField.hidden = !elements.autoCycle.checked;
	}

	elements.playlist.addEventListener("change", () => {
		const dropped = updateFieldSupport();
		const patch = { playlist: elements.playlist.value };
		renderFields();
		if (dropped) patch.fields = currentFields;
		void save(patch);
	});
	elements.cycleSeconds.addEventListener(
		"change",
		() => void save({ cycleSeconds: Number.parseInt(elements.cycleSeconds.value, 10) || DEFAULTS.cycleSeconds }),
	);
	elements.onPress.addEventListener("change", () => {
		const onPress = elements.onPress.value;
		elements.onClickHint.textContent = ON_PRESS_HINTS[onPress] || "";
		void save({ onPress: onPress });
	});
	elements.autoCycle.addEventListener("change", () => {
		applyCycleVisibility();
		void save({ autoCycle: elements.autoCycle.checked });
	});
	elements.refreshInterval.addEventListener(
		"change",
		() => void save({ refreshInterval: Number.parseInt(elements.refreshInterval.value, 10) || 0 }),
	);
	elements.displayStyle.addEventListener("change", () => {
		void save({ displayStyle: elements.displayStyle.value }).then(() => applyDisplay(settings));
	});
	elements.gaugeRange.addEventListener("change", () => {
		void save({ gaugeRange: elements.gaugeRange.value }).then(() => applyDisplay(settings));
	});
	elements.gaugeMin.addEventListener("change", () => void save({ gaugeMin: optionalNumber(elements.gaugeMin.value) }));
	elements.gaugeMax.addEventListener("change", () => void save({ gaugeMax: optionalNumber(elements.gaugeMax.value) }));
	elements.backgroundColor.addEventListener("change", () => {
		void save({ backgroundColor: elements.backgroundColor.value });
		applyBackground(elements.backgroundColor.value);
	});
	elements.resetBackground.addEventListener("click", () => {
		void save({ backgroundColor: "" });
		applyBackground("");
	});

	client.didReceiveSettings.subscribe((event) => {
		apply(event && event.payload ? event.payload.settings : {});
	});

	renderFields();
	window.PiPlayerOverride.init(client);
	window.PiGlobalSettings.init(client);

	void client
		.getSettings()
		.then((payload) => {
			apply(payload && payload.settings ? payload.settings : {});
			void client.send("sendToPlugin", { event: "context" });
		})
		.catch(() => apply({}));
})();
