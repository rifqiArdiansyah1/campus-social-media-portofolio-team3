import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { X, Heart } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { PostLikerItemResponse, PostLikerListResponse } from '../../api/types';
import { getInitials } from '../../utils/formatting';
import { getHasMoreNextPageParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';

export interface PostLikersModalProps {
  visible: boolean;
  postId: number | null;
  onClose: () => void;
  onSelectUser: (userId: number) => void;
}

export function PostLikersModal({
  visible,
  postId,
  onClose,
  onSelectUser,
}: PostLikersModalProps) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useInfiniteQuery<PostLikerListResponse>({
      queryKey: [...SOCIAL_QUERY_KEYS.LIKES, postId],
      queryFn: async ({ pageParam = 1 }) => {
        const res = await apiClient.get<PostLikerListResponse>(`/posts/${postId}/likes`, {
          params: { page: pageParam, limit: 20 },
        });
        return res.data;
      },
      initialPageParam: 1,
      getNextPageParam: getHasMoreNextPageParam,
      enabled: visible && Boolean(postId),
    });

  const likers: PostLikerItemResponse[] = data?.pages.flatMap((p) => p.items ?? []) ?? [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Heart size={18} color={colors.recruitingCoralText} fill={colors.recruitingCoralText} />
            <Text style={styles.headerTitle}>
              Disukai Oleh ({data?.pages[0]?.total ?? likers.length})
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Tutup">
            <X size={22} color={colors.onSurface} />
          </TouchableOpacity>
        </View>

        <FlatList
          data={likers}
          keyExtractor={(item) => item.user_id.toString()}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.row}
              onPress={() => {
                onClose();
                onSelectUser(item.user_id);
              }}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(item.nama)}</Text>
              </View>
              <View style={styles.info}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.nama}
                  </Text>
                  {item.role !== 'mahasiswa' && (
                    <Badge
                      label={item.role === 'admin' ? 'Admin' : 'Kaprodi'}
                      variant="default"
                    />
                  )}
                </View>
                <Text style={styles.sub} numberOfLines={1}>
                  {item.jurusan || 'Civitas Kampus'}
                  {item.angkatan ? ` • ${item.angkatan}` : ''}
                </Text>
              </View>
            </TouchableOpacity>
          )}
          onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            isLoading ? (
              <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
            ) : (
              <EmptyState
                title="Belum Ada Apresiasi"
                description="Jadilah yang pertama menyukai postingan ini."
              />
            )
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 16 }} />
            ) : undefined
          }
          contentContainerStyle={styles.listContent}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  closeBtn: {
    padding: 4,
  },
  listContent: {
    padding: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  info: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  sub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
});
