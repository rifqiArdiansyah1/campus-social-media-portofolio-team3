export interface WebSocketUrlResolution {
  url: string | null;
  unavailableReason: string | null;
}

export interface BuildWsUrlOptions {
  isProd?: boolean;
  pageOrigin?: string;
  onWarn?: (message: string) => void;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Membangun URL WebSocket chat (`/api/v1/ws/chat`) dari API_BASE_URL tanpa menggandakan `/api/v1`.
 * Mengembalikan `url: null` disertai `unavailableReason` ketika lingkungan produksi atau halaman HTTPS
 * mencoba memakai endpoint HTTP cleartext (non-TLS), agar UI beralih ke fallback REST polling dengan jelas.
 */
export function buildWebSocketChatUrl(
  apiBaseUrl: string,
  options?: BuildWsUrlOptions
): WebSocketUrlResolution {
  const trimmed = (apiBaseUrl || "").trim();
  if (!trimmed) {
    return {
      url: null,
      unavailableReason: "URL API backend tidak tersedia untuk chat real-time.",
    };
  }

  const isProd = options?.isProd ?? process.env.NODE_ENV === "production";
  const pageOrigin =
    options?.pageOrigin ??
    (typeof window !== "undefined" && window.location?.origin && window.location.origin !== "null"
      ? window.location.origin
      : undefined);

  let parsed: URL;
  try {
    parsed = trimmed.startsWith("/")
      ? pageOrigin
        ? new URL(trimmed, pageOrigin)
        : new URL(`http://localhost:8000${trimmed}`)
      : new URL(trimmed);
  } catch {
    return {
      url: null,
      unavailableReason: "Format URL backend tidak valid untuk koneksi WebSocket.",
    };
  }

  const normalizedHost = parsed.hostname.toLowerCase();
  const isLocalHost = LOCAL_HOSTS.has(normalizedHost);
  const pageIsHttps = Boolean(pageOrigin && pageOrigin.startsWith("https://"));

  const isInsecureScheme = parsed.protocol === "http:" || parsed.protocol === "ws:";
  const isSecureScheme = parsed.protocol === "https:" || parsed.protocol === "wss:";

  if (!isInsecureScheme && !isSecureScheme) {
    return {
      url: null,
      unavailableReason: "Protokol endpoint WebSocket tidak didukung.",
    };
  }

  if (isInsecureScheme && ((isProd && !isLocalHost) || pageIsHttps)) {
    return {
      url: null,
      unavailableReason:
        "Chat real-time tidak tersedia pada koneksi HTTP non-aman; menggunakan sinkronisasi berkala.",
    };
  }

  if (isInsecureScheme && !isProd) {
    const warnMsg =
      "WebSocket chat memakai ws:// cleartext di mode pengembangan. Gunakan HTTPS/WSS untuk build produksi.";
    if (options?.onWarn) {
      options.onWarn(warnMsg);
    } else if (typeof console !== "undefined" && typeof console.warn === "function") {
      console.warn(warnMsg);
    }
  }

  parsed.protocol = isSecureScheme ? "wss:" : "ws:";
  const cleanPath = parsed.pathname.replace(/\/+$/, "");

  if (cleanPath.endsWith("/ws/chat")) {
    parsed.pathname = cleanPath;
  } else if (cleanPath.endsWith("/api/v1")) {
    parsed.pathname = `${cleanPath}/ws/chat`;
  } else if (!cleanPath || cleanPath === "/") {
    parsed.pathname = "/api/v1/ws/chat";
  } else {
    parsed.pathname = `${cleanPath}/api/v1/ws/chat`;
  }

  parsed.search = "";
  parsed.hash = "";

  return {
    url: parsed.toString(),
    unavailableReason: null,
  };
}
