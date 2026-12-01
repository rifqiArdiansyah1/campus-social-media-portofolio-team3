import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ChatSocketClient, WebSocketLike, WS_READY_STATE } from '../utils/chatSocket';

class MockWebSocket implements WebSocketLike {
  public readyState: number = WS_READY_STATE.CONNECTING;
  public onopen: ((ev?: any) => void) | null = null;
  public onmessage: ((ev: { data: string }) => void) | null = null;
  public onerror: ((ev?: any) => void) | null = null;
  public onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  public sent: string[] = [];
  public closeCalls: { code?: number; reason?: string }[] = [];

  constructor(public readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closeCalls.push({ code, reason });
    this.readyState = WS_READY_STATE.CLOSED;
    this.onclose?.({ code, reason });
  }

  simulateOpen(): void {
    this.readyState = WS_READY_STATE.OPEN;
    this.onopen?.();
  }

  simulateMessage(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('ChatSocketClient State Machine (Fake Timers)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends first-frame JWT auth on open, transitions to connected on auth.ok, and resets backoff', () => {
    const sockets: MockWebSocket[] = [];
    const statuses: string[] = [];
    const client = new ChatSocketClient({
      getUrl: () => 'wss://api.example.com/api/v1/ws/chat',
      getToken: () => 'jwt-token-123',
      verifySession: async () => true,
      onSessionExpired: vi.fn(),
      onEvent: vi.fn(),
      onStatusChange: (s) => statuses.push(s),
      createWebSocket: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      randomFn: () => 0.5, // neutral 1.0x jitter
      baseBackoffMs: 1_000,
    });

    client.start();
    expect(sockets).toHaveLength(1);
    expect(statuses).toContain('connecting');

    sockets[0].simulateOpen();
    expect(JSON.parse(sockets[0].sent[0])).toEqual({ type: 'auth', token: 'jwt-token-123' });

    // Simulate transient drop before auth.ok, expect reconnect after 1000ms
    sockets[0].close(1006, 'Drop');
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);

    // Second connection authenticates cleanly -> resets backoff attempt counter
    sockets[1].simulateOpen();
    sockets[1].simulateMessage({
      type: 'auth.ok',
      user_id: 1,
      expires_at: '2026-12-01T12:00:00Z',
    });
    expect(client.getStatus()).toBe('connected');

    // Dropping again later must restart at base 1000ms instead of 2000ms
    sockets[1].close(1006, 'Drop again');
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    client.stop();
  });

  it('closes dead half-open socket when pong is not received within 10s', () => {
    const sockets: MockWebSocket[] = [];
    const client = new ChatSocketClient({
      getUrl: () => 'wss://api.example.com/api/v1/ws/chat',
      getToken: () => 'jwt-ok',
      verifySession: async () => true,
      onSessionExpired: vi.fn(),
      onEvent: vi.fn(),
      createWebSocket: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      heartbeatIntervalMs: 25_000,
      pongTimeoutMs: 10_000,
      randomFn: () => 0.5,
    });

    client.start();
    sockets[0].simulateOpen();
    sockets[0].simulateMessage({ type: 'auth.ok', user_id: 1, expires_at: '2026-12-01T12:00:00Z' });

    // Heartbeat ping goes out at 25s
    vi.advanceTimersByTime(25_000);
    expect(sockets[0].sent.some((raw) => JSON.parse(raw).type === 'ping')).toBe(true);

    // Healthy pong clears timeout
    sockets[0].simulateMessage({ type: 'pong', timestamp: '2026-12-01T12:00:25Z' });
    vi.advanceTimersByTime(10_500);
    expect(sockets).toHaveLength(1);

    // Next heartbeat at 50s total (remaining 14.5s) WITHOUT pong triggers forced reconnect at +10s
    vi.advanceTimersByTime(14_500);
    expect(sockets[0].sent.filter((raw) => JSON.parse(raw).type === 'ping')).toHaveLength(2);

    vi.advanceTimersByTime(10_000);
    expect(sockets[0].closeCalls[0]?.code).toBe(4000);
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
    client.stop();
  });

  it('does NOT reconnect on 4401, verifies /auth/me once, and calls onSessionExpired when invalid', async () => {
    const sockets: MockWebSocket[] = [];
    const verifySession = vi.fn().mockResolvedValue(false);
    const onSessionExpired = vi.fn();

    const client = new ChatSocketClient({
      getUrl: () => 'wss://api.example.com/api/v1/ws/chat',
      getToken: () => 'expired-token',
      verifySession,
      onSessionExpired,
      onEvent: vi.fn(),
      createWebSocket: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
    });

    client.start();
    sockets[0].simulateOpen();
    sockets[0].close(4401, 'Expired JWT');

    await Promise.resolve();
    await Promise.resolve();

    expect(verifySession).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    // Advance plenty of time -> must stay stopped and NEVER reconnect automatically
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(client.getStatus()).toBe('disconnected');
  });

  it('enters polling_fallback after 4 failures with jittered backoff and handles AppState lifecycle', () => {
    const sockets: MockWebSocket[] = [];
    const onForegroundSync = vi.fn();

    const client = new ChatSocketClient({
      getUrl: () => 'wss://api.example.com/api/v1/ws/chat',
      getToken: () => 'jwt',
      verifySession: async () => true,
      onSessionExpired: vi.fn(),
      onEvent: vi.fn(),
      onForegroundSync,
      createWebSocket: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      randomFn: () => 0.5, // factor 1.0 -> exact 1s, 2s, 4s
      maxConsecutiveFailures: 4,
      baseBackoffMs: 1_000,
      fallbackRetryMs: 30_000,
    });

    client.start();
    sockets[0].close(1006); // fail #1 -> retry in 1s
    vi.advanceTimersByTime(1_000);
    sockets[1].close(1006); // fail #2 -> retry in 2s
    vi.advanceTimersByTime(2_000);
    sockets[2].close(1006); // fail #3 -> retry in 4s
    vi.advanceTimersByTime(4_000);
    sockets[3].close(1006); // fail #4 -> enters polling_fallback!

    expect(client.getStatus()).toBe('polling_fallback');

    // Background pauses any pending retry, Foreground resumes & syncs immediately
    client.handleAppStateChange('background');
    expect(client.getStatus()).toBe('disconnected');
    vi.advanceTimersByTime(40_000);
    expect(sockets).toHaveLength(4);

    client.handleAppStateChange('active');
    expect(onForegroundSync).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(5);
    client.stop();
  });
});
