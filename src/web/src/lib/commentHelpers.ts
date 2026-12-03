import type { CommentDetailResponse } from "@/types/api";

export function isStaffRole(role?: string | null): boolean {
  return role === "moderator" || role === "admin";
}

export function getStaffCommentBadgeLabel(
  role?: string | null,
  jurusan?: string | null
): string | null {
  if (role === "admin") return "Admin";
  if (role === "moderator") {
    return jurusan ? `Kaprodi ${jurusan}` : "Kaprodi";
  }
  return null;
}

export interface FocusCommentLookupResult {
  found: boolean;
  isDeleted: boolean;
  isHiddenByReport: boolean;
}

/**
 * Mencari `focusCommentId` pada komentar root dan balasan yang saat ini termuat.
 */
export function findFocusCommentStatus(
  roots: CommentDetailResponse[],
  focusCommentId?: number | null,
  extraRepliesByParent?: Record<number, CommentDetailResponse[]>
): FocusCommentLookupResult {
  if (!focusCommentId || !Number.isFinite(focusCommentId)) {
    return { found: false, isDeleted: false, isHiddenByReport: false };
  }

  for (const root of roots) {
    if (root.comment_id === focusCommentId) {
      return {
        found: true,
        isDeleted: Boolean(root.is_deleted),
        isHiddenByReport: Boolean(root.reported_by_me),
      };
    }

    const replies: CommentDetailResponse[] =
      extraRepliesByParent?.[root.comment_id] ?? root.replies ?? [];
    for (const reply of replies) {
      if (reply.comment_id === focusCommentId) {
        return {
          found: true,
          isDeleted: Boolean(reply.is_deleted),
          isHiddenByReport: Boolean(reply.reported_by_me),
        };
      }
    }
  }

  return { found: false, isDeleted: false, isHiddenByReport: false };
}
