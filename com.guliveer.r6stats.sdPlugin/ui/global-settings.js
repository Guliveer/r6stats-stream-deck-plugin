/* "Default Plugin Settings" panel shared by the property inspectors. */
(function () {
	"use strict";

	const DEFAULTS = { accentColor: "#d9ba87" };

	function init(client) {
		const U = window.PiUtils;
		const view = {
			platform: U.el("platform"),
			username: U.el("username"),
			search: U.el("search"),
			profiles: U.el("profiles"),
			profileState: U.el("profileState"),
			accentMode: U.el("globalAccentMode"),
			accentColor: U.el("globalAccentColor"),
			resetAccent: U.el("resetGlobalAccent"),
			animationMode: U.el("animationMode"),
			defaultRefresh: U.el("defaultRefresh"),
			saveSettings: U.el("saveSettings"),
			validate: U.el("validate"),
			status: U.el("status"),
		};
		if (!view.platform) return;

		let platforms = [];
		let pendingProfile = null;

		async function requestValidation() {
			U.setStatus(view.status, "Checking the profile…");
			await client.send("sendToPlugin", { event: "validate" });
		}

		function applyContext(context) {
			platforms = context.platforms || [];
			U.renderPlatforms(view.platform, platforms, context.platform || "pc");
			view.defaultRefresh.value = String(context.refreshInterval || 300);
			pendingProfile = context.profileId
				? { id: context.profileId, username: context.profileName || context.profileId }
				: null;
			view.profileState.textContent = context.profileName
				? `Showing ${context.profileName}.`
				: "No player selected yet.";

			const custom = context.accentColor && context.accentColor !== "rank";
			view.accentMode.value = custom ? "custom" : "rank";
			view.accentColor.value = custom ? context.accentColor : DEFAULTS.accentColor;
			view.accentColor.disabled = !custom;
			view.animationMode.value = ["subtle", "off"].includes(context.animationMode) ? context.animationMode : "full";
		}

		async function search() {
			const username = view.username.value.trim();
			if (!username) {
				U.setStatus(view.status, "Enter an Ubisoft username to search for.", "warn");
				return;
			}
			view.search.disabled = true;
			U.setStatus(view.status, "Searching Stats.CC…");
			try {
				await client.send("sendToPlugin", {
					event: "search-profiles",
					requestId: "global-1",
					username,
					platform: view.platform.value || "pc",
				});
			} finally {
				view.search.disabled = false;
			}
		}

		view.search.addEventListener("click", () => void search());
		view.username.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				view.search.click();
			}
		});

		view.profiles.addEventListener("change", async () => {
			const option = view.profiles.selectedOptions[0];
			if (!option) return;
			pendingProfile = { id: option.value, username: option.dataset.username || option.textContent };
			await U.writeGlobal(client, {
				profileId: pendingProfile.id,
				profileName: pendingProfile.username,
				platform: view.platform.value || "pc",
			});
			view.profileState.textContent = `Showing ${pendingProfile.username}.`;
			await requestValidation();
		});

		view.accentMode.addEventListener("change", async () => {
			const custom = view.accentMode.value === "custom";
			view.accentColor.disabled = !custom;
			await U.writeGlobal(client, { accentColor: custom ? view.accentColor.value : "rank" });
		});
		view.accentColor.addEventListener("change", () => {
			if (view.accentMode.value !== "custom") return;
			void U.writeGlobal(client, { accentColor: view.accentColor.value });
		});
		view.resetAccent.addEventListener("click", async () => {
			view.accentMode.value = "rank";
			view.accentColor.disabled = true;
			await U.writeGlobal(client, { accentColor: "rank" });
		});

		view.saveSettings.addEventListener("click", async () => {
			const refresh = Number.parseInt(view.defaultRefresh.value, 10);
			if (!Number.isFinite(refresh) || refresh < 60 || refresh > 3600) {
				U.setStatus(view.status, "Default refresh must be between 60 and 3600 seconds.", "error");
				return;
			}
			const patch = {
				platform: view.platform.value || "pc",
				refreshInterval: refresh,
				animationMode: view.animationMode.value,
			};
			if (pendingProfile) {
				patch.profileId = pendingProfile.id;
				patch.profileName = pendingProfile.username;
			}
			await U.writeGlobal(client, patch);
			U.setStatus(view.status, "Settings saved.", "ok");
			await client.send("sendToPlugin", { event: "context" });
		});

		view.validate.addEventListener("click", () => void requestValidation());

		client.sendToPropertyInspector.subscribe((event) => {
			const payload = event && event.payload ? event.payload : {};
			switch (payload.event) {
				case "context":
					applyContext(payload);
					break;
				case "profiles":
					if (String(payload.requestId || "").startsWith("override-")) return;
					if (U.renderProfiles(view.profiles, payload.results)) {
						U.setStatus(
							view.status,
							`${payload.results.length} profile${payload.results.length === 1 ? "" : "s"} found. Select the right one.`,
						);
					} else {
						U.setStatus(view.status, "No profiles matched that username.", "warn");
					}
					break;
				case "validation":
					U.setStatus(view.status, payload.message || "Validation finished.", U.toneForValidation(payload.status));
					if (payload.status === "ok" && payload.profile) {
						pendingProfile = { id: payload.profile.id, username: payload.profile.username };
						view.profileState.textContent = `Showing ${payload.profile.username}.`;
					}
					break;
				case "error":
					U.setStatus(view.status, payload.message || "Something went wrong.", "error");
					break;
				default:
					break;
			}
		});

		void client
			.getConnectionInfo()
			.then(() => client.send("sendToPlugin", { event: "context" }))
			.catch(() => {
				// Registration failure is reported by Stream Deck itself.
			});
	}

	window.PiGlobalSettings = { init };
})();
