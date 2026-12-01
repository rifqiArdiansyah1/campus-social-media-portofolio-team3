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
import { Check, X, RotateCcw, ShieldOff, Info } from 'lucide-react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { CommentModerationQueueItemResponse } from '../../api/types';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { StaffDecisionModal } from '../features/StaffDecisionModal';

export function CommentsModerationTab() {
  const queryClient = useQueryClient();
  const [modalState, setModalState] = useState<{
    commentId: number;
    decision: 'tolak' | 'minta_revisi' | 'hapus_konten';
    title: string;
    confirmLabel: string;
  } | null>(null);

  const { data, isLoading, refetch, isRefetching } = useQuery<
    CommentModerationQueueItemResponse[]
  >({
    queryKey: [...SOCIAL_QUERY_KEYS.MODERATION, 'comments'],
    queryFn: async () => {
      const res = await apiClient.get<CommentModerationQueueItemResponse[]>(
        '/moderation/comments/queue'
      );
      return res.data;
    },
    staleTime: 15 * 1000,
  });

  const decisionMutation = useMutation({
    mutationFn: async ({
      commentId,
      decision,
      note,
    }: {
      commentId: number;
      decision: 'setujui' | 'tolak' | 'minta_revisi' | 'hapus_konten';
      note?: string;
    }) => {
      await apiClient.post(`/moderation/comments/${commentId}/decision`, {
        keputusan: decision,
        catatan: note || null,
      });
    },
    onSuccess: () => {
      setModalState(null);
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.MODERATION });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.DASHBOARD });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.COMMENTS });
    },
    onError: (err: any) => {
      Alert.alert('Gagal Memproses Komentar', err?.message || 'Terjadi kesalahan.');
    },
  });

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={data ?? []}
        keyExtractor={(item) => item.comment_id.toString()}
        renderItem={({ item }) => {
          const canDecide = item.can_decide !== false;
          const pct =
            typeof item.confidence === 'number' ? `${Math.round(item.confidence * 100)}%` : null;

          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.authorName}>{item.author_name || 'Civitas Kampus'}</Text>
                  <Text style={styles.prodiText}>{item.author_jurusan || 'Program Studi'}</Text>
                </View>
                <Badge
                  label={`${item.label_ai || item.status}${pct ? ` • ${pct}` : ''}`}
                  variant={item.label_ai === 'aman' ? 'success' : 'warning'}
                />
              </View>

              {Boolean(item.post_excerpt) && (
                <View style={styles.quoteBox}>
                  <Text style={styles.quoteLabel}>Konteks Postingan:</Text>
                  <Text style={styles.quoteText} numberOfLines={2}>
                    "{item.post_excerpt}"
                  </Text>
                  {Boolean(item.parent_comment_excerpt) && (
                    <Text style={styles.quoteSub} numberOfLines={1}>
                      Membalas: "{item.parent_comment_excerpt}"
                    </Text>
                  )}
                </View>
              )}

              <Text style={styles.commentBody}>{item.isi}</Text>

              {Boolean(item.penjelasan_ai) && (
                <Text style={styles.aiExplain}>AI-2: {item.penjelasan_ai}</Text>
              )}

              {!canDecide ? (
                <View style={styles.readOnlyBanner}>
                  <Info size={14} color={colors.primary} />
                  <Text style={styles.readOnlyText}>
                    Mode Baca-Saja — Keputusan ditangani oleh Kaprodi{' '}
                    {item.forwarded_to_department || 'prodi penulis'} atau Admin.
                  </Text>
                </View>
              ) : (
                <View style={styles.actionsRow}>
                  <Button
                    title="Tolak"
                    variant="outline"
                    size="sm"
                    onPress={() =>
                      setModalState({
                        commentId: item.comment_id,
                        decision: 'tolak',
                        title: 'Tolak Komentar',
                        confirmLabel: 'Tolak',
                      })
                    }
                    icon={<X size={13} color={colors.dangerText} />}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Revisi"
                    variant="outline"
                    size="sm"
                    onPress={() =>
                      setModalState({
                        commentId: item.comment_id,
                        decision: 'minta_revisi',
                        title: 'Minta Revisi Komentar',
                        confirmLabel: 'Kirim Revisi',
                      })
                    }
                    icon={<RotateCcw size={13} color={colors.primary} />}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Takedown"
                    variant="danger"
                    size="sm"
                    onPress={() =>
                      setModalState({
                        commentId: item.comment_id,
                        decision: 'hapus_konten',
                        title: 'Takedown Komentar',
                        confirmLabel: 'Takedown',
                      })
                    }
                    icon={<ShieldOff size={13} color="#FFFFFF" />}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Setujui"
                    size="sm"
                    disabled={decisionMutation.isPending}
                    onPress={() =>
                      decisionMutation.mutate({ commentId: item.comment_id, decision: 'setujui' })
                    }
                    icon={<Check size={13} color="#FFFFFF" />}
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
              title="Antrean Komentar Bersih"
              description="Belum ada komentar yang memerlukan tinjauan AI atau moderator."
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
        visible={Boolean(modalState)}
        title={modalState?.title || 'Keputusan Komentar'}
        confirmLabel={modalState?.confirmLabel || 'Simpan'}
        requireReason
        minLength={5}
        variant={modalState?.decision === 'minta_revisi' ? 'primary' : 'danger'}
        isSubmitting={decisionMutation.isPending}
        onClose={() => setModalState(null)}
        onConfirm={(note) =>
          modalState &&
          decisionMutation.mutate({
            commentId: modalState.commentId,
            decision: modalState.decision,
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
  quoteBox: {
    backgroundColor: colors.surfaceCanvas,
    borderLeftWidth: 3,
    borderLeftColor: colors.borderStrong,
    borderRadius: 6,
    padding: 8,
    marginBottom: 8,
  },
  quoteLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#64748B',
  },
  quoteText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  quoteSub: {
    fontSize: 11.5,
    color: colors.primary,
    marginTop: 3,
  },
  commentBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.onSurface,
    fontWeight: '500',
    marginBottom: 8,
  },
  aiExplain: {
    fontSize: 11.5,
    color: colors.warningText,
    backgroundColor: colors.warningBg,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 10,
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brand[50],
    borderRadius: 8,
    padding: 8,
  },
  readOnlyText: {
    fontSize: 11.5,
    color: colors.primary,
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
});
