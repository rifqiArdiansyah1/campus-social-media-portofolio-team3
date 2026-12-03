export type NotificationVisualTone =
  | "emerald"
  | "amber"
  | "rose"
  | "sky"
  | "indigo"
  | "teal"
  | "slate";

export type NotificationIconKind =
  | "check_circle"
  | "alert_circle"
  | "shield_alert"
  | "file_check"
  | "users"
  | "heart"
  | "comment"
  | "message"
  | "bell";

export interface NotificationVisualMeta {
  iconKind: NotificationIconKind;
  tone: NotificationVisualTone;
  badgeClassName: string;
}

const KNOWN_NOTIFICATION_VISUALS: Record<string, NotificationVisualMeta> = {
  // v1 types (10)
  moderasi_disetujui: {
    iconKind: "check_circle",
    tone: "emerald",
    badgeClassName: "bg-emerald-50 text-emerald-600",
  },
  skpi_terverifikasi: {
    iconKind: "check_circle",
    tone: "emerald",
    badgeClassName: "bg-emerald-50 text-emerald-600",
  },
  pertemanan_diterima: {
    iconKind: "check_circle",
    tone: "emerald",
    badgeClassName: "bg-emerald-50 text-emerald-600",
  },
  moderasi_revisi: {
    iconKind: "alert_circle",
    tone: "amber",
    badgeClassName: "bg-amber-50 text-amber-600",
  },
  moderasi_ditolak: {
    iconKind: "shield_alert",
    tone: "rose",
    badgeClassName: "bg-rose-50 text-rose-600",
  },
  moderasi_takedown: {
    iconKind: "shield_alert",
    tone: "rose",
    badgeClassName: "bg-rose-50 text-rose-600",
  },
  skpi_ditolak: {
    iconKind: "shield_alert",
    tone: "rose",
    badgeClassName: "bg-rose-50 text-rose-600",
  },
  laporan_selesai: {
    iconKind: "file_check",
    tone: "sky",
    badgeClassName: "bg-sky-50 text-sky-600",
  },
  laporan_diabaikan: {
    iconKind: "file_check",
    tone: "sky",
    badgeClassName: "bg-sky-50 text-sky-600",
  },
  pertemanan_baru: {
    iconKind: "users",
    tone: "indigo",
    badgeClassName: "bg-indigo-50 text-indigo-600",
  },

  // v2 types (9)
  post_disukai: {
    iconKind: "heart",
    tone: "rose",
    badgeClassName: "bg-rose-50 text-rose-600",
  },
  komentar_baru: {
    iconKind: "comment",
    tone: "indigo",
    badgeClassName: "bg-indigo-50 text-indigo-600",
  },
  komentar_balasan: {
    iconKind: "comment",
    tone: "indigo",
    badgeClassName: "bg-indigo-50 text-indigo-600",
  },
  komentar_disetujui: {
    iconKind: "check_circle",
    tone: "emerald",
    badgeClassName: "bg-emerald-50 text-emerald-600",
  },
  komentar_ditolak: {
    iconKind: "alert_circle",
    tone: "amber",
    badgeClassName: "bg-amber-50 text-amber-600",
  },
  komentar_takedown: {
    iconKind: "shield_alert",
    tone: "rose",
    badgeClassName: "bg-rose-50 text-rose-600",
  },
  pesan_kolaborasi_baru: {
    iconKind: "message",
    tone: "teal",
    badgeClassName: "bg-teal-50 text-teal-700",
  },
  permintaan_pesan_baru: {
    iconKind: "message",
    tone: "indigo",
    badgeClassName: "bg-indigo-50 text-indigo-600",
  },
  permintaan_pesan_diterima: {
    iconKind: "message",
    tone: "emerald",
    badgeClassName: "bg-emerald-50 text-emerald-600",
  },
};

const FALLBACK_VISUAL: NotificationVisualMeta = {
  iconKind: "bell",
  tone: "slate",
  badgeClassName: "bg-slate-50 text-slate-600",
};

/**
 * Mengembalikan metadata visual ikon notifikasi secara aman (mendukung jenis tak dikenal).
 */
export function getNotificationVisualMeta(jenis?: string | null): NotificationVisualMeta {
  if (!jenis) return FALLBACK_VISUAL;
  return KNOWN_NOTIFICATION_VISUALS[jenis] ?? FALLBACK_VISUAL;
}

export interface NotificationLinkTarget {
  jenis?: string | null;
  tautan?: string | null;
  ref_type?: string | null;
  ref_id?: number | null;
}

/**
 * Memvalidasi dan menormalisasi tautan notifikasi internal berbasis origin (`window.location.origin`),
 * menolak URL eksternal maupun bypass protokol-relatif seperti `//evil.com`, `/\evil.com`, dan `/%2F%2Fevil.com`.
 */
export function resolveNotificationHref(
  item: NotificationLinkTarget,
  origin?: string
): string | null {
  const raw = item.tautan?.trim();
  if (!raw || !raw.startsWith("/")) {
    return null;
  }

  if (/[\x00-\x1f\x7f\\]/.test(raw) || raw.startsWith("//")) {
    return null;
  }

  // Decode bertahap untuk mendeteksi encoded slash/backslash bypass seperti /%2F%2Fevil.com
  let decoded = raw;
  try {
    for (let i = 0; i < 2; i += 1) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch {
    return null;
  }

  if (/[\x00-\x1f\x7f\\]/.test(decoded) || decoded.startsWith("//")) {
    return null;
  }

  const baseOrigin =
    origin ||
    (typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin !== "null"
      ? window.location.origin
      : "http://localhost:3000");

  let parsed: URL;
  try {
    parsed = new URL(raw, baseOrigin);
  } catch {
    return null;
  }

  if (parsed.origin !== baseOrigin || parsed.pathname.startsWith("//")) {
    return null;
  }

  if (
    item.ref_type === "comment" &&
    typeof item.ref_id === "number" &&
    Number.isFinite(item.ref_id) &&
    parsed.pathname.startsWith("/posts/")
  ) {
    parsed.searchParams.set("focusCommentId", String(item.ref_id));
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
