import { describe, it, expect } from "vitest";
import {
  getNotificationVisualMeta,
  resolveNotificationHref,
} from "@/lib/notificationRouter";

describe("notificationRouter (v2 + origin link security)", () => {
  const origin = "https://app.campusfolio.ac.id";

  it("maps v1, v2, and unknown notification types safely", () => {
    expect(getNotificationVisualMeta("post_disukai").iconKind).toBe("heart");
    expect(getNotificationVisualMeta("komentar_baru").iconKind).toBe("comment");
    expect(getNotificationVisualMeta("komentar_balasan").iconKind).toBe("comment");
    expect(getNotificationVisualMeta("komentar_disetujui").iconKind).toBe("check_circle");
    expect(getNotificationVisualMeta("komentar_ditolak").iconKind).toBe("alert_circle");
    expect(getNotificationVisualMeta("komentar_takedown").iconKind).toBe("shield_alert");
    expect(getNotificationVisualMeta("pesan_kolaborasi_baru").iconKind).toBe("message");
    expect(getNotificationVisualMeta("permintaan_pesan_baru").iconKind).toBe("message");
    expect(getNotificationVisualMeta("permintaan_pesan_diterima").iconKind).toBe("message");
    expect(getNotificationVisualMeta("jenis_masa_depan_tidak_dikenal").iconKind).toBe("bell");
  });

  it("resolves valid internal links and appends focusCommentId for comment refs", () => {
    expect(
      resolveNotificationHref(
        {
          jenis: "komentar_balasan",
          tautan: "/posts/42",
          ref_type: "comment",
          ref_id: 99,
        },
        origin
      )
    ).toBe("/posts/42?focusCommentId=99");

    expect(
      resolveNotificationHref(
        {
          jenis: "pesan_kolaborasi_baru",
          tautan: "/messages?conversationId=15",
          ref_type: "message",
          ref_id: 300,
        },
        origin
      )
    ).toBe("/messages?conversationId=15");
  });

  it("rejects protocol-relative, backslash, encoded slash, and external links", () => {
    expect(resolveNotificationHref({ tautan: "//evil.com" }, origin)).toBeNull();
    expect(resolveNotificationHref({ tautan: "/\\evil.com" }, origin)).toBeNull();
    expect(resolveNotificationHref({ tautan: "/%2F%2Fevil.com" }, origin)).toBeNull();
    expect(resolveNotificationHref({ tautan: "/%5Cevil.com" }, origin)).toBeNull();
    expect(resolveNotificationHref({ tautan: "https://evil.com/posts/1" }, origin)).toBeNull();
    expect(resolveNotificationHref({ tautan: "javascript:alert(1)" }, origin)).toBeNull();
    expect(resolveNotificationHref({ tautan: null }, origin)).toBeNull();
  });
});
