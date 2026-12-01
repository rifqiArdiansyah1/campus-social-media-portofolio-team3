import { describe, it, expect } from 'vitest';
import { resolveNotificationTarget } from '../utils/notificationRouter';

describe('notificationRouter Deep-Link Mapping', () => {
  it('routes all v2 social & moderation notifications cleanly', () => {
    expect(
      resolveNotificationTarget({
        jenis: 'post_disukai',
        tautan: '/posts/42',
        ref_type: 'post',
        ref_id: 42,
      })
    ).toEqual({ screen: 'PostDetail', postId: 42, focusCommentId: undefined });

    expect(
      resolveNotificationTarget({
        jenis: 'komentar_baru',
        tautan: '/posts/42',
        ref_type: 'comment',
        ref_id: 109,
      })
    ).toEqual({ screen: 'PostDetail', postId: 42, focusCommentId: 109 });

    expect(
      resolveNotificationTarget({
        jenis: 'komentar_balasan',
        tautan: '/posts/42',
        ref_type: 'comment',
        ref_id: 112,
      })
    ).toEqual({ screen: 'PostDetail', postId: 42, focusCommentId: 112 });

    expect(
      resolveNotificationTarget({
        jenis: 'komentar_disetujui',
        tautan: '/posts/42',
        ref_type: 'comment',
        ref_id: 115,
      })
    ).toEqual({ screen: 'PostDetail', postId: 42, focusCommentId: 115 });

    expect(
      resolveNotificationTarget({
        jenis: 'komentar_ditolak',
        tautan: '/posts/42',
        ref_type: 'comment',
        ref_id: 116,
      })
    ).toEqual({ screen: 'PostDetail', postId: 42, focusCommentId: 116 });

    expect(
      resolveNotificationTarget({
        jenis: 'komentar_takedown',
        tautan: '/posts/42',
        ref_type: 'comment',
        ref_id: 117,
      })
    ).toEqual({ screen: 'PostDetail', postId: 42, focusCommentId: 117 });

    expect(
      resolveNotificationTarget({
        jenis: 'pesan_kolaborasi_baru',
        tautan: '/messages?conversationId=77',
        ref_type: 'message',
        ref_id: 901,
      })
    ).toEqual({ screen: 'ChatRoom', conversationId: 77 });

    expect(
      resolveNotificationTarget({
        jenis: 'permintaan_pesan_baru',
        tautan: '/messages?conversationId=88',
        ref_type: 'message',
        ref_id: 905,
      })
    ).toEqual({ screen: 'ChatRoom', conversationId: 88 });

    expect(
      resolveNotificationTarget({
        jenis: 'permintaan_pesan_diterima',
        tautan: '/messages?conversationId=88',
        ref_type: 'conversation',
        ref_id: 88,
      })
    ).toEqual({ screen: 'ChatRoom', conversationId: 88 });
  });

  it('routes all v1 notifications (moderation, reports, friendships, SKPI)', () => {
    expect(
      resolveNotificationTarget({
        jenis: 'moderasi_disetujui',
        tautan: '/posts/10',
        ref_type: 'post',
        ref_id: 10,
      })
    ).toEqual({ screen: 'PostDetail', postId: 10, focusCommentId: undefined });

    expect(
      resolveNotificationTarget({
        jenis: 'moderasi_takedown',
        tautan: '/messages?conversationId=19',
        ref_type: 'message',
        ref_id: 300,
      })
    ).toEqual({ screen: 'ChatRoom', conversationId: 19 });

    expect(
      resolveNotificationTarget({
        jenis: 'skpi_terverifikasi',
        tautan: '/portfolio',
        ref_type: 'portfolio',
        ref_id: 55,
      })
    ).toEqual({ screen: 'PortfolioTab' });

    expect(
      resolveNotificationTarget({
        jenis: 'pertemanan_baru',
        tautan: '/friends',
        ref_type: 'friendship',
        ref_id: 7,
      })
    ).toEqual({ screen: 'FriendsModal' });

    expect(
      resolveNotificationTarget({
        jenis: 'pertemanan_diterima',
        tautan: '/profile/501',
        ref_type: 'friendship',
        ref_id: 7,
      })
    ).toEqual({ screen: 'UserProfile', userId: 501 });
  });

  it('returns null safely for unknown jenis or missing references without throwing', () => {
    expect(
      resolveNotificationTarget({
        jenis: 'jenis_masa_depan_v3',
        tautan: '/future/123',
        ref_type: 'unknown',
        ref_id: 99,
      })
    ).toBeNull();

    expect(
      resolveNotificationTarget({
        jenis: 'komentar_baru',
        tautan: null,
        ref_type: 'comment',
        ref_id: 109,
      })
    ).toBeNull();
  });
});
