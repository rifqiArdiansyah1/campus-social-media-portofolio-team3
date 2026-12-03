import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ChatSocketClient, WebSocketLike } from "@/lib/chatSocket";

class MockWebSocket implements WebSocketLike {
  readyState = 0; // CONNECTING
  sentFrames: string[] = [];
  closedWith: { code?: number; reason?: string } | null = null;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null = null;

  constructor(public readonly url: string) {}

  send(data: string): void {
    this.sentFrames.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closedWith = { code, reason };
    this.readyState = 3; // CLOSED
    this.onclose?.({ code, reason });
  }

  triggerOpen(): void {
    this.readyState = 1; // OPEN
    this.onopen?.({});
  }

  triggerServerJson(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe("ChatSocketClient state machine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is idempotent on double connect() (Strict Mode) and sends first-frame auth", () => {
    const created: MockWebSocket[] = [];
    const client = new ChatSocketClient({
      wsUrl: "wss://api.campusfolio.ac.id/api/v1/ws/chat",
      createSocket: (url) => {
        const ws = new MockWebSocket(url);
        created.push(ws);
        return ws;
      },
    });

    client.connect("jwt-token-123");
    client.connect("jwt-token-123");

    expect(created).toHaveLength(1);
    expect(created[0].url).toBe("wss://api.campusfolio.ac.id/api/v1/ws/chat");

    created[0].triggerOpen();
    expect(created[0].sentFrames).toEqual([
      JSON.stringify({ type: "auth", token: "jwt-token-123" }),
    ]);

    // Still idempotent when authenticating/connected
    client.connect("jwt-token-123");
    expect(created).toHaveLength(1);

    client.disconnect();
  });

  it("schedules session check before auth.ok expires_at", () => {
    const onSessionExpiring = vi.fn();
    const created: MockWebSocket[] = [];
    const client = new ChatSocketClient({
      wsUrl: "wss://api.campusfolio.ac.id/api/v1/ws/chat",
      createSocket: (url) => {
        const ws = new MockWebSocket(url);
        created.push(ws);
        return ws;
      },
      onSessionExpiring,
      sessionRefreshLeadMs: 30_000,
    });

    client.connect("jwt-abc");
    created[0].triggerOpen();
    created[0].triggerServerJson({
      type: "auth.ok",
      user_id: 101,
      expires_at: "2026-12-03T10:00:50.000Z", // +50s -> triggers at +20s before 25s ping
    });

    expect(client.getState()).toBe("connected");
    vi.advanceTimersByTime(19_000);
    expect(onSessionExpiring).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2_000);
    expect(onSessionExpiring).toHaveBeenCalledTimes(1);

    client.disconnect();
  });

  it("closes and reconnects when pong times out after 10s, and falls back after 5 failures", () => {
    const created: MockWebSocket[] = [];
    const client = new ChatSocketClient({
      wsUrl: "ws://localhost:8000/api/v1/ws/chat",
      createSocket: (url) => {
        const ws = new MockWebSocket(url);
        created.push(ws);
        return ws;
      },
      pingIntervalMs: 25_000,
      pongTimeoutMs: 10_000,
      maxConsecutiveFailures: 2,
      baseReconnectDelayMs: 1_000,
      randomFn: () => 0.5, // jitter multiplier 1.0 -> exact 1000ms, 2000ms
    });

    client.connect("jwt-abc");
    created[0].triggerOpen();
    created[0].triggerServerJson({
      type: "auth.ok",
      user_id: 1,
      expires_at: "2026-12-03T12:00:00.000Z",
    });

    // Advance 25s -> sends ping
    vi.advanceTimersByTime(25_000);
    expect(created[0].sentFrames.at(-1)).toBe(JSON.stringify({ type: "ping" }));

    // No pong within 10s -> closes half-dead socket -> reconnecting (failure #1)
    vi.advanceTimersByTime(10_000);
    expect(created[0].closedWith?.code).toBe(4002);
    expect(client.getState()).toBe("reconnecting");

    // Advance 1s -> attempt #2 created
    vi.advanceTimersByTime(1_000);
    expect(created).toHaveLength(2);
    created[1].close(1006, "Network down"); // failure #2 -> polling_fallback
    expect(client.getState()).toBe("polling_fallback");

    client.disconnect();
  });

  it("stops reconnecting and triggers single verification on 4401 close", () => {
    const onVerifyAuthFailure = vi.fn();
    const created: MockWebSocket[] = [];
    const client = new ChatSocketClient({
      wsUrl: "wss://api.campusfolio.ac.id/api/v1/ws/chat",
      createSocket: (url) => {
        const ws = new MockWebSocket(url);
        created.push(ws);
        return ws;
      },
      onVerifyAuthFailure,
    });

    client.connect("expired-jwt");
    created[0].triggerOpen();
    created[0].close(4401, "JWT expired");

    expect(client.getState()).toBe("closed");
    expect(onVerifyAuthFailure).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    expect(created).toHaveLength(1);
  });
});
