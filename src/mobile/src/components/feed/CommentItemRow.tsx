import React, { useState, memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, AccessibilityActionEvent } from 'react-native';
import {
  Clock,
  ShieldAlert,
  Eye,
  EyeOff,
  CornerDownRight,
  Edit3,
  Trash2,
  Flag,
  ShieldOff,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { CommentDetailResponse } from '../../api/types';
import { formatRelativeTime, getInitials } from '../../utils/formatting';
import { resolveCommentDisplayState } from '../../utils/commentHelpers';

export interface CommentItemRowProps {
  comment: CommentDetailResponse;
  isReply: boolean;
  isFocused?: boolean;
  onPressAuthor?: (userId: number) => void;
  onReply?: (comment: CommentDetailResponse) => void;
  onEdit?: (comment: CommentDetailResponse) => void;
  onDelete?: (comment: CommentDetailResponse) => void;
  onReport?: (comment: CommentDetailResponse) => void;
  onTakedown?: (comment: CommentDetailResponse) => void;
}

export const CommentItemRow = memo(function CommentItemRow({
  comment,
  isReply,
  isFocused = false,
  onPressAuthor,
  onReply,
  onEdit,
  onDelete,
  onReport,
  onTakedown,
}: CommentItemRowProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  const state = resolveCommentDisplayState(comment);

  // Anonymous neutral tombstone preserving reply context
  if (state.mode === 'tombstone') {
    return (
      <View style={[styles.container, isReply && styles.replyIndent, styles.tombstoneCard]}>
        <Text style={styles.tombstoneText}>{state.text}</Text>
      </View>
    );
  }

  // Post-report shielded collapsed state
  if (state.mode === 'shielded' && !isRevealed) {
    return (
      <View style={[styles.container, isReply && styles.replyIndent, styles.shieldedCard]}>
        <View style={styles.shieldedLeft}>
          <ShieldAlert size={15} color={colors.warningText} />
          <Text style={styles.shieldedText}>Komentar telah Anda laporkan</Text>
        </View>
        <TouchableOpacity
          onPress={() => setIsRevealed(true)}
          style={styles.revealBtn}
          accessibilityRole="button"
          accessibilityLabel="Buka tampilan komentar yang Anda laporkan"
        >
          <Eye size={13} color={colors.warningText} />
          <Text style={styles.revealBtnText}>Buka tampilan</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const authorName = comment.author?.nama || 'Civitas Kampus';
  const roleBadge = comment.author?.role_badge;
  const canAuthorTap = Boolean(comment.user_id && onPressAuthor);

  const accessibilityActions: { name: string; label: string }[] = [];
  if (comment.can_reply && onReply) accessibilityActions.push({ name: 'reply', label: 'Balas komentar' });
  if (comment.can_edit && onEdit) accessibilityActions.push({ name: 'edit', label: 'Edit komentar' });
  if (comment.can_delete && onDelete) accessibilityActions.push({ name: 'delete', label: 'Hapus komentar' });
  if (comment.can_report && onReport) accessibilityActions.push({ name: 'report', label: 'Laporkan komentar' });
  if (comment.can_takedown && onTakedown) accessibilityActions.push({ name: 'takedown', label: 'Takedown komentar' });

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    switch (event.nativeEvent.actionName) {
      case 'reply':
        onReply?.(comment);
        break;
      case 'edit':
        onEdit?.(comment);
        break;
      case 'delete':
        onDelete?.(comment);
        break;
      case 'report':
        onReport?.(comment);
        break;
      case 'takedown':
        onTakedown?.(comment);
        break;
    }
  };

  return (
    <View
      style={[
        styles.container,
        isReply && styles.replyIndent,
        state.mode === 'owner_moderation' &&
          (state.isRejected ? styles.rejectedCard : styles.pendingCard),
        isFocused && styles.focusedCard,
      ]}
      accessible={accessibilityActions.length > 0}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={handleAccessibilityAction}
    >
      {state.mode === 'shielded' && isRevealed && (
        <View style={styles.revealedHeader}>
          <Text style={styles.revealedNote}>Komentar yang Anda laporkan</Text>
          <TouchableOpacity onPress={() => setIsRevealed(false)} style={styles.hideAgainBtn}>
            <EyeOff size={12} color={colors.warningText} />
            <Text style={styles.hideAgainText}>Sembunyikan</Text>
          </TouchableOpacity>
        </View>
      )}

      {state.mode === 'owner_moderation' && (
        <View style={styles.modStatusRow}>
          <Clock size={13} color={state.isRejected ? colors.dangerText : colors.warningText} />
          <Text
            style={[
              styles.modStatusText,
              { color: state.isRejected ? colors.dangerText : colors.warningText },
            ]}
          >
            {state.statusLabel}
          </Text>
        </View>
      )}

      <View style={styles.headerRow}>
        <TouchableOpacity
          activeOpacity={canAuthorTap ? 0.7 : 1}
          disabled={!canAuthorTap}
          onPress={() => comment.user_id && onPressAuthor?.(comment.user_id)}
          style={styles.authorBlock}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(authorName)}</Text>
          </View>
          <View style={styles.authorMeta}>
            <View style={styles.nameBadgeRow}>
              <Text style={styles.authorName} numberOfLines={1}>
                {authorName}
              </Text>
              {Boolean(roleBadge) && (
                <View style={styles.roleBadge}>
                  <Text style={styles.roleBadgeText} numberOfLines={1}>
                    {roleBadge}
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.timeText}>
              {formatRelativeTime(comment.created_at)}
              {comment.edited_at ? ' • (diedit)' : ''}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      <Text style={styles.bodyText}>{comment.isi}</Text>

      {state.mode === 'owner_moderation' && (
        <Text style={styles.ownerNoticeText}>
          {state.note
            ? `Catatan moderasi: ${state.note}`
            : 'Hanya terlihat oleh Anda sampai disetujui oleh Kaprodi/Admin.'}
        </Text>
      )}

      <View style={styles.actionsBar}>
        {comment.can_reply && onReply && (
          <TouchableOpacity
            onPress={() => onReply(comment)}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel={`Balas komentar ${authorName}`}
          >
            <CornerDownRight size={13} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.primary }]}>Balas</Text>
          </TouchableOpacity>
        )}

        {comment.can_edit && onEdit && (
          <TouchableOpacity
            onPress={() => onEdit(comment)}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Edit komentar"
          >
            <Edit3 size={13} color={colors.onSurfaceVariant} />
            <Text style={styles.actionText}>Edit</Text>
          </TouchableOpacity>
        )}

        {comment.can_delete && onDelete && (
          <TouchableOpacity
            onPress={() => onDelete(comment)}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Hapus komentar"
          >
            <Trash2 size={13} color={colors.dangerText} />
            <Text style={[styles.actionText, { color: colors.dangerText }]}>Hapus</Text>
          </TouchableOpacity>
        )}

        {comment.can_report && onReport && (
          <TouchableOpacity
            onPress={() => onReport(comment)}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Laporkan komentar"
          >
            <Flag size={13} color="#64748B" />
            <Text style={styles.actionText}>Laporkan</Text>
          </TouchableOpacity>
        )}

        {comment.can_takedown && onTakedown && (
          <TouchableOpacity
            onPress={() => onTakedown(comment)}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Takedown komentar"
          >
            <ShieldOff size={13} color={colors.dangerText} />
            <Text style={[styles.actionText, { color: colors.dangerText }]}>Takedown</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 12,
    marginHorizontal: 14,
    marginBottom: 8,
  },
  replyIndent: {
    marginLeft: 32,
    borderLeftWidth: 2.5,
    borderLeftColor: colors.borderStrong,
  },
  pendingCard: {
    backgroundColor: colors.warningBg,
    borderColor: '#FDE68A',
  },
  rejectedCard: {
    backgroundColor: colors.dangerBg,
    borderColor: '#FECACA',
  },
  focusedCard: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  tombstoneCard: {
    backgroundColor: '#F8FAFC',
    borderStyle: 'dashed',
  },
  tombstoneText: {
    fontSize: 12.5,
    fontStyle: 'italic',
    color: '#64748B',
  },
  shieldedCard: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  shieldedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  shieldedText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    flex: 1,
  },
  revealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#FEF3C7',
  },
  revealBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.warningText,
  },
  revealedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
  },
  revealedNote: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.warningText,
  },
  hideAgainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hideAgainText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.warningText,
  },
  modStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  modStatusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  authorBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  authorMeta: {
    flex: 1,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  authorName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
    maxWidth: 160,
  },
  roleBadge: {
    backgroundColor: colors.brand[50],
    borderWidth: 1,
    borderColor: colors.brand[200],
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  roleBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.primary,
  },
  timeText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  bodyText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.onSurface,
  },
  ownerNoticeText: {
    fontSize: 11.5,
    color: colors.onSurfaceVariant,
    marginTop: 6,
    lineHeight: 16,
  },
  actionsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
});
