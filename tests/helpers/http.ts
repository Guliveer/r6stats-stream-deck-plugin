import { vi } from "vitest";

export interface RecordedRequest {
	url: string;
	headers: Record<string, string>;
	signal: AbortSignal | undefined;
}

export interface MockResponseInit {
	status?: number;
	headers?: Record<string, string>;
	/** Raw body; defaults to the JSON encoding of `body`. */
	rawBody?: string;
	body?: unknown;
}

export function jsonResponse(init: MockResponseInit = {}): Response {
	const status = init.status ?? 200;
	const headers = { "content-type": "application/json", ...(init.headers ?? {}) };
	const body = init.rawBody ?? JSON.stringify(init.body ?? {});
	return new Response(status === 204 ? null : body, { status, headers });
}

/** A fetch stand-in that records requests and replays queued responses. */
export function createFetchMock(responses: Array<Response | (() => Response | Promise<Response>)>) {
	const requests: RecordedRequest[] = [];
	let index = 0;

	const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
		const headers = (init?.headers ?? {}) as Record<string, string>;
		requests.push({ url, headers, signal: init?.signal ?? undefined });
		const next = responses[Math.min(index, responses.length - 1)];
		index += 1;
		if (!next) throw new Error("No mock response configured");
		return typeof next === "function" ? next() : next;
	});

	return {
		fetchImpl: fetchImpl as unknown as (input: string, init?: RequestInit) => Promise<Response>,
		requests,
		get callCount() {
			return fetchImpl.mock.calls.length;
		},
	};
}

export function queryOf(url: string): URLSearchParams {
	return new URL(url).searchParams;
}
