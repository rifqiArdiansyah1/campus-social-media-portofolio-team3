import { apiClient } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/utils";
import type {
  SkpiTranscriptPreviewResponse,
  SkpiTranscriptVerifyResponse,
} from "@/types/api";

export const DEFAULT_SKPI_PDF_FILENAME = "transkrip-skpi.pdf";
export const OBJECT_URL_REVOKE_DELAY_MS = 10_000;

/**
 * Membersihkan nama berkas dari header HTTP agar aman dari path traversal dan karakter kontrol.
 */
export function sanitizeDownloadFilename(
  rawFilename: string,
  fallback = DEFAULT_SKPI_PDF_FILENAME
): string {
  const leaf = rawFilename.split(/[/\\]/).pop() ?? "";
  const cleaned = leaf
    .replace(/[\x00-\x1f\x7f"]/g, "")
    .replace(/[^a-zA-Z0-9._\-\s]/g, "_")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

/**
 * Mengekstrak nama berkas dari header `Content-Disposition` dengan prioritas RFC 5987 (`filename*`)
 * lalu fallback ke parameter `filename=`.
 */
export function parseContentDispositionFilename(
  header?: string | null,
  fallback = DEFAULT_SKPI_PDF_FILENAME
): string {
  if (!header || typeof header !== "string") return fallback;

  const rfc5987Match = header.match(/filename\*\s*=\s*(?:[^']*)'(?:[^']*)'([^;\r\n]+)/i);
  if (rfc5987Match?.[1]) {
    const rawEncoded = rfc5987Match[1].trim().replace(/^"(.*)"$/, "$1");
    try {
      const decoded = decodeURIComponent(rawEncoded);
      return sanitizeDownloadFilename(decoded, fallback);
    } catch {
      return sanitizeDownloadFilename(rawEncoded, fallback);
    }
  }

  const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return sanitizeDownloadFilename(quotedMatch[1], fallback);
  }

  const plainMatch = header.match(/filename\s*=\s*([^;\r\n]+)/i);
  if (plainMatch?.[1]) {
    return sanitizeDownloadFilename(plainMatch[1], fallback);
  }

  return fallback;
}

/**
 * Mengurai error response bertipe `Blob` (umum pada `responseType: "blob"` 403/404/422)
 * agar pesan `detail` asli dari FastAPI tetap terbaca oleh UI.
 */
export async function extractBlobApiErrorMessage(
  err: unknown,
  fallback = "Gagal memproses dokumen PDF transkrip SKPI."
): Promise<string> {
  const responseData = (err as { response?: { data?: unknown } })?.response?.data;
  if (responseData && typeof (responseData as Blob).text === "function") {
    try {
      const rawText = (await (responseData as Blob).text()).trim();
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as { detail?: unknown; message?: unknown };
          if (typeof parsed.detail === "string" && parsed.detail.trim()) {
            return parsed.detail.trim();
          }
          if (Array.isArray(parsed.detail) && parsed.detail[0]?.msg) {
            return String(parsed.detail[0].msg);
          }
          if (typeof parsed.message === "string" && parsed.message.trim()) {
            return parsed.message.trim();
          }
        } catch {
          if (!rawText.startsWith("<")) {
            return rawText;
          }
        }
      }
    } catch {
      // Abaikan kegagalan baca blob dan lanjutkan ke fallback standar.
    }
  }

  return getApiErrorMessage(err, fallback);
}

/**
 * Memicu unduhan berkas `Blob` melalui `<a download>` dan menunda pencabutan `ObjectURL`
 * agar browser selesai mengambil stream file sebelum URL dibebaskan.
 */
export function triggerSafeBlobDownload(
  blob: Blob,
  filename: string,
  revokeDelayMs = OBJECT_URL_REVOKE_DELAY_MS
): () => void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  let revokeTimer: ReturnType<typeof setTimeout> | null = null;

  try {
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    revokeTimer = setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, revokeDelayMs);
  }

  return () => {
    if (revokeTimer !== null) {
      clearTimeout(revokeTimer);
      revokeTimer = null;
      URL.revokeObjectURL(objectUrl);
    }
  };
}

export async function fetchSkpiTranscriptPreview(
  userId: number
): Promise<SkpiTranscriptPreviewResponse> {
  const res = await apiClient.get<SkpiTranscriptPreviewResponse>(
    `/users/${userId}/skpi-transcript-preview`
  );
  return res.data;
}

export async function downloadSkpiTranscriptPdf(
  userId: number,
  fallbackFilename?: string
): Promise<string> {
  try {
    const res = await apiClient.get<Blob>(`/users/${userId}/skpi-transcript.pdf`, {
      responseType: "blob",
    });
    const headers = res.headers as Record<string, string | undefined> | undefined;
    const disposition = headers?.["content-disposition"] ?? headers?.["Content-Disposition"];
    const filename = parseContentDispositionFilename(
      disposition,
      fallbackFilename ?? `transkrip-skpi-${userId}.pdf`
    );
    triggerSafeBlobDownload(res.data, filename);
    return filename;
  } catch (err) {
    const message = await extractBlobApiErrorMessage(
      err,
      "Gagal mengunduh PDF transkrip SKPI resmi."
    );
    throw new Error(message);
  }
}

export async function verifySkpiCode(
  code: string
): Promise<SkpiTranscriptVerifyResponse> {
  const cleaned = code.trim();
  const res = await apiClient.get<SkpiTranscriptVerifyResponse>(
    `/skpi-transcripts/verify/${encodeURIComponent(cleaned)}`
  );
  return res.data;
}
