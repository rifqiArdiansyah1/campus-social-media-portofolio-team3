import { apiClient } from "@/lib/api";
import type {
  BookmarkListResponse,
  BookmarkStatusResponse,
  BookmarkUpsertRequest,
} from "@/types/api";

export const MAX_BOOKMARK_NOTE_LENGTH = 160;

/**
 * Menormalkan catatan pribadi bookmark: rapikan spasi ujung, kembalikan null jika kosong,
 * dan batasi maksimal 160 karakter sesuai kontrak API v2.
 */
export function normalizeBookmarkNote(raw?: string | null): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_BOOKMARK_NOTE_LENGTH);
}

/**
 * Mengembalikan pesan error validasi jika catatan melebihi batas 160 karakter sebelum dipotong.
 */
export function validateBookmarkNote(raw?: string | null): string | null {
  const trimmed = (raw ?? "").trim();
  if (trimmed.length > MAX_BOOKMARK_NOTE_LENGTH) {
    return `Catatan maksimal ${MAX_BOOKMARK_NOTE_LENGTH} karakter.`;
  }
  return null;
}

export async function fetchBookmarks(params: {
  page?: number;
  limit?: number;
  q?: string;
}): Promise<BookmarkListResponse> {
  const response = await apiClient.get<BookmarkListResponse>("/bookmarks", {
    params: {
      page: params.page ?? 1,
      limit: params.limit ?? 12,
      q: params.q?.trim() || undefined,
    },
  });
  return response.data;
}

export async function upsertBookmark(
  targetUserId: number,
  catatan?: string | null
): Promise<BookmarkStatusResponse> {
  const payload: BookmarkUpsertRequest = {
    catatan: normalizeBookmarkNote(catatan),
  };
  const response = await apiClient.put<BookmarkStatusResponse>(
    `/bookmarks/${targetUserId}`,
    payload
  );
  return response.data;
}

export async function deleteBookmark(
  targetUserId: number
): Promise<BookmarkStatusResponse> {
  const response = await apiClient.delete<BookmarkStatusResponse>(
    `/bookmarks/${targetUserId}`
  );
  return response.data;
}
