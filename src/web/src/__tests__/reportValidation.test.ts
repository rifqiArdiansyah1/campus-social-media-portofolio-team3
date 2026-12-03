import { describe, it, expect } from "vitest";
import { buildReportCreatePayload, validateReportInput } from "@/lib/reportValidation";

describe("reportValidation (polymorphic & legacy v1)", () => {
  it("enforces min 5 chars for 'lainnya' and non-empty optional notes", () => {
    expect(validateReportInput("lainnya", "abc").isTooShort).toBe(true);
    expect(validateReportInput("lainnya", "Pelanggaran berat").isValid).toBe(true);
    expect(validateReportInput("spam", "").isValid).toBe(true);
    expect(validateReportInput("spam", "ab").isTooShort).toBe(true);
    expect(validateReportInput("spam", "a".repeat(1001)).isTooLong).toBe(true);
  });

  it("builds legacy post_id payload or polymorphic v2 payload accurately", () => {
    expect(
      buildReportCreatePayload({
        targetId: 45,
        kategori: "spam",
        alasan: "",
        legacyPostMode: true,
      })
    ).toEqual({
      post_id: 45,
      kategori_laporan: "spam",
      alasan: undefined,
    });

    expect(
      buildReportCreatePayload({
        targetType: "message",
        targetId: 901,
        kategori: "ujaran_kebencian",
        alasan: "Pesan mengandung kata kasar.",
      })
    ).toEqual({
      target_type: "message",
      target_id: 901,
      kategori_laporan: "ujaran_kebencian",
      alasan: "Pesan mengandung kata kasar.",
    });
  });
});
