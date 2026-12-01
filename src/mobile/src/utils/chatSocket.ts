import type { WsClientFrame, WsServerFrame } from '../api/types';

export type ChatConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'polling_fallback';

export type AppLifecycleState = 'active' | 'background' | 'inactive' | 'unknown' | 'extension';

export interface WebSocketLike {
  readyState: number;
  onopen: ((ev?: any) => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: ((ev?: any) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface ChatSocketOptions {
  getUrl: () => string;
  getToken: () => string | null;
  verifySession: () => Promise<boolean>;
  onSessionExpired: () => void;
  onEvent: (event: WsServerFrame) => void;
  onStatusChange?: (status: ChatConnectionStatus) => void;
  onForegroundSync?: () => void;
  createWebSocket?: WebSocketFactory;
  randomFn?: () => number;
  heartbeatIntervalMs?: number;
  pongTimeoutMs?: number;
  maxConsecutiveFailures?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  fallbackRetryMs?: number;
}

export const WS_READY_STATE = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
} as const;

/**
 * Pure TypeScript WebSocket manager for CampusFolio real-time DM.
 * Handles first-frame JWT auth, 25s ping / 10s pong timeout dead-socket detection,
 * exponential backoff with jitter, 4401 single /auth/me verification, and AppState transitions.
 */
export class ChatSocketClient {
  private readonly options: Required<
    Omit<
      ChatSocketOptions,
      'onStatusChange' | 'onForegroundSync'
    >
  > &
    Pick<ChatSocketOptions, 'onStatusChange' | 'onForegroundSync'>;

  private socket: WebSocketLike | null = null;
  private status: ChatConnectionStatus = 'disconnected';
  private isStarted = false;
  private isAppActive = true;
  private isVerifyingAuth = false;
  private authenticated = false;
  private consecutiveFailures = 0;

  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: ChatSocketOptions) {
    this.options = {
      ...options,
      createWebSocket:
        options.createWebSocket ?? ((url: string) => new WebSocket(url) as unknown as WebSocketLike),
      randomFn: options.randomFn ?? Math.random,
      heartbeatIntervalMs: options.heartbeatIntervalMs ?? 25_000,
      pongTimeoutMs: options.pongTimeoutMs ?? 10_000,
      maxConsecutiveFailures: options.maxConsecutiveFailures ?? 4,
      baseBackoffMs: options.baseBackoffMs ?? 1_000,
      maxBackoffMs: options.maxBackoffMs ?? 30_000,
      fallbackRetryMs: options.fallbackRetryMs ?? 30_000,
    };
  }

  public getStatus(): ChatConnectionStatus {
    return this.status;
  }

  public start(): void {
    this.isStarted = true;
    this.consecutiveFailures = 0;
    if (this.isAppActive) {
      this.connect();
    }
  }

  public stop(): void {
    this.isStarted = false;
    this.clearAllTimers();
    this.teardownSocket(1000, 'Client stopped');
    this.setStatus('disconnected');
  }

  public sendFrame(frame: WsClientFrame): boolean {
    if (!this.socket || this.socket.readyState !== WS_READY_STATE.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(frame));
    return true;
  }

  public handleAppStateChange(nextState: AppLifecycleState): void {
    const wasActive = this.isAppActive;
    const nowActive = nextState === 'active';
    this.isAppActive = nowActive;

    if (!nowActive) {
      this.clearAllTimers();
      this.teardownSocket(1000, 'App backgrounded');
      if (this.isStarted) {
        this.setStatus('disconnected');
      }
      return;
    }

    if (!wasActive && nowActive && this.isStarted) {
      this.consecutiveFailures = 0;
      this.clearReconnectTimer();
      this.options.onForegroundSync?.();
      this.connect();
    }
  }

  private setStatus(next: ChatConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.options.onStatusChange?.(next);
  }

  private connect(): void {
    if (!this.isStarted || !this.isAppActive || this.isVerifyingAuth) return;
    if (
      this.socket &&
      (this.socket.readyState === WS_READY_STATE.CONNECTING ||
        this.socket.readyState === WS_READY_STATE.OPEN)
    ) {
      return;
    }

    const token = this.options.getToken();
    if (!token) {
      this.setStatus('disconnected');
      return;
    }

    let url: string;
    try {
      url = this.options.getUrl();
    } catch {
      this.setStatus('polling_fallback');
      return;
    }

    this.authenticated = false;
    this.setStatus(
      this.consecutiveFailures >= this.options.maxConsecutiveFailures
        ? 'polling_fallback'
        : 'connecting'
    );

    const ws = this.options.createWebSocket(url);
    this.socket = ws;

    ws.onopen = () => {
      if (this.socket !== ws || !this.isStarted) return;
      const latestToken = this.options.getToken();
      if (!latestToken) {
        this.teardownSocket(1000, 'Missing token');
        return;
      }
      ws.send(JSON.stringify({ type: 'auth', token: latestToken } satisfies WsClientFrame));
    };

    ws.onmessage = (ev) => {
      if (this.socket !== ws) return;
      let parsed: WsServerFrame;
      try {
        parsed = JSON.parse(ev.data) as WsServerFrame;
      } catch {
        return;
      }

      if (parsed.type === 'auth.ok') {
        this.authenticated = true;
        this.consecutiveFailures = 0;
        this.setStatus('connected');
        this.scheduleHeartbeat();
      } else if (parsed.type === 'pong') {
        this.clearPongTimeoutTimer();
      }

      this.options.onEvent(parsed);
    };

    ws.onerror = () => {
      // Close event handles backoff & transition deterministically
    };

    ws.onclose = (ev) => {
      if (this.socket !== ws) return;
      this.socket = null;
      this.authenticated = false;
      this.clearHeartbeatTimers();

      if (!this.isStarted || !this.isAppActive) {
        return;
      }

      if (ev?.code === 4401) {
        void this.handleUnauthorizedClose();
        return;
      }

      this.consecutiveFailures += 1;
      this.scheduleReconnect();
    };
  }

  private async handleUnauthorizedClose(): Promise<void> {
    if (this.isVerifyingAuth) return;
    this.isVerifyingAuth = true;
    this.clearAllTimers();
    this.isStarted = false;
    this.setStatus('disconnected');

    try {
      const valid = await this.options.verifySession();
      if (!valid) {
        this.options.onSessionExpired();
      }
    } catch {
      this.options.onSessionExpired();
    } finally {
      this.isVerifyingAuth = false;
    }
  }

  private scheduleHeartbeat(): void {
    this.clearHeartbeatTimer();
    this.heartbeatTimer = setTimeout(() => {
      if (!this.socket || !this.authenticated || this.socket.readyState !== WS_READY_STATE.OPEN) {
        return;
      }
      const sent = this.sendFrame({ type: 'ping' });
      if (sent) {
        this.startPongTimeout();
        this.scheduleHeartbeat();
      }
    }, this.options.heartbeatIntervalMs);
  }

  private startPongTimeout(): void {
    this.clearPongTimeoutTimer();
    this.pongTimeoutTimer = setTimeout(() => {
      // Half-open dead cellular connection detected: force close & reconnect
      const staleSocket = this.socket;
      this.socket = null;
      this.authenticated = false;
      this.clearHeartbeatTimers();
      if (staleSocket) {
        staleSocket.onopen = null;
        staleSocket.onmessage = null;
        staleSocket.onerror = null;
        staleSocket.onclose = null;
        try {
          staleSocket.close(4000, 'Pong timeout');
        } catch {
          // ignore close failure
        }
      }
      if (this.isStarted && this.isAppActive) {
        this.consecutiveFailures += 1;
        this.scheduleReconnect();
      }
    }, this.options.pongTimeoutMs);
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    if (!this.isStarted || !this.isAppActive || this.isVerifyingAuth) return;

    const inFallback = this.consecutiveFailures >= this.options.maxConsecutiveFailures;
    if (inFallback) {
      this.setStatus('polling_fallback');
    }

    const attemptIndex = Math.max(0, this.consecutiveFailures - 1);
    const rawExp = Math.min(
      this.options.maxBackoffMs,
      this.options.baseBackoffMs * Math.pow(2, attemptIndex)
    );
    const jitterFactor = 0.7 + this.options.randomFn() * 0.6;
    const delayMs = inFallback
      ? this.options.fallbackRetryMs
      : Math.round(rawExp * jitterFactor);

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delayMs);
  }

  private teardownSocket(code: number, reason: string): void {
    const cur = this.socket;
    this.socket = null;
    this.authenticated = false;
    if (cur) {
      cur.onopen = null;
      cur.onmessage = null;
      cur.onerror = null;
      cur.onclose = null;
      try {
        if (
          cur.readyState === WS_READY_STATE.CONNECTING ||
          cur.readyState === WS_READY_STATE.OPEN
        ) {
          cur.close(code, reason);
        }
      } catch {
        // ignore close failure
      }
    }
  }

  private clearHeartbeatTimer(): void {
    if (this.heartbeatTimer) {
      clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearHeartbeatTimers(): void {
    this.clearHeartbeatTimer();
    this.clearPongTimeoutTimer();
  }

  private clearPongTimeoutTimer(): void {
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearHeartbeatTimers();
    this.clearReconnectTimer();
  }
}
