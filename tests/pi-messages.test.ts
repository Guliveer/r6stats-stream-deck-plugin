import { describe, expect, it } from "vitest";

import { parsePiRequest } from "../src/actions/pi-messages";

describe("parsePiRequest", () => {
	it("accepts the supported events", () => {
		expect(parsePiRequest({ event: "context" })).toEqual({ event: "context" });
		expect(parsePiRequest({ event: "validate", requestId: "7" })).toEqual({ event: "validate", requestId: "7" });
		expect(parsePiRequest({ event: "refresh" })).toEqual({ event: "refresh" });
		// The API-key panel is gone, so its old message is rejected like any unknown event.
		expect(parsePiRequest({ event: "clear-api-key" })).toBeNull();
	});

	it("requires a username and platform for searches", () => {
		expect(parsePiRequest({ event: "search-profiles", username: "  ", platform: "pc" })).toBeNull();
		expect(parsePiRequest({ event: "search-profiles", username: "KingGeorge" })).toBeNull();
		expect(parsePiRequest({ event: "search-profiles", username: " KingGeorge ", platform: "pc" })).toEqual({
			event: "search-profiles",
			username: "KingGeorge",
			platform: "pc",
		});
	});

	it("rejects unknown events and non-objects", () => {
		expect(parsePiRequest(undefined)).toBeNull();
		expect(parsePiRequest("context")).toBeNull();
		expect(parsePiRequest({ event: "delete-everything" })).toBeNull();
	});
});
