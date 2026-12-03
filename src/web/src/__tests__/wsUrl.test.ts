import { describe, it, expect, vi } from "vitest";
import { buildWebSocketChatUrl } from "@/lib/wsUrl";

describe("buildWebSocketChatUrl", () => {
  it("normalizes API_BASE_URL containing /api/v1 without doubling /api/v1 in dev", () => {
    const onWarn = vi.fn();
    const res = buildWebSocketChatUrl("http://localhost:8000/api/v1", {
      isProd: false,
      pageOrigin: "http://localhost:3000",
      onWarn,
    });

    expect(res).toEqual({
      url: "ws://localhost:8000/api/v1/ws/chat",
      unavailableReason: null,
    });
    expect(onWarn).toHaveBeenCalledTimes(1);
  });

  it("handles trailing slash and avoids double /api/v1 or /ws/chat", () => {
    expect(
      buildWebSocketChatUrl("https://api.campusfolio.ac.id/api/v1/", {
        isProd: true,
        pageOrigin: "https://app.campusfolio.ac.id",
      })
    ).toEqual({
      url: "wss://api.campusfolio.ac.id/api/v1/ws/chat",
      unavailableReason: null,
    });

    expect(
      buildWebSocketChatUrl("https://api.campusfolio.ac.id/api/v1/ws/chat", {
        isProd: true,
        pageOrigin: "https://app.campusfolio.ac.id",
      })
    ).toEqual({
      url: "wss://api.campusfolio.ac.id/api/v1/ws/chat",
      unavailableReason: null,
    });

    expect(
      buildWebSocketChatUrl("https://api.campusfolio.ac.id", {
        isProd: true,
        pageOrigin: "https://app.campusfolio.ac.id",
      })
    ).toEqual({
      url: "wss://api.campusfolio.ac.id/api/v1/ws/chat",
      unavailableReason: null,
    });
  });

  it("disables realtime WS cleanly when production or HTTPS page points to HTTP backend", () => {
    const prodHttp = buildWebSocketChatUrl("http://api.campusfolio.ac.id/api/v1", {
      isProd: true,
      pageOrigin: "http://app.campusfolio.ac.id",
    });
    expect(prodHttp.url).toBeNull();
    expect(prodHttp.unavailableReason).toContain("HTTP non-aman");

    const httpsMixed = buildWebSocketChatUrl("http://localhost:8000/api/v1", {
      isProd: false,
      pageOrigin: "https://app.campusfolio.ac.id",
    });
    expect(httpsMixed.url).toBeNull();
    expect(httpsMixed.unavailableReason).toContain("HTTP non-aman");
  });

  it("resolves relative /api/v1 against window origin", () => {
    const res = buildWebSocketChatUrl("/api/v1", {
      isProd: true,
      pageOrigin: "https://app.campusfolio.ac.id",
    });
    expect(res).toEqual({
      url: "wss://app.campusfolio.ac.id/api/v1/ws/chat",
      unavailableReason: null,
    });
  });
});
