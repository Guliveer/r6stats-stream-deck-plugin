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
	];

	const ON_PRESS_VALUES = ["refresh", "step", "auto", "statscc", "tracker"];

	const ON_PRESS_HINTS = {
		refresh: "Each click refreshes the match and the shown field.",
		step: "Each click shows the next selected field. No request is made.",
		auto: "The key rotates through the selected fields; a click also moves to the next one.",
		statscc: "A click opens the shown match on Stats.CC.",
		tracker: "A click opens the shown match on Tracker Network.",
	};

	const DEFAULTS = {
		fields: ["kda", "rp", "score"],
		playlist: "all",
		cycleSeconds: 6,
		backgroundColor: "#1a1f27",
		onPress: "refresh",
	};

	const elements = {
		playlist: U.el("playlist"),
		fields: U.el("fields"),
		cycleSeconds: U.el("cycleSeconds"),
		cycleSecondsField: U.el("cycleSecondsField"),
		onPress: U.el("onPress"),
		onClickHint: U.el("onClickHint"),
		backgroundColor: U.el("backgroundColor"),
		resetBackground: U.el("resetBackground"),
		backgroundState: U.el("backgroundState"),
		refreshInterval: U.el("refreshInterval"),
	};

	const fieldInputs = new Map();
	const fieldWrappers = new Map();
	let settings = {};

	function buildFields() {
		elements.fields.replaceChildren();
		for (const [value, label] of FIELDS) {
			const wrapper = document.createElement("label");
			wrapper.className = "pi-check";
			const input = document.createElement("input");
			input.type = "checkbox";
			input.value = value;
			input.addEventListener("change", () => void save({ fields: selectedFields() }));
			const span = document.createElement("span");
			span.textContent = label;
			wrapper.append(input, span);
			elements.fields.append(wrapper);
			fieldInputs.set(value, input);
			fieldWrappers.set(value, wrapper);
		}
	}

	function selectedFields() {
		const selected = [];
		for (const [value, input] of fieldInputs) {
			if (input.checked) selected.push(value);
		}
		return selected;
	}

	/** RP change only exists on ranked sessions, so it is hidden for unranked queues. */
	function updateFieldSupport() {
		const allowed = elements.playlist.value === "all" || elements.playlist.value === "ranked";
		const wrapper = fieldWrappers.get("rp");
		const input = fieldInputs.get("rp");
		if (wrapper) wrapper.hidden = !allowed;
		if (!allowed && input && input.checked) {
			input.checked = false;
			return true;
		}
		return false;
	}

	function applyBackground(value) {
		const custom = U.isHex(value);
		elements.backgroundColor.value = custom ? value : DEFAULTS.backgroundColor;
		elements.backgroundState.textContent = custom ? "Custom background." : "Default dark background.";
	}

	function apply(fromDeck) {
		settings = fromDeck || {};
		elements.playlist.value = ["all", "ranked", "quick-match", "unranked"].includes(settings.playlist)
			? settings.playlist
			: DEFAULTS.playlist;
		const fields = Array.isArray(settings.fields) && settings.fields.length > 0 ? settings.fields : DEFAULTS.fields;
		for (const [value, input] of fieldInputs) {
			input.checked = fields.includes(value);
		}
		if (updateFieldSupport()) void save({ fields: selectedFields() });
		const onPress =
			!ON_PRESS_VALUES.includes(settings.onPress) && settings.cycle === true
				? "auto"
				: ON_PRESS_VALUES.includes(settings.onPress)
					? settings.onPress
					: DEFAULTS.onPress;
		elements.onPress.value = onPress;
		elements.cycleSeconds.value = String(Number(settings.cycleSeconds) || DEFAULTS.cycleSeconds);
		elements.cycleSeconds.disabled = onPress !== "auto";
		elements.cycleSecondsField.hidden = onPress !== "auto";
		elements.onClickHint.textContent = ON_PRESS_HINTS[onPress] || "";
		elements.refreshInterval.value = String(settings.refreshInterval || 0);
		applyBackground(settings.backgroundColor);
	}

	async function save(patch) {
		settings = Object.assign({}, settings, patch);
		try {
			await client.setSettings(settings);
		} catch {
			U.setStatus(U.el("status"), "Could not save the key settings.", "error");
		}
	}

	elements.playlist.addEventListener("change", () => {
		const dropped = updateFieldSupport();
		const patch = { playlist: elements.playlist.value };
		if (dropped) patch.fields = selectedFields();
		void save(patch);
	});
	elements.cycleSeconds.addEventListener(
		"change",
		() => void save({ cycleSeconds: Number.parseInt(elements.cycleSeconds.value, 10) || DEFAULTS.cycleSeconds }),
	);
	elements.onPress.addEventListener("change", () => {
		const onPress = elements.onPress.value;
		elements.cycleSeconds.disabled = onPress !== "auto";
		elements.cycleSecondsField.hidden = onPress !== "auto";
		elements.onClickHint.textContent = ON_PRESS_HINTS[onPress] || "";
		void save({ onPress: onPress, cycle: onPress === "auto" });
	});
	elements.refreshInterval.addEventListener(
		"change",
		() => void save({ refreshInterval: Number.parseInt(elements.refreshInterval.value, 10) || 0 }),
	);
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

	buildFields();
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
