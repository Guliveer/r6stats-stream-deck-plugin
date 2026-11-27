/* Per-action player override shared by every property inspector. Plain browser JavaScript. */
(function () {
	"use strict";

	function init(client) {
		const U = window.PiUtils;
		const view = {
			toggle: U.el("overridePlayer"),
			fields: U.el("overrideFields"),
			platform: U.el("overridePlatform"),
			username: U.el("overrideUsername"),
			search: U.el("overrideSearch"),
			profiles: U.el("overrideProfiles"),
			state: U.el("overrideState"),
			status: U.el("status"),
		};
		if (!view.toggle) return;

		let seq = 0;
		let platforms = [];
		let settings = {};

		function showFields(visible) {
			view.fields.hidden = !visible;
		}

		function describe(active) {
			if (!active) {
				view.state.textContent = "Same player as the plugin default.";
				return;
			}
			view.state.textContent = settings.profileName
				? `Showing ${settings.profileName}.`
				: "Search for the player this action should show.";
		}

		function sync(next) {
			settings = next || {};
			const active = settings.overridePlayer === true;
			view.toggle.checked = active;
			showFields(active);
			U.renderPlatforms(view.platform, platforms, settings.platform || "pc");
			describe(active);
		}

		async function save(patch) {
			try {
				const payload = await client.getSettings();
				const current = payload && payload.settings ? payload.settings : {};
				settings = Object.assign({}, current, patch);
				await client.setSettings(settings);
				sync(settings);
			} catch {
				U.setStatus(view.status, "Could not save the player override.", "error");
			}
		}

		async function search() {
			const username = view.username.value.trim();
			if (!username) {
				U.setStatus(view.status, "Enter an Ubisoft username to search for.", "warn");
				return;
			}
			seq += 1;
			view.search.disabled = true;
			U.setStatus(view.status, "Searching Stats.CC…");
			try {
				await client.send("sendToPlugin", {
					event: "search-profiles",
					requestId: `override-${seq}`,
					username,
					platform: view.platform.value || "pc",
				});
			} finally {
				view.search.disabled = false;
			}
		}

		view.toggle.addEventListener("change", () => {
			showFields(view.toggle.checked);
			describe(view.toggle.checked);
			void save({ overridePlayer: view.toggle.checked });
		});

		view.platform.addEventListener("change", () => {
			void save({ platform: view.platform.value || "pc" });
		});

		view.search.addEventListener("click", () => {
			void search();
		});

		view.username.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				view.search.click();
			}
		});

		view.profiles.addEventListener("change", () => {
			const option = view.profiles.selectedOptions[0];
			if (!option) return;
			void save({
				overridePlayer: true,
				profileId: option.value,
				profileName: option.dataset.username || option.textContent,
				platform: view.platform.value || "pc",
			});
		});

		client.sendToPropertyInspector.subscribe((event) => {
			const payload = event && event.payload ? event.payload : {};
			if (payload.event === "context") {
				platforms = payload.platforms || [];
				U.renderPlatforms(view.platform, platforms, settings.platform || payload.platform || "pc");
				return;
			}
			if (payload.event !== "profiles" || !String(payload.requestId || "").startsWith("override-")) return;
			if (U.renderProfiles(view.profiles, payload.results)) {
				view.state.textContent = "Select the player from the list above.";
				U.setStatus(
					view.status,
					`${payload.results.length} profile${payload.results.length === 1 ? "" : "s"} found. Select the right one.`,
				);
			} else {
				U.setStatus(view.status, "No profiles matched that username.", "warn");
			}
		});

		client.didReceiveSettings.subscribe((event) => {
			sync(event && event.payload ? event.payload.settings : {});
		});

		void client
			.getSettings()
			.then((payload) => sync(payload && payload.settings ? payload.settings : {}))
			.catch(() => sync({}));
	}

	window.PiPlayerOverride = { init };
})();
