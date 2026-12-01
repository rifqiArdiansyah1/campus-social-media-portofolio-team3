import type { NotificationResponse } from '../api/types';

export type NotificationNavigationTarget =
  | { screen: 'PostDetail'; postId: number; focusCommentId?: number }
  | { screen: 'ChatRoom'; conversationId: number }
  | { screen: 'PortfolioTab' }
  | { screen: 'ModerationQueue' }
  | { screen: 'UserProfile'; userId: number }
  | { screen: 'FriendsModal' };

const KNOWN_POST_KINDS = new Set<string>([
  'post_disukai',
  'moderasi_disetujui',
  'moderasi_revisi',
  'moderasi_ditolak',
  'moderasi_takedown',
  'komentar_baru',
  'komentar_balasan',
  'komentar_disetujui',
  'komentar_ditolak',
  'komentar_takedown',
]);

const KNOWN_DM_KINDS = new Set<string>([
  'pesan_kolaborasi_baru',
  'permintaan_pesan_baru',
  'permintaan_pesan_diterima',
]);

function parsePositiveInt(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function parseLinkIds(tautan?: string | null): {
  postId: number | null;
  conversationId: number | null;
  profileUserId: number | null;
  isPortfolio: boolean;
  isFriends: boolean;
  isModeration: boolean;
} {
  const link = (tautan || '').trim();
  const postMatch = link.match(/\/posts\/(\d+)/i);
  const convMatch = link.match(/[?&]conversationId=(\d+)/i);
  const profileMatch = link.match(/\/profile\/(\d+)/i);

  return {
    postId: postMatch ? parsePositiveInt(postMatch[1]) : null,
    conversationId: convMatch ? parsePositiveInt(convMatch[1]) : null,
    profileUserId: profileMatch ? parsePositiveInt(profileMatch[1]) : null,
    isPortfolio: link.startsWith('/portfolio'),
    isFriends: link.startsWith('/friends'),
    isModeration: link.startsWith('/moderation'),
  };
}

/**
 * Resolves a backend NotificationResponse into a typed Mobile screen target.
 * Unknown future `jenis` or incomplete references safely return `null` without crashing.
 */
export function resolveNotificationTarget(
  notification: Pick<NotificationResponse, 'jenis' | 'tautan' | 'ref_type' | 'ref_id'>
): NotificationNavigationTarget | null {
  const jenis = (notification.jenis || '').trim();
  if (!jenis) return null;

  const links = parseLinkIds(notification.tautan);
  const refId = parsePositiveInt(notification.ref_id);
  const refType = (notification.ref_type || '').trim();

  if (KNOWN_DM_KINDS.has(jenis)) {
    const convId =
      links.conversationId ?? (refType === 'conversation' ? refId : null);
    return convId ? { screen: 'ChatRoom', conversationId: convId } : null;
  }

  if (KNOWN_POST_KINDS.has(jenis)) {
    if (jenis === 'moderasi_takedown' && links.conversationId) {
      return { screen: 'ChatRoom', conversationId: links.conversationId };
    }
    const postId =
      links.postId ?? (refType === 'post' || refType === 'moderation' ? refId : null);
    if (!postId) return null;
    const focusCommentId = refType === 'comment' && refId ? refId : undefined;
    return { screen: 'PostDetail', postId, focusCommentId };
  }

  if (jenis === 'skpi_terverifikasi' || jenis === 'skpi_ditolak') {
    return { screen: 'PortfolioTab' };
  }

  if (jenis === 'pertemanan_baru') {
    return { screen: 'FriendsModal' };
  }

  if (jenis === 'pertemanan_diterima') {
    if (links.profileUserId) {
      return { screen: 'UserProfile', userId: links.profileUserId };
    }
    return { screen: 'FriendsModal' };
  }

  if (jenis === 'laporan_selesai' || jenis === 'laporan_diabaikan') {
    if (links.conversationId) {
      return { screen: 'ChatRoom', conversationId: links.conversationId };
    }
    if (links.postId) {
      const focusCommentId = refType === 'comment' && refId ? refId : undefined;
      return { screen: 'PostDetail', postId: links.postId, focusCommentId };
    }
    if (links.isPortfolio) return { screen: 'PortfolioTab' };
    if (links.isModeration) return { screen: 'ModerationQueue' };
    return null;
  }

  // Forward-compatible safety: unrecognized `jenis` must never crash the app
  return null;
}
