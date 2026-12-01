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
import { Check, X, RotateCcw } from 'lucide-react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { ModerationQueueItemResponse } from '../../api/types';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { StaffDecisionModal } from '../features/StaffDecisionModal';

export function PostsModerationTab() {
  const queryClient = useQueryClient();
  const [modalState, setModalState] = useState<{
    postId: number;
    decision: 'tolak' | 'minta_revisi';
    title: string;
    confirmLabel: string;
  } | null>(null);

  const { data, isLoading, refetch, isRefetching } = useQuery<ModerationQueueItemResponse[]>({
    queryKey: [...SOCIAL_QUERY_KEYS.MODERATION, 'queue'],
    queryFn: async () => {
      const res = await apiClient.get<ModerationQueueItemResponse[]>('/moderation/queue');
      return res.data;
    },
    staleTime: 15 * 1000,
  });

  const decisionMutation = useMutation({
    mutationFn: async ({
      postId,
      decision,
      note,
    }: {
      postId: number;
      decision: 'setujui' | 'tolak' | 'minta_revisi';
      note?: string;
    }) => {
      await apiClient.post(`/moderation/${postId}/decision`, {
        keputusan: decision,
        catatan: note || null,
      });
    },
    onSuccess: () => {
      setModalState(null);
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.MODERATION });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.REPORTS });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.DASHBOARD });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS });
    },
    onError: (err: any) => {
      Alert.alert('Gagal Memproses', err?.message || 'Terjadi kesalahan sistem.');
    },
  });

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={data ?? []}
        keyExtractor={(item) => item.post_id.toString()}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.authorName}>{item.author_name || 'Mahasiswa'}</Text>
                <Text style={styles.prodiText}>{item.author_jurusan || 'Program Studi'}</Text>
              </View>
              <Badge
                label={item.label_ai || item.status}
                variant={item.label_ai === 'aman' ? 'success' : 'warning'}
              />
            </View>

            <Text style={styles.contentText}>{item.isi}</Text>

            {Boolean(item.penjelasan_ai) && (
              <Text style={styles.aiHint}>AI-2: {item.penjelasan_ai}</Text>
            )}

            <View style={styles.actionsRow}>
              <Button
                title="Tolak"
                variant="outline"
                size="sm"
                onPress={() =>
                  setModalState({
                    postId: item.post_id,
                    decision: 'tolak',
                    title: 'Tolak Postingan',
                    confirmLabel: 'Tolak Postingan',
                  })
                }
                icon={<X size={14} color={colors.dangerText} />}
                style={{ flex: 1 }}
              />
              <Button
                title="Revisi"
                variant="outline"
                size="sm"
                onPress={() =>
                  setModalState({
                    postId: item.post_id,
                    decision: 'minta_revisi',
                    title: 'Minta Revisi Postingan',
                    confirmLabel: 'Kirim Revisi',
                  })
                }
                icon={<RotateCcw size={13} color={colors.primary} />}
                style={{ flex: 1 }}
              />
              <Button
                title="Setujui"
                size="sm"
                disabled={decisionMutation.isPending}
                onPress={() =>
                  decisionMutation.mutate({ postId: item.post_id, decision: 'setujui' })
                }
                icon={<Check size={14} color="#FFFFFF" />}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
          ) : (
            <EmptyState
              title="Tidak Ada Antrean Postingan"
              description="Seluruh postingan mahasiswa program studi Anda telah diverifikasi."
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
        title={modalState?.title || 'Keputusan Moderasi'}
        confirmLabel={modalState?.confirmLabel || 'Simpan'}
        requireReason
        minLength={5}
        variant={modalState?.decision === 'tolak' ? 'danger' : 'primary'}
        isSubmitting={decisionMutation.isPending}
        onClose={() => setModalState(null)}
        onConfirm={(note) =>
          modalState &&
          decisionMutation.mutate({
            postId: modalState.postId,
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
  contentText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.onSurface,
    marginBottom: 10,
  },
  aiHint: {
    fontSize: 11.5,
    color: colors.warningText,
    backgroundColor: colors.warningBg,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 6,
  },
});
