import type {
  CommentDetailResponse,
  PostDetailResponse,
} from '../api/types';

export type CommentSortOrder = 'terbaru' | 'terlama';

export type CommentDisplayState =
  | { mode: 'tombstone'; text: string }
  | { mode: 'shielded' }
  | {
      mode: 'owner_moderation';
      status: string;
      statusLabel: string;
      isRejected: boolean;
      note?: string | null;
    }
  | { mode: 'normal' };

export type FlatCommentRow =
  | {
      type: 'comment';
      key: string;
      comment: CommentDetailResponse;
      isReply: boolean;
      isFocused: boolean;
    }
  | {
      type: 'load_more_replies';
      key: string;
      parentCommentId: number;
      remainingCount: number;
    };

export function resolveCommentDisplayState(
  comment: CommentDetailResponse
): CommentDisplayState {
  if (comment.is_deleted) {
    return {
      mode: 'tombstone',
      text: comment.deleted_reason_label || 'Komentar ini telah dihapus.',
    };
  }

  if (comment.reported_by_me) {
    return { mode: 'shielded' };
  }

  if (comment.is_owner && comment.status && comment.status !== 'tayang') {
    const labelMap: Record<string, string> = {
      menunggu_review: 'Menunggu Tinjauan AI / Moderator',
      direview: 'Sedang Ditinjau Moderator',
      revisi: 'Perlu Revisi',
      ditolak: 'Komentar Ditolak',
    };
    return {
      mode: 'owner_moderation',
      status: comment.status,
      statusLabel: labelMap[comment.status] || 'Menunggu Tinjauan',
      isRejected: comment.status === 'ditolak',
      note: comment.moderation_note,
    };
  }

  return { mode: 'normal' };
}

export function mergeUniqueComments(
  existing: CommentDetailResponse[],
  incoming: CommentDetailResponse[]
): CommentDetailResponse[] {
  const map = new Map<number, CommentDetailResponse>();
  for (const item of existing) {
    map.set(item.comment_id, item);
  }
  for (const item of incoming) {
    map.set(item.comment_id, item);
  }
  return Array.from(map.values());
}

/**
 * Flattens top-level comments and their 1-level replies into a single array
 * for one FlatList (avoiding nested VirtualizedLists).
 */
export function flattenCommentRows(
  parents: CommentDetailResponse[],
  extraRepliesByParentId: Record<number, CommentDetailResponse[]>,
  focusCommentId?: number
): FlatCommentRow[] {
  const rows: FlatCommentRow[] = [];

  for (const parent of parents) {
    rows.push({
      type: 'comment',
      key: `c-${parent.comment_id}`,
      comment: parent,
      isReply: false,
      isFocused: Boolean(focusCommentId && parent.comment_id === focusCommentId),
    });

    const baseReplies = parent.replies ?? [];
    const extraReplies = extraRepliesByParentId[parent.comment_id] ?? [];
    const combinedReplies =
      extraReplies.length > 0 ? mergeUniqueComments(baseReplies, extraReplies) : baseReplies;

    for (const reply of combinedReplies) {
      rows.push({
        type: 'comment',
        key: `c-${reply.comment_id}`,
        comment: reply,
        isReply: true,
        isFocused: Boolean(focusCommentId && reply.comment_id === focusCommentId),
      });
    }

    const totalReplies = parent.replies_count ?? combinedReplies.length;
    if (totalReplies > combinedReplies.length) {
      rows.push({
        type: 'load_more_replies',
        key: `more-${parent.comment_id}`,
        parentCommentId: parent.comment_id,
        remainingCount: totalReplies - combinedReplies.length,
      });
    }
  }

  return rows;
}

export function hasFocusedCommentInRows(
  rows: FlatCommentRow[],
  focusCommentId?: number
): boolean {
  if (!focusCommentId) return true;
  return rows.some(
    (row) => row.type === 'comment' && row.comment.comment_id === focusCommentId
  );
}

export function togglePostLikeOptimistic(post: PostDetailResponse): PostDetailResponse {
  const nextLiked = !Boolean(post.is_liked);
  const currentCount = post.likes_count ?? 0;
  return {
    ...post,
    is_liked: nextLiked,
    likes_count: Math.max(0, currentCount + (nextLiked ? 1 : -1)),
  };
}
