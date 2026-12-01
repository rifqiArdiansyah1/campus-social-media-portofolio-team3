import { describe, it, expect } from 'vitest';
import {
  flattenCommentRows,
  hasFocusedCommentInRows,
  resolveCommentDisplayState,
  togglePostLikeOptimistic,
} from '../utils/commentHelpers';
import type { CommentDetailResponse, PostDetailResponse } from '../api/types';

function makeComment(overrides: Partial<CommentDetailResponse> = {}): CommentDetailResponse {
  return {
    comment_id: 1,
    post_id: 10,
    parent_comment_id: null,
    user_id: 100,
    author: {
      user_id: 100,
      nama: 'Mahasiswa A',
      jurusan: 'Teknik Informatika',
      angkatan: 2023,
      role: 'mahasiswa',
      role_badge: null,
    },
    isi: 'Komentar bagus',
    status: 'tayang',
    is_deleted: false,
    deleted_by_role: null,
    deleted_reason_label: null,
    moderation_note: null,
    edited_at: null,
    created_at: '2026-12-01T10:00:00Z',
    is_owner: false,
    can_reply: true,
    can_edit: false,
    can_delete: false,
    can_report: true,
    can_takedown: false,
    reported_by_me: false,
    replies_count: 0,
    replies: [],
    ...overrides,
  };
}

describe('commentHelpers', () => {
  it('resolves tombstone, shielded, owner AI moderation, and normal states accurately', () => {
    const tombstone = resolveCommentDisplayState(
      makeComment({
        is_deleted: true,
        user_id: null,
        author: null,
        status: null,
        deleted_reason_label: 'Komentar ini telah dihapus oleh moderator',
      })
    );
    expect(tombstone).toEqual({
      mode: 'tombstone',
      text: 'Komentar ini telah dihapus oleh moderator',
    });

    expect(resolveCommentDisplayState(makeComment({ reported_by_me: true }))).toEqual({
      mode: 'shielded',
    });

    const pendingOwner = resolveCommentDisplayState(
      makeComment({
        is_owner: true,
        status: 'menunggu_review',
        moderation_note: 'Kata terdeteksi AI-2',
      })
    );
    expect(pendingOwner).toMatchObject({
      mode: 'owner_moderation',
      status: 'menunggu_review',
      isRejected: false,
      note: 'Kata terdeteksi AI-2',
    });

    expect(resolveCommentDisplayState(makeComment())).toEqual({ mode: 'normal' });
  });

  it('flattens parent comments with 1-level replies and load-more row without duplicates', () => {
    const reply1 = makeComment({ comment_id: 2, parent_comment_id: 1 });
    const reply2 = makeComment({ comment_id: 3, parent_comment_id: 1 });
    const parent = makeComment({
      comment_id: 1,
      replies_count: 3,
      replies: [reply1],
    });

    const rows = flattenCommentRows([parent], { 1: [reply1, reply2] }, 3);
    expect(rows.map((r) => r.key)).toEqual(['c-1', 'c-2', 'c-3', 'more-1']);
    expect(rows[2]).toMatchObject({ type: 'comment', isReply: true, isFocused: true });
    expect(hasFocusedCommentInRows(rows, 3)).toBe(true);
    expect(hasFocusedCommentInRows(rows, 999)).toBe(false);
  });

  it('toggles post like optimistically and clamps at 0', () => {
    const post = {
      post_id: 1,
      user_id: 2,
      isi: 'Halo',
      tipe: 'umum',
      status: 'tayang',
      is_deleted: false,
      created_at: '2026-12-01T10:00:00Z',
      likes_count: 0,
      comments_count: 0,
      is_liked: false,
      can_like: true,
      can_comment: true,
      can_message_author: false,
    } as PostDetailResponse;

    const liked = togglePostLikeOptimistic(post);
    expect(liked.is_liked).toBe(true);
    expect(liked.likes_count).toBe(1);

    const unliked = togglePostLikeOptimistic({ ...post, is_liked: true, likes_count: 0 });
    expect(unliked.is_liked).toBe(false);
    expect(unliked.likes_count).toBe(0);
  });
});
