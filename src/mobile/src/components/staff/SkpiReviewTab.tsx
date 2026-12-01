import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Check, X, FileDown } from 'lucide-react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { ReviewQueueItemResponse, ReviewQueueListResponse } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { canAccessTargetSkpiTranscript } from '../../utils/skpiTranscriptHelpers';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { StaffDecisionModal } from '../features/StaffDecisionModal';

export interface SkpiReviewTabProps {
  onOpenStudentSkpiPdf: (studentUserId: number) => void;
}

export function SkpiReviewTab({ onOpenStudentSkpiPdf }: SkpiReviewTabProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [rejectTarget, setRejectTarget] = useState<ReviewQueueItemResponse | null>(null);

  const { data, isLoading, refetch, isRefetching } = useQuery<ReviewQueueListResponse>({
    queryKey: ['portfolio', 'review-queue'],
    queryFn: async () => {
      const res = await apiClient.get<ReviewQueueListResponse>('/portfolio/review-queue');
      return res.data;
    },
    staleTime: 15 * 1000,
  });

  const reviewMutation = useMutation({
    mutationFn: async ({
      id,
      status,
      note,
    }: {
      id: number;
      status: 'terverifikasi' | 'ditolak';
      note?: string;
    }) => {
      await apiClient.patch(`/portfolio/${id}/review`, {
        status_verifikasi: status,
        catatan_verifikasi: note || null,
      });
    },
    onSuccess: () => {
      setRejectTarget(null);
      Alert.alert('Verifikasi Selesai', 'Portofolio mahasiswa telah diproses.');
      queryClient.invalidateQueries({ queryKey: ['portfolio', 'review-queue'] });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.MODERATION });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.DASHBOARD });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.SKPI_TRANSCRIPT });
    },
    onError: (err: any) => {
      Alert.alert('Gagal Memproses', err?.message || 'Terjadi kesalahan sistem.');
    },
  });

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={data?.items ?? []}
        keyExtractor={(item) => item.portfolio_id.toString()}
        renderItem={({ item }) => {
          const canPdf = canAccessTargetSkpiTranscript(user, {
            user_id: item.user_id,
            role: 'mahasiswa',
            jurusan: item.author_jurusan,
          });

          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.authorName}>{item.author_nama}</Text>
                  <Text style={styles.prodiText}>
                    {item.author_jurusan || 'Mahasiswa'}
                    {item.author_nim ? ` • ${item.author_nim}` : ''}
                  </Text>
                </View>
                <Badge label={item.kategori.replace('_', ' ').toUpperCase()} variant="info" />
              </View>

              <Text style={styles.portfolioTitle}>{item.judul}</Text>
              {Boolean(item.deskripsi) && (
                <Text style={styles.contentText}>{item.deskripsi}</Text>
              )}

              {Boolean(item.nomor_dokumen) && (
                <Text style={[styles.prodiText, { marginBottom: 6 }]}>
                  No. Dokumen: {item.nomor_dokumen}
                </Text>
              )}

              {item.is_duplicate_dokumen && (
                <View style={{ marginBottom: 10 }}>
                  <Badge label="Peringatan: Duplikasi Nomor Dokumen Terdeteksi" variant="warning" />
                </View>
              )}

              <View style={styles.actionsRow}>
                <Button
                  title="Tolak"
                  variant="outline"
                  size="sm"
                  disabled={reviewMutation.isPending}
                  onPress={() => setRejectTarget(item)}
                  icon={<X size={14} color={colors.dangerText} />}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Verifikasi SKPI"
                  size="sm"
                  loading={
                    reviewMutation.isPending &&
                    reviewMutation.variables?.id === item.portfolio_id
                  }
                  disabled={reviewMutation.isPending}
                  onPress={() =>
                    reviewMutation.mutate({
                      id: item.portfolio_id,
                      status: 'terverifikasi',
                      note: 'Dokumen bukti valid',
                    })
                  }
                  icon={<Check size={14} color="#FFFFFF" />}
                  style={{ flex: 1 }}
                />
              </View>

              {canPdf && (
                <Button
                  title="Pratinjau Transkrip SKPI Mahasiswa (PDF)"
                  variant="outline"
                  size="sm"
                  onPress={() => onOpenStudentSkpiPdf(item.user_id)}
                  icon={<FileDown size={14} color={colors.primary} />}
                  style={{ marginTop: 8 }}
                />
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
          ) : (
            <EmptyState
              title="Tidak Ada Antrean Portofolio"
              description="Semua pengajuan dokumen SKPI mahasiswa program studi Anda telah dinilai."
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
        visible={Boolean(rejectTarget)}
        title="Tolak Pengajuan SKPI"
        subtitle={rejectTarget ? `Karya: ${rejectTarget.judul}` : undefined}
        confirmLabel="Tolak Dokumen"
        requireReason
        minLength={5}
        variant="danger"
        isSubmitting={reviewMutation.isPending}
        onClose={() => setRejectTarget(null)}
        onConfirm={(note) =>
          rejectTarget &&
          reviewMutation.mutate({
            id: rejectTarget.portfolio_id,
            status: 'ditolak',
            note,
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  authorName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  prodiText: {
    fontSize: 11.5,
    color: colors.onSurfaceVariant,
  },
  portfolioTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 6,
  },
  contentText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.onSurface,
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
});
