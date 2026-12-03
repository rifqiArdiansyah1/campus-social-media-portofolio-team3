import type { WsServerFrame } from "@/types/api";

export type ChatSocketState =
  | "idle"
  | "connecting"
  | "authenticating"
  | "connected"
  | "reconnecting"
  | "polling_fallback"
  | "closed";

export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface ChatSocketClientOptions {
  wsUrl: string;
  createSocket?: WebSocketFactory;
  onStateChange?: (state: ChatSocketState) => void;
  onEvent?: (event: WsServerFrame) => void;
  onVerifyAuthFailure?: () => Promise<void> | void;
  onSessionExpiring?: () => Promise<void> | void;
  pingIntervalMs?: number;
  pongTimeoutMs?: number;
  maxConsecutiveFailures?: number;
  baseReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  stabilityResetMs?: number;
  sessionRefreshLeadMs?: number;
  randomFn?: () => number;
}

const WS_OPEN = 1;

/**
 * Pure TypeScript WebSocket state machine untuk DM real-time CampusFolio.
 * - Idempoten saat `connect(token)` dipanggil ganda (React 18 Strict Mode).
 * - First-frame auth `{ type: "auth", token }` (tanpa token di query string).
 * - Heartbeat ping 25 detik + pong timeout 10 detik.
 * - Penjadwalan cek sesi sebelum `expires_at` dari frame `auth.ok`.
 * - Penutupan 4401 memicu 1x `/auth/me` tanpa reconnect loop.
 */
export class ChatSocketClient {
  private readonly wsUrl: string;
  private readonly createSocket: WebSocketFactory;
  private readonly onStateChange?: (state: ChatSocketState) => void;
  private readonly onEvent?: (event: WsServerFrame) => void;
  private readonly onVerifyAuthFailure?: () => Promise<void> | void;
  private readonly onSessionExpiring?: () => Promise<void> | void;

  private readonly pingIntervalMs: number;
  private readonly pongTimeoutMs: number;
  private readonly maxConsecutiveFailures: number;
  private readonly baseReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly stabilityResetMs: number;
  private readonly sessionRefreshLeadMs: number;
  private readonly randomFn: () => number;

  private socket: WebSocketLike | null = null;
  private state: ChatSocketState = "idle";
  private currentToken: string | null = null;
  private consecutiveFailures = 0;
  private manuallyDisconnected = false;
  private checkingAuthFailure = false;

  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stabilityTimer: ReturnType<typeof setTimeout> | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: ChatSocketClientOptions) {
    this.wsUrl = options.wsUrl;
    this.createSocket =
      options.createSocket ??
      ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
    this.onStateChange = options.onStateChange;
    this.onEvent = options.onEvent;
    this.onVerifyAuthFailure = options.onVerifyAuthFailure;
    this.onSessionExpiring = options.onSessionExpiring;

    this.pingIntervalMs = options.pingIntervalMs ?? 25_000;
    this.pongTimeoutMs = options.pongTimeoutMs ?? 10_000;
    this.maxConsecutiveFailures = options.maxConsecutiveFailures ?? 5;
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? 1_000;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 30_000;
    this.stabilityResetMs = options.stabilityResetMs ?? 15_000;
    this.sessionRefreshLeadMs = options.sessionRefreshLeadMs ?? 30_000;
    this.randomFn = options.randomFn ?? Math.random;
  }

  getState(): ChatSocketState {
    return this.state;
  }

  private setState(next: ChatSocketState): void {
    if (this.state === next) return;
    this.state = next;
    this.onStateChange?.(next);
  }

  /**
   * Idempoten terhadap panggilan berulang dengan token sama (Strict Mode safe).
   */
  connect(token: string): void {
    if (!token) return;
    const isAlreadyActive =
      this.socket !== null &&
      this.currentToken === token &&
      (this.state === "connecting" ||
        this.state === "authenticating" ||
        this.state === "connected");
    if (isAlreadyActive) {
      return;
    }

    if (this.socket && this.currentToken !== token) {
      this.cleanupSocketOnly();
    }

    this.currentToken = token;
    this.manuallyDisconnected = false;
    this.checkingAuthFailure = false;
    this.clearReconnectTimer();
    this.openSocket();
  }

  disconnect(): void {
    this.manuallyDisconnected = true;
    this.currentToken = null;
    this.consecutiveFailures = 0;
    this.clearAllTimers();
    this.cleanupSocketOnly();
    this.setState("closed");
  }

  reconnectNow(): void {
    if (this.manuallyDisconnected || !this.currentToken) return;
    if (
      this.state === "connected" ||
      this.state === "connecting" ||
      this.state === "authenticating"
    ) {
      return;
    }
    this.clearReconnectTimer();
    this.consecutiveFailures = 0;
    this.openSocket();
  }

  sendRead(conversationId: number, lastReadMessageId: number): boolean {
    if (
      this.state !== "connected" ||
      !this.socket ||
      this.socket.readyState !== WS_OPEN ||
      !Number.isFinite(conversationId) ||
      !Number.isFinite(lastReadMessageId) ||
      lastReadMessageId < 1
    ) {
      return false;
    }
    try {
      this.socket.send(
        JSON.stringify({
          type: "read",
          conversation_id: conversationId,
          last_read_message_id: lastReadMessageId,
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  private openSocket(): void {
    if (this.manuallyDisconnected || !this.currentToken) return;

    this.clearHeartbeatTimers();
    this.clearExpiryTimer();
    this.cleanupSocketOnly();
    this.setState("connecting");

    let sock: WebSocketLike;
    try {
      sock = this.createSocket(this.wsUrl);
    } catch {
      this.handleUnexpectedClose();
      return;
    }

    this.socket = sock;

    sock.onopen = () => {
      if (this.socket !== sock || this.manuallyDisconnected || !this.currentToken) return;
      this.setState("authenticating");
      try {
        sock.send(JSON.stringify({ type: "auth", token: this.currentToken }));
      } catch {
        sock.close(4000, "Failed sending auth frame");
      }
    };

    sock.onmessage = (event) => {
      if (this.socket !== sock || this.manuallyDisconnected) return;
      this.clearPongTimeoutTimer();

      let parsed: WsServerFrame;
      try {
        parsed = JSON.parse(event.data) as WsServerFrame;
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== "object" || !("type" in parsed)) return;

      if (parsed.type === "auth.ok") {
        this.setState("connected");
        this.scheduleHeartbeat();
        this.scheduleStabilityReset();
        this.scheduleSessionExpiryCheck(parsed.expires_at);
      }

      this.onEvent?.(parsed);
    };

    sock.onerror = () => {
      // Penanganan reconnect dilakukan konsisten di onclose
    };

    sock.onclose = (closeEvent) => {
      if (this.socket !== sock) return;
      this.socket = null;
      this.clearHeartbeatTimers();
      this.clearStabilityTimer();
      this.clearExpiryTimer();

      if (this.manuallyDisconnected) {
        this.setState("closed");
        return;
      }

      if (closeEvent?.code === 4401) {
        this.setState("closed");
        this.currentToken = null;
        if (!this.checkingAuthFailure) {
          this.checkingAuthFailure = true;
          void this.onVerifyAuthFailure?.();
        }
        return;
      }

      this.handleUnexpectedClose();
    };
  }

  private scheduleHeartbeat(): void {
    this.clearHeartbeatTimers();
    this.pingTimer = setInterval(() => {
      if (
        this.state !== "connected" ||
        !this.socket ||
        this.socket.readyState !== WS_OPEN
      ) {
        return;
      }
      try {
        this.socket.send(JSON.stringify({ type: "ping" }));
        this.clearPongTimeoutTimer();
        this.pongTimeoutTimer = setTimeout(() => {
          // Koneksi setengah mati: tidak ada pong/frame dalam 10 detik
          if (this.socket) {
            try {
              this.socket.close(4002, "Pong heartbeat timeout");
            } catch {
              this.handleUnexpectedClose();
            }
          }
        }, this.pongTimeoutMs);
      } catch {
        this.handleUnexpectedClose();
      }
    }, this.pingIntervalMs);
  }

  private scheduleStabilityReset(): void {
    this.clearStabilityTimer();
    this.stabilityTimer = setTimeout(() => {
      if (this.state === "connected") {
        this.consecutiveFailures = 0;
      }
    }, this.stabilityResetMs);
  }

  private scheduleSessionExpiryCheck(expiresAtIso?: string): void {
    this.clearExpiryTimer();
    if (!expiresAtIso || !this.onSessionExpiring) return;

    const expiryMs = Date.parse(expiresAtIso);
    if (!Number.isFinite(expiryMs)) return;

    const waitMs = Math.max(0, expiryMs - Date.now() - this.sessionRefreshLeadMs);
    this.expiryTimer = setTimeout(() => {
      if (!this.manuallyDisconnected && this.state === "connected") {
        void this.onSessionExpiring?.();
      }
    }, waitMs);
  }

  private handleUnexpectedClose(): void {
    if (this.manuallyDisconnected || !this.currentToken) {
      this.setState("closed");
      return;
    }

    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.maxConsecutiveFailures) {
      this.setState("polling_fallback");
      return;
    }

    this.setState("reconnecting");
    const exponent = Math.max(0, this.consecutiveFailures - 1);
    const rawDelay = Math.min(
      this.maxReconnectDelayMs,
      this.baseReconnectDelayMs * Math.pow(2, exponent)
    );
    const jitterMultiplier = 0.75 + 0.5 * this.randomFn();
    const delayMs = Math.round(rawDelay * jitterMultiplier);

    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.openSocket();
    }, delayMs);
  }

  private cleanupSocketOnly(): void {
    if (!this.socket) return;
    const sock = this.socket;
    this.socket = null;
    sock.onopen = null;
    sock.onmessage = null;
    sock.onerror = null;
    sock.onclose = null;
    try {
      sock.close(1000, "Client cleanup");
    } catch {
      // Ignore close error on cleanup
    }
  }

  private clearPongTimeoutTimer(): void {
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private clearHeartbeatTimers(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.clearPongTimeoutTimer();
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearStabilityTimer(): void {
    if (this.stabilityTimer) {
      clearTimeout(this.stabilityTimer);
      this.stabilityTimer = null;
    }
  }

  private clearExpiryTimer(): void {
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearHeartbeatTimers();
    this.clearReconnectTimer();
    this.clearStabilityTimer();
    this.clearExpiryTimer();
  }
}
