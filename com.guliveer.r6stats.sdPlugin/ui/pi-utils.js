/* Small helpers shared by the property inspectors. Plain browser JavaScript. */
(function () {
	"use strict";

	const HEX_RE = /^#[0-9a-f]{6}$/i;

	function el(id) {
		return document.getElementById(id);
	}

	function isHex(value) {
		return typeof value === "string" && HEX_RE.test(value);
	}

	function hexOr(value, fallback) {
		return isHex(value) ? value : fallback;
	}

	function setStatus(element, message, tone) {
		if (!element) return;
		element.textContent = message || "";
		if (tone) {
			element.setAttribute("data-tone", tone);
		} else {
			element.removeAttribute("data-tone");
		}
	}

	function toneForValidation(status) {
		if (status === "ok") return "ok";
		if (status === "rate-limited" || status === "invalid-settings") return "warn";
		return "error";
	}

	async function readGlobal(client) {
		try {
			return (await client.getGlobalSettings()) || {};
		} catch {
			return {};
		}
	}

	async function writeGlobal(client, patch) {
		const current = await readGlobal(client);
		await client.setGlobalSettings(Object.assign({}, current, patch));
		return Object.assign({}, current, patch);
	}

	function renderPlatforms(select, platforms, selected) {
		if (!select) return;
		select.replaceChildren();
		const seen = new Set();
		for (const platform of platforms || []) {
			if (!platform || !platform.slug || seen.has(platform.slug)) continue;
			seen.add(platform.slug);
			const option = document.createElement("option");
			option.value = platform.slug;
			option.textContent = platform.display || platform.slug;
			select.append(option);
		}
		select.value = seen.has(selected) ? selected : seen.has("pc") ? "pc" : selected || "";
	}

	function renderProfiles(select, results, emptyMessage) {
		if (!select) return false;
		select.replaceChildren();
		if (!results || results.length === 0) {
			select.hidden = true;
			return false;
		}
		for (const result of results) {
			const option = document.createElement("option");
			option.value = result.id;
			const rank = result.rank ? ` · ${result.rank}` : "";
			option.textContent = `${result.username} (${result.platform}, lvl ${result.level})${rank}`;
			option.dataset.username = result.username;
			select.append(option);
		}
		select.hidden = false;
		select.dataset.emptyMessage = emptyMessage || "";
		return true;
	}

	/*
	 * sdpi-components lays its rows out as a fixed 95 px + 241 px grid, which is wider
	 * than a narrow property inspector and produces a horizontal scrollbar. Let the
	 * control column take the space that is actually available.
	 */
	function fitSdpiLayout() {
		for (const item of document.querySelectorAll("sdpi-item")) {
			const root = item.shadowRoot;
			if (!root || root.querySelector("style[data-pi-fit]")) continue;
			const style = document.createElement("style");
			style.dataset.piFit = "";
			style.textContent = ".container.grid{grid-template-columns:95px minmax(0,1fr)!important}";
			root.append(style);
		}
	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", fitSdpiLayout);
	} else {
		fitSdpiLayout();
	}

	function option(value, label) {
		const element = document.createElement("option");
		element.value = value;
		element.textContent = label;
		return element;
	}

	window.PiUtils = {
		el,
		fitSdpiLayout,
		isHex,
		hexOr,
		setStatus,
		toneForValidation,
		readGlobal,
		writeGlobal,
		renderPlatforms,
		renderProfiles,
		option,
	};
})();
