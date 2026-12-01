import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Lock, Info } from 'lucide-react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { ReportActionRequest, ReportResponse } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { formatRelativeTime } from '../../utils/formatting';
import { normalizeProdiName } from '../../utils/skpiTranscriptHelpers';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { StaffDecisionModal } from '../features/StaffDecisionModal';

type TargetFilter = 'all' | 'post' | 'comment' | 'message';

export function ReportsModerationTab() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [targetFilter, setTargetFilter] = useState<TargetFilter>('all');

  const [actionModal, setActionModal] = useState<{
    reportId: number;
    status: ReportActionRequest['status'];
    tindakan: ReportActionRequest['tindakan_diambil'];
    title: string;
    confirmLabel: string;
    requireReason: boolean;
  } | null>(null);

  const { data, isLoading, refetch, isRefetching } = useQuery<ReportResponse[]>({
    queryKey: [...SOCIAL_QUERY_KEYS.REPORTS, targetFilter],
    queryFn: async () => {
      const res = await apiClient.get<ReportResponse[]>('/reports', {
        params: targetFilter === 'all' ? undefined : { target_type: targetFilter },
      });
      return res.data;
    },
    staleTime: 15 * 1000,
  });

  const actionMutation = useMutation({
    mutationFn: async ({
      reportId,
      status,
      tindakan,
      note,
    }: {
      reportId: number;
      status: ReportActionRequest['status'];
      tindakan: ReportActionRequest['tindakan_diambil'];
      note?: string;
    }) => {
      await apiClient.patch(`/reports/${reportId}`, {
        status,
        tindakan_diambil: tindakan,
        catatan_tinjauan: note || null,
      });
    },
    onSuccess: () => {
      setActionModal(null);
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.REPORTS });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.MODERATION });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.DASHBOARD });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS });
    },
    onError: (err: any) => {
      Alert.alert('Gagal Menindaklanjuti', err?.message || 'Terjadi kesalahan.');
    },
  });

  const canActOnReport = (item: ReportResponse): boolean => {
    if (role === 'admin') return true;
    if (item.forwarded_to_department) {
      return (
        normalizeProdiName(user?.jurusan) === normalizeProdiName(item.forwarded_to_department)
      );
    }
    return true;
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.filterBar}>
        {(
          [
            { key: 'all', label: 'Semua' },
            { key: 'post', label: 'Postingan' },
            { key: 'comment', label: 'Komentar' },
            { key: 'message', label: 'Pesan DM' },
          ] as { key: TargetFilter; label: string }[]
        ).map((tab) => {
          const active = targetFilter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setTargetFilter(tab.key)}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        data={data ?? []}
        keyExtractor={(item) => item.report_id.toString()}
        renderItem={({ item }) => {
          const targetType = item.target_type || 'post';
          const isResolved = item.status === 'selesai' || item.status === 'diabaikan';
          const hasAuthority = canActOnReport(item);
          const deleteAction: ReportActionRequest['tindakan_diambil'] =
            targetType === 'message'
              ? 'pesan_dihapus'
              : targetType === 'comment'
                ? 'komentar_dihapus'
                : 'postingan_dihapus';

          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.badgesRow}>
                  <Badge label={item.kategori_laporan.toUpperCase()} variant="danger" />
                  <Badge
                    label={
                      targetType === 'message'
                        ? 'DM'
                        : targetType === 'comment'
                          ? 'KOMENTAR'
                          : 'POST'
                    }
                    variant="info"
                  />
                </View>
                <Text style={styles.timeText}>{formatRelativeTime(item.created_at)}</Text>
              </View>

              <Text style={styles.reportReason}>Alasan Pelapor: {item.alasan}</Text>

              {Boolean(item.forwarding_note) && (
                <View style={styles.forwardBanner}>
                  <Info size={14} color={colors.primary} />
                  <Text style={styles.forwardText}>{item.forwarding_note}</Text>
                </View>
              )}

              {/* Target 1: Post Snippet */}
              {targetType === 'post' && Boolean(item.post) && (
                <View style={styles.previewBox}>
                  <Text style={styles.previewAuthor}>
                    Penulis: {item.post?.author?.nama} ({item.post?.author?.jurusan || 'Prodi'})
                  </Text>
                  <Text style={styles.previewBody} numberOfLines={3}>
                    {item.post?.isi}
                  </Text>
                </View>
              )}

              {/* Target 2: Comment Snippet */}
              {targetType === 'comment' && (
                <View style={styles.previewBox}>
                  {Boolean(item.reported_comment?.author) && (
                    <Text style={styles.previewAuthor}>
                      Komentator: {item.reported_comment!.author!.nama} (
                      {item.reported_comment!.author!.jurusan || 'Prodi'})
                    </Text>
                  )}
                  <Text style={styles.previewBody}>
                    {item.reported_comment?.isi || item.content_snapshot || '[Bukti tersimpan]'}
                  </Text>
                </View>
              )}

              {/* Target 3: Privacy-Preserving DM Snippet Audit */}
              {targetType === 'message' && Boolean(item.reported_message) && (
                <View style={styles.dmAuditWrap}>
                  <View style={styles.privacyBanner}>
                    <Lock size={13} color={colors.secondary} />
                    <Text style={styles.privacyText}>
                      {item.reported_message!.privacy_notice}
                    </Text>
                  </View>

                  <View style={styles.snippetList}>
                    {(item.reported_message!.context_messages ?? []).map((ctx) => (
                      <View
                        key={ctx.message_id}
                        style={[
                          styles.ctxMsgRow,
                          ctx.is_reported_target && styles.ctxMsgTarget,
                        ]}
                      >
                        <Text style={styles.ctxSender}>
                          {ctx.sender_nama}
                          {ctx.is_reported_target ? ' (Terlapor)' : ''}:
                        </Text>
                        <Text style={styles.ctxBody}>{ctx.isi}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {isResolved ? (
                <View style={styles.resolvedTag}>
                  <Text style={styles.resolvedTagText}>
                    Status: {item.status.toUpperCase()} ({item.tindakan_diambil || '-'})
                  </Text>
                </View>
              ) : !hasAuthority ? (
                <View style={styles.forwardBanner}>
                  <Text style={styles.forwardText}>
                    Diteruskan ke prodi terlapor ({item.forwarded_to_department || 'Admin'}) untuk tindakan.
                  </Text>
                </View>
              ) : (
                <View style={styles.actionsRow}>
                  <Button
                    title="Abaikan"
                    variant="outline"
                    size="sm"
                    onPress={() =>
                      setActionModal({
                        reportId: item.report_id,
                        status: 'diabaikan',
                        tindakan: 'laporan_ditolak',
                        title: 'Abaikan Laporan',
                        confirmLabel: 'Tandai Diabaikan',
                        requireReason: false,
                      })
                    }
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Peringatan"
                    variant="outline"
                    size="sm"
                    onPress={() =>
                      setActionModal({
                        reportId: item.report_id,
                        status: 'selesai',
                        tindakan: 'peringatan',
                        title: 'Beri Peringatan Resmi',
                        confirmLabel: 'Kirim Peringatan',
                        requireReason: false,
                      })
                    }
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Takedown"
                    variant="danger"
                    size="sm"
                    onPress={() =>
                      setActionModal({
                        reportId: item.report_id,
                        status: 'selesai',
                        tindakan: deleteAction,
                        title:
                          targetType === 'message'
                            ? 'Takedown Pesan Terlapor'
                            : targetType === 'comment'
                              ? 'Takedown Komentar Terlapor'
                              : 'Takedown Postingan Terlapor',
                        confirmLabel: 'Takedown Konten',
                        requireReason: true,
                      })
                    }
                    style={{ flex: 1 }}
                  />
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
          ) : (
            <EmptyState
              title="Tidak Ada Laporan Masuk"
              description="Komunitas aman. Belum ada laporan pelanggaran pada filter ini."
            />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
            }}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={styles.listContent}
      />

      <StaffDecisionModal
        visible={Boolean(actionModal)}
        title={actionModal?.title || 'Tindak Lanjut Laporan'}
        confirmLabel={actionModal?.confirmLabel || 'Simpan'}
        requireReason={Boolean(actionModal?.requireReason)}
        minLength={5}
        variant={actionModal?.tindakan === 'laporan_ditolak' ? 'primary' : 'danger'}
        isSubmitting={actionMutation.isPending}
        onClose={() => setActionModal(null)}
        onConfirm={(note) =>
          actionModal &&
          actionMutation.mutate({
            reportId: actionModal.reportId,
            status: actionModal.status,
            tindakan: actionModal.tindakan,
            note: note || undefined,
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  filterBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerLow,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
  },
  filterText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 6,
  },
  timeText: {
    fontSize: 11,
    color: '#64748B',
  },
  reportReason: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.onSurface,
    marginBottom: 8,
  },
  forwardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brand[50],
    borderRadius: 8,
    padding: 8,
    marginBottom: 8,
  },
  forwardText: {
    fontSize: 11.5,
    color: colors.primary,
    flex: 1,
  },
  previewBox: {
    backgroundColor: colors.surfaceContainerLow,
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
  },
  previewAuthor: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 4,
  },
  previewBody: {
    fontSize: 12.5,
    color: colors.onSurface,
    lineHeight: 18,
  },
  dmAuditWrap: {
    marginBottom: 10,
    gap: 8,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderRadius: 8,
    padding: 8,
  },
  privacyText: {
    fontSize: 11.5,
    color: colors.secondary,
    flex: 1,
    lineHeight: 16,
  },
  snippetList: {
    gap: 6,
  },
  ctxMsgRow: {
    backgroundColor: colors.surfaceCanvas,
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  ctxMsgTarget: {
    backgroundColor: colors.dangerBg,
    borderColor: '#FECACA',
  },
  ctxSender: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 2,
  },
  ctxBody: {
    fontSize: 12.5,
    color: colors.onSurface,
  },
  resolvedTag: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 8,
  },
  resolvedTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 6,
  },
});
