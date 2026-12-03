import type { ReportCategoryValue } from "./reportCategories";
import type { ReportCreate } from "@/types/api";

export type ReportTargetType = "post" | "comment" | "message";

export interface ReportValidationResult {
  isValid: boolean;
  isTooShort: boolean;
  isTooLong: boolean;
  trimmedReason: string;
}

export function validateReportInput(
  kategori: ReportCategoryValue,
  alasan: string
): ReportValidationResult {
  const trimmedReason = alasan.trim();
  const isReasonRequired = kategori === "lainnya";
  const isTooShort = isReasonRequired
    ? trimmedReason.length < 5
    : alasan.length > 0 && trimmedReason.length < 5;
  const isTooLong = alasan.length > 1000;
  return {
    isValid: !isTooShort && !isTooLong,
    isTooShort,
    isTooLong,
    trimmedReason,
  };
}

export function buildReportCreatePayload(params: {
  targetType?: ReportTargetType;
  targetId: number;
  kategori: ReportCategoryValue;
  alasan: string;
  legacyPostMode?: boolean;
}): ReportCreate | { post_id: number; kategori_laporan: ReportCategoryValue; alasan?: string } {
  const trimmedReason = params.alasan.trim() || undefined;
  if (params.legacyPostMode || !params.targetType) {
    return {
      post_id: params.targetId,
      kategori_laporan: params.kategori,
      alasan: trimmedReason,
    };
  }
  return {
    target_type: params.targetType,
    target_id: params.targetId,
    kategori_laporan: params.kategori,
    alasan: trimmedReason,
  };
}
