import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearAvatarCache, fetchAvatarDataUri, fetchProfileAvatar, ubisoftAvatarUrl } from "../src/api/avatar";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const PROFILE_ID = "f67508fb-fd32-414e-8c8c-e1dff7b2eb92";

function imageResponse(bytes = PNG_BYTES, contentType = "image/png") {
	return new Response(bytes, { status: 200, headers: { "content-type": contentType } });
}

describe("fetchAvatarDataUri", () => {
	beforeEach(() => clearAvatarCache());

	it("downloads an image once and caches the data URI", async () => {
		const fetcher = vi.fn(async () => imageResponse());
		const first = await fetchAvatarDataUri("https://cdn.example/a.png", { fetcher });
		const second = await fetchAvatarDataUri("https://cdn.example/a.png", { fetcher });

		expect(first).toBe(`data:image/png;base64,${Buffer.from(PNG_BYTES).toString("base64")}`);
		expect(second).toBe(first);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it("rejects non-image responses and bad URLs", async () => {
		const htmlFetcher = vi.fn(async () => imageResponse(new Uint8Array([1]), "text/html"));
		expect(await fetchAvatarDataUri("https://cdn.example/a", { fetcher: htmlFetcher })).toBeUndefined();
		expect(await fetchAvatarDataUri("file:///etc/passwd", { fetcher: htmlFetcher })).toBeUndefined();
		expect(await fetchAvatarDataUri(null, { fetcher: htmlFetcher })).toBeUndefined();
	});

	it("refuses plain HTTP and requests aimed at the local network", async () => {
		const fetcher = vi.fn(async () => imageResponse());
		for (const url of [
			"http://cdn.example/a.png",
			"https://localhost/a.png",
			"https://127.0.0.1/a.png",
			"https://10.0.0.5/a.png",
			"https://192.168.1.20/a.png",
			"https://169.254.169.254/latest/meta-data",
			"https://[::1]/a.png",
			"https://printer.local/a.png",
		]) {
			expect(await fetchAvatarDataUri(url, { fetcher })).toBeUndefined();
		}
		expect(fetcher).not.toHaveBeenCalled();
	});

	it("survives a network failure", async () => {
		const failing = vi.fn(async () => {
			throw new Error("offline");
		});
		expect(await fetchAvatarDataUri("https://cdn.example/b.png", { fetcher: failing })).toBeUndefined();
	});
});

describe("ubisoftAvatarUrl", () => {
	it("builds the Ubisoft CDN URL from the profile id", () => {
		expect(ubisoftAvatarUrl(PROFILE_ID)).toBe(
			"https://ubisoft-avatars.akamaized.net/f67508fb-fd32-414e-8c8c-e1dff7b2eb92/default_256_256.png",
		);
	});

	it("rejects anything that is not a profile id", () => {
		expect(ubisoftAvatarUrl("")).toBeUndefined();
		expect(ubisoftAvatarUrl("not-a-profile-id")).toBeUndefined();
		expect(ubisoftAvatarUrl(null)).toBeUndefined();
	});
});

describe("fetchProfileAvatar", () => {
	beforeEach(() => clearAvatarCache());

	it("prefers Stats.CC's custom avatar", async () => {
		const fetcher = vi.fn(async (_input: string | URL | Request) => imageResponse());
		const uri = await fetchProfileAvatar(
			{ id: PROFILE_ID, avatar_url: "https://cdn.example/custom.webp" },
			{ fetcher },
		);

		expect(uri).toContain("data:image/png;base64,");
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher.mock.calls[0]?.[0]).toBe("https://cdn.example/custom.webp");
	});

	it("falls back to the Ubisoft picture of the same profile id", async () => {
		const fetcher = vi.fn(async (_input: string | URL | Request) => imageResponse());
		const uri = await fetchProfileAvatar({ id: PROFILE_ID }, { fetcher });

		expect(uri).toContain("data:image/png;base64,");
		expect(fetcher.mock.calls[0]?.[0]).toBe(
			"https://ubisoft-avatars.akamaized.net/f67508fb-fd32-414e-8c8c-e1dff7b2eb92/default_256_256.png",
		);
	});

	it("detects the type when a CDN sends a generic content type", async () => {
		const fetcher = vi.fn(async () => imageResponse(PNG_BYTES, "application/octet-stream"));
		const uri = await fetchAvatarDataUri("https://cdn.example/octet.png", { fetcher });

		expect(uri).toBe(`data:image/png;base64,${Buffer.from(PNG_BYTES).toString("base64")}`);
	});
});
