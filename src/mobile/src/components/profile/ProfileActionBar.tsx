import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import {
  UserPlus,
  UserCheck,
  ShieldAlert,
  GraduationCap,
  ShieldCheck,
  Bookmark,
  MessageSquare,
  FileDown,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { PublicProfileResponse } from '../../api/types';
import { ProfileActionResolution } from '../../utils/resolveProfileActions';
import { Button } from '../common/Button';

export interface ProfileActionBarProps {
  resolution: ProfileActionResolution;
  otherProfile: PublicProfileResponse | null;
  targetRole?: string | null;
  targetJurusan?: string | null;
  isCurrentStudent: boolean;
  isStaffViewer: boolean;
  isFriendMutationPending: boolean;
  isUnblockPending: boolean;
  onAddFriend: () => void;
  onCancelOrRemoveFriend: (friendshipId: number) => void;
  onAcceptFriend: (friendshipId: number) => void;
  onBlock: () => void;
  onUnblock: () => void;
  onBookmark: () => void;
  onMessage: () => void;
  onOpenSkpiTranscript: () => void;
}

export function ProfileActionBar({
  resolution,
  otherProfile,
  targetRole,
  targetJurusan,
  isCurrentStudent,
  isStaffViewer,
  isFriendMutationPending,
  isUnblockPending,
  onAddFriend,
  onCancelOrRemoveFriend,
  onAcceptFriend,
  onBlock,
  onUnblock,
  onBookmark,
  onMessage,
  onOpenSkpiTranscript,
}: ProfileActionBarProps) {
  const friendshipStatus = otherProfile?.friendship_status || 'none';
  const friendshipId = otherProfile?.friendship_id;
  const isTargetStudent = targetRole === 'mahasiswa';

  if (resolution.showUnblockBanner) {
    return (
      <View style={styles.blockedBanner}>
        <View style={styles.blockedBannerContent}>
          <ShieldAlert size={18} color="#D97706" />
          <Text style={styles.blockedBannerText}>
            Anda memblokir pengguna ini. Data detail dan linimasa karya disembunyikan.
          </Text>
        </View>
        <TouchableOpacity
          onPress={onUnblock}
          style={styles.unblockBannerBtn}
          accessibilityLabel="Buka blokir akun ini"
          disabled={isUnblockPending}
        >
          <Text style={styles.unblockBannerBtnText}>Buka Blokir</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      {isCurrentStudent && isTargetStudent ? (
        <View style={styles.otherActionsRow}>
          {resolution.showAddFriendButton && (
            <Button
              title="Tambah Teman"
              size="sm"
              onPress={onAddFriend}
              loading={isFriendMutationPending}
              icon={<UserPlus size={16} color="#FFFFFF" />}
              style={{ flex: 1 }}
            />
          )}

          {friendshipStatus === 'pending_sent' && friendshipId && (
            <Button
              title="Batalkan Permintaan"
              variant="outline"
              size="sm"
              onPress={() => onCancelOrRemoveFriend(friendshipId)}
              loading={isFriendMutationPending}
              style={{ flex: 1 }}
            />
          )}

          {friendshipStatus === 'pending_received' && friendshipId && (
            <Button
              title="Terima Pertemanan"
              size="sm"
              onPress={() => onAcceptFriend(friendshipId)}
              loading={isFriendMutationPending}
              icon={<UserCheck size={16} color="#FFFFFF" />}
              style={{ flex: 1 }}
            />
          )}

          {friendshipStatus === 'friends' && friendshipId && (
            <Button
              title="Hapus Teman"
              variant="outline"
              size="sm"
              onPress={() => onCancelOrRemoveFriend(friendshipId)}
              loading={isFriendMutationPending}
              style={{ flex: 1 }}
            />
          )}

          {resolution.showMessageButton && (
            <Button
              title="Pesan"
              variant="outline"
              size="sm"
              onPress={onMessage}
              icon={<MessageSquare size={15} color={colors.primary} />}
            />
          )}

          {resolution.showBookmarkButton && (
            <TouchableOpacity
              onPress={onBookmark}
              style={[
                styles.iconBtn,
                otherProfile?.is_bookmarked && styles.iconBtnBookmarked,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Simpan profil ke bookmark"
            >
              <Bookmark
                size={16}
                color={otherProfile?.is_bookmarked ? colors.primary : '#64748B'}
                fill={otherProfile?.is_bookmarked ? colors.primary : 'transparent'}
              />
            </TouchableOpacity>
          )}

          {resolution.showBlockButton && (
            <TouchableOpacity
              onPress={onBlock}
              style={styles.blockBtn}
              activeOpacity={0.7}
              accessibilityLabel="Blokir pengguna ini"
            >
              <ShieldAlert size={16} color={colors.danger} />
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.staffBlock}>
          <View style={styles.roleNoticeBanner}>
            {isStaffViewer && isTargetStudent ? (
              <View style={styles.roleNoticeContent}>
                <GraduationCap size={16} color={colors.primary} />
                <Text style={styles.roleNoticeText}>
                  Mahasiswa Bimbingan {targetJurusan ? `• ${targetJurusan}` : ''}
                </Text>
              </View>
            ) : isCurrentStudent && !isTargetStudent ? (
              <View style={styles.roleNoticeContent}>
                <ShieldCheck size={16} color={colors.matchEmeraldText} />
                <Text style={[styles.roleNoticeText, { color: colors.matchEmeraldText }]}>
                  {targetRole === 'admin'
                    ? 'Administrator Universitas'
                    : `Kaprodi • ${targetJurusan || 'Program Studi'}`}
                </Text>
              </View>
            ) : (
              <View style={styles.roleNoticeContent}>
                <ShieldCheck size={16} color={colors.onSurfaceVariant} />
                <Text style={styles.roleNoticeText}>
                  {targetRole === 'admin'
                    ? 'Administrator'
                    : `Koordinator Prodi • ${targetJurusan || ''}`}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.staffSubActions}>
            {resolution.showBookmarkButton && (
              <Button
                title={otherProfile?.is_bookmarked ? 'Tersimpan' : 'Bookmark'}
                variant="outline"
                size="sm"
                onPress={onBookmark}
                icon={
                  <Bookmark
                    size={15}
                    color={colors.primary}
                    fill={otherProfile?.is_bookmarked ? colors.primary : 'transparent'}
                  />
                }
                style={{ flex: 1 }}
              />
            )}
            {resolution.showSkpiTranscriptButton && (
              <Button
                title="Transkrip SKPI (PDF)"
                size="sm"
                onPress={onOpenSkpiTranscript}
                icon={<FileDown size={15} color="#FFFFFF" />}
                style={{ flex: 1 }}
              />
            )}
          </View>
        </View>
      )}

      {Boolean(otherProfile?.bookmark_note) && (
        <View style={styles.bookmarkNoteBox}>
          <Text style={styles.bookmarkNoteText}>
            Catatan Pribadi: {otherProfile?.bookmark_note}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: 8,
  },
  otherActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  iconBtn: {
    padding: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surfaceCanvas,
  },
  iconBtnBookmarked: {
    backgroundColor: colors.brand[50],
    borderColor: colors.brand[200],
  },
  blockBtn: {
    padding: 9,
    borderRadius: 10,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  blockedBanner: {
    width: '100%',
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  blockedBannerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  blockedBannerText: {
    fontSize: 12.5,
    color: colors.warningText,
    flex: 1,
    lineHeight: 17,
  },
  unblockBannerBtn: {
    alignSelf: 'flex-end',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  unblockBannerBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.warningText,
  },
  staffBlock: {
    width: '100%',
    gap: 8,
  },
  roleNoticeBanner: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  roleNoticeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  roleNoticeText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.primary,
  },
  staffSubActions: {
    flexDirection: 'row',
    gap: 8,
  },
  bookmarkNoteBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bookmarkNoteText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    fontStyle: 'italic',
  },
});
