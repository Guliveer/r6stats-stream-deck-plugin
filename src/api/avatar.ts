/**
 * Avatar images are the only bytes the plugin downloads outside the Stats.CC API:
 * the URL comes from the profile payload. The bytes are cached in memory (never on
 * disk) and turned into a data URI for the key's SVG.
 */

const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const UBISOFT_AVATAR_BASE = "https://ubisoft-avatars.akamaized.net";
const PROFILE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_TTL_MS = 30 * 60_000;
const FETCH_TIMEOUT_MS = 5000;

interface CacheEntry {
	uri: string | undefined;
	expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string | undefined>>();

export interface AvatarFetchOptions {
	fetcher?: typeof fetch;
	now?: () => number;
}

const BLOCKED_HOSTNAMES = /^(?:localhost|.*\.localhost|.*\.local|.*\.internal)$/i;

/** Loopback, link-local and RFC 1918 literals: a profile payload must not probe the LAN. */
function isPrivateHost(hostname: string): boolean {
	const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
	if (!host || BLOCKED_HOSTNAMES.test(host)) return true;
	const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
	if (ipv4) {
		const [a = 0, b = 0] = ipv4.slice(1).map((part) => Number(part));
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168)
		);
	}
	if (host.startsWith("::ffff:")) return isPrivateHost(host.slice(7));
	return host === "::1" || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
}

/**
 * Avatars are only fetched over HTTPS from a public host. The URL comes from an API
 * payload, so the plugin refuses to follow it to the machine's own network.
 */
function isSafeRemoteUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !isPrivateHost(url.hostname);
	} catch {
		return false;
	}
}

function toDataUri(mime: string, bytes: Buffer | Uint8Array): string {
	return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** Content type from the magic bytes, for servers that send none or a generic one. */
function sniffImageMime(bytes: Uint8Array): string | undefined {
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
	if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
	if (
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	)
		return "image/webp";
	return undefined;
}

/**
 * Ubisoft publishes every account picture at a URL derived from the profile id —
 * the very id Stats.CC uses. Stats.CC's own `avatar_url` only exists for premium
 * custom avatars, so this CDN is where the picture of a normal player lives.
 */
export function ubisoftAvatarUrl(profileId: string | null | undefined): string | undefined {
	const trimmed = typeof profileId === "string" ? profileId.trim() : "";
	if (!PROFILE_ID_RE.test(trimmed)) return undefined;
	return `${UBISOFT_AVATAR_BASE}/${trimmed}/default_256_256.png`;
}

/** The profile fields the avatar lookup needs. */
export interface ProfileAvatarSource {
	id: string;
	avatar_url?: string | null;
}

/**
 * Prefers Stats.CC's custom avatar and falls back to the Ubisoft picture of the
 * same profile id, so the avatar key and the link key show a face, not a logo.
 */
export async function fetchProfileAvatar(
	profile: ProfileAvatarSource,
	options: AvatarFetchOptions = {},
): Promise<string | undefined> {
	const custom = await fetchAvatarDataUri(profile.avatar_url, options);
	if (custom) return custom;
	return fetchAvatarDataUri(ubisoftAvatarUrl(profile.id), options);
}

async function download(url: string, options: AvatarFetchOptions): Promise<string | undefined> {
	const fetcher = options.fetcher ?? fetch;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
	try {
		const response = await fetcher(url, {
			signal: controller.signal,
			headers: { accept: "image/*" },
			redirect: "follow",
		});
		if (!response.ok) return undefined;
		// Redirects are followed, so validate where the request actually landed.
		if (response.url) {
			try {
				if (isPrivateHost(new URL(response.url).hostname)) return undefined;
			} catch {
				return undefined;
			}
		}

		const contentType = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";

		const declared = Number(response.headers.get("content-length") ?? "");
		if (Number.isFinite(declared) && declared > MAX_AVATAR_BYTES) return undefined;

		const buffer = new Uint8Array(await response.arrayBuffer());
		if (buffer.byteLength === 0 || buffer.byteLength > MAX_AVATAR_BYTES) return undefined;

		// Some CDNs label images as octet-stream, so the bytes are checked as well.
		const mime = contentType.startsWith("image/") ? contentType : sniffImageMime(buffer);
		if (!mime) return undefined;
		return toDataUri(mime === "image/jpg" ? "image/jpeg" : mime, buffer);
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Downloads an avatar once per URL and reuses the data URI for half an hour. A
 * failed download is cached briefly so a broken URL is not retried on every refresh.
 */
export async function fetchAvatarDataUri(
	url: string | null | undefined,
	options: AvatarFetchOptions = {},
): Promise<string | undefined> {
	const trimmed = typeof url === "string" ? url.trim() : "";
	if (!trimmed || !isSafeRemoteUrl(trimmed)) return undefined;

	const now = options.now?.() ?? Date.now();
	const cached = cache.get(trimmed);
	if (cached && cached.expiresAt > now) return cached.uri;

	const pending = inFlight.get(trimmed);
	if (pending) return pending;

	const request = download(trimmed, options)
		.then((uri) => {
			const ttl = uri ? AVATAR_TTL_MS : 60_000;
			cache.set(trimmed, { uri, expiresAt: (options.now?.() ?? Date.now()) + ttl });
			return uri;
		})
		.finally(() => inFlight.delete(trimmed));

	inFlight.set(trimmed, request);
	return request;
}

/** Test helper: forget every cached avatar. */
export function clearAvatarCache(): void {
	cache.clear();
	inFlight.clear();
}
