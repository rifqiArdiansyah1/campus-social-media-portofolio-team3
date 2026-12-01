import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Alert,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { X, UserCheck, UserX, Users, Trash2 } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import {
  FriendshipDetailResponse,
  FriendshipListResponse,
  FriendListResponse,
  FriendUserSummary,
} from '../../api/types';
import { getInitials } from '../../utils/formatting';
import { getTotalPagesNextParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS, invalidateSocialGraph } from '../../utils/socialSync';
import { EmptyState } from '../common/EmptyState';

export interface FriendsModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectUser: (userId: number) => void;
}

type FriendsTab = 'requests' | 'friends';

export function FriendsModal({ visible, onClose, onSelectUser }: FriendsModalProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<FriendsTab>('requests');

  const {
    data: requestsData,
    fetchNextPage: fetchMoreRequests,
    hasNextPage: hasMoreRequests,
    isFetchingNextPage: isFetchingMoreRequests,
    isLoading: isLoadingRequests,
    refetch: refetchRequests,
  } = useInfiniteQuery<FriendshipListResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.FRIENDSHIPS, 'incoming'],
    queryFn: async ({ pageParam = 1 }) => {
      const res = await apiClient.get<FriendshipListResponse>('/friendships', {
        params: { direction: 'incoming', page: pageParam, limit: 20 },
      });
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: getTotalPagesNextParam,
    enabled: visible,
  });

  const {
    data: friendsData,
    fetchNextPage: fetchMoreFriends,
    hasNextPage: hasMoreFriends,
    isFetchingNextPage: isFetchingMoreFriends,
    isLoading: isLoadingFriends,
    refetch: refetchFriends,
  } = useInfiniteQuery<FriendListResponse>({
    queryKey: SOCIAL_QUERY_KEYS.FRIENDS,
    queryFn: async ({ pageParam = 1 }) => {
      const res = await apiClient.get<FriendListResponse>('/friends', {
        params: { page: pageParam, limit: 20 },
      });
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: getTotalPagesNextParam,
    enabled: visible,
  });

  const decideRequestMutation = useMutation({
    mutationFn: async ({
      friendshipId,
      status,
    }: {
      friendshipId: number;
      status: 'diterima' | 'ditolak';
    }) => {
      await apiClient.patch(`/friendships/${friendshipId}`, { status });
    },
    onSuccess: async (_, vars) => {
      await invalidateSocialGraph(queryClient);
      refetchRequests();
      refetchFriends();
      if (vars.status === 'diterima') {
        Alert.alert('Berteman', 'Permintaan pertemanan diterima.');
      }
    },
    onError: (err: any) => {
      Alert.alert('Gagal', err?.message || 'Tidak dapat memproses permintaan pertemanan.');
    },
  });

  const removeFriendMutation = useMutation({
    mutationFn: async (friendshipId: number) => {
      await apiClient.delete(`/friendships/${friendshipId}`);
    },
    onSuccess: async () => {
      await invalidateSocialGraph(queryClient);
      refetchFriends();
    },
    onError: (err: any) => {
      Alert.alert('Gagal', err?.message || 'Tidak dapat menghapus teman.');
    },
  });

  const incomingRequests: FriendshipDetailResponse[] =
    requestsData?.pages.flatMap((p) => p.items) ?? [];
  const friends: FriendUserSummary[] = friendsData?.pages.flatMap((p) => p.items) ?? [];

  const handleConfirmRemove = (friend: FriendUserSummary) => {
    if (!friend.friendship_id) return;
    Alert.alert('Hapus Teman?', `Putuskan status pertemanan dengan ${friend.nama}?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => removeFriendMutation.mutate(friend.friendship_id!),
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Users size={20} color={colors.primary} />
            <Text style={styles.headerTitle}>Jejaring Teman</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Tutup">
            <X size={22} color={colors.onSurface} />
          </TouchableOpacity>
        </View>

        <View style={styles.tabs}>
          <TouchableOpacity
            onPress={() => setActiveTab('requests')}
            style={[styles.tab, activeTab === 'requests' && styles.tabActive]}
          >
            <Text style={[styles.tabText, activeTab === 'requests' && styles.tabTextActive]}>
              Permintaan ({requestsData?.pages[0]?.total ?? incomingRequests.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setActiveTab('friends')}
            style={[styles.tab, activeTab === 'friends' && styles.tabActive]}
          >
            <Text style={[styles.tabText, activeTab === 'friends' && styles.tabTextActive]}>
              Daftar Teman ({friendsData?.pages[0]?.total ?? friends.length})
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'requests' ? (
          <FlatList
            data={incomingRequests}
            keyExtractor={(item) => item.friendship_id.toString()}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <TouchableOpacity
                  style={styles.userRow}
                  onPress={() => {
                    onClose();
                    onSelectUser(item.counterpart.user_id);
                  }}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{getInitials(item.counterpart.nama)}</Text>
                  </View>
                  <View style={styles.userInfo}>
                    <Text style={styles.userName}>{item.counterpart.nama}</Text>
                    <Text style={styles.userSub}>
                      {item.counterpart.jurusan || 'Mahasiswa'}
                      {item.counterpart.angkatan ? ` • ${item.counterpart.angkatan}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={styles.rejectBtn}
                    disabled={decideRequestMutation.isPending}
                    onPress={() =>
                      decideRequestMutation.mutate({
                        friendshipId: item.friendship_id,
                        status: 'ditolak',
                      })
                    }
                  >
                    <UserX size={15} color={colors.dangerText} />
                    <Text style={styles.rejectText}>Tolak</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.acceptBtn}
                    disabled={decideRequestMutation.isPending}
                    onPress={() =>
                      decideRequestMutation.mutate({
                        friendshipId: item.friendship_id,
                        status: 'diterima',
                      })
                    }
                  >
                    <UserCheck size={15} color="#FFFFFF" />
                    <Text style={styles.acceptText}>Terima</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            onEndReached={() => hasMoreRequests && !isFetchingMoreRequests && fetchMoreRequests()}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={
              isLoadingRequests ? (
                <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
              ) : (
                <EmptyState
                  title="Tidak Ada Permintaan Masuk"
                  description="Permohonan pertemanan dari sesama mahasiswa akan tampil di sini."
                />
              )
            }
            contentContainerStyle={styles.listContent}
          />
        ) : (
          <FlatList
            data={friends}
            keyExtractor={(item) => item.user_id.toString()}
            renderItem={({ item }) => (
              <View style={styles.friendRow}>
                <TouchableOpacity
                  style={[styles.userRow, { flex: 1 }]}
                  onPress={() => {
                    onClose();
                    onSelectUser(item.user_id);
                  }}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{getInitials(item.nama)}</Text>
                  </View>
                  <View style={styles.userInfo}>
                    <Text style={styles.userName}>{item.nama}</Text>
                    <Text style={styles.userSub}>
                      {item.jurusan || 'Mahasiswa'}
                      {item.angkatan ? ` • ${item.angkatan}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
                {Boolean(item.friendship_id) && (
                  <TouchableOpacity
                    onPress={() => handleConfirmRemove(item)}
                    style={styles.removeBtn}
                    accessibilityLabel={`Hapus ${item.nama} dari daftar teman`}
                  >
                    <Trash2 size={16} color={colors.dangerText} />
                  </TouchableOpacity>
                )}
              </View>
            )}
            onEndReached={() => hasMoreFriends && !isFetchingMoreFriends && fetchMoreFriends()}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={
              isLoadingFriends ? (
                <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
              ) : (
                <EmptyState
                  title="Belum Ada Teman"
                  description="Temukan rekan kolaborasi di tab Jelajah untuk mulai berteman."
                />
              )
            }
            contentContainerStyle={styles.listContent}
          />
        )}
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
  tabs: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 14,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 12,
    marginBottom: 10,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  userSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.dangerText,
  },
  rejectText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.dangerText,
  },
  acceptBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  acceptText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  removeBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.dangerBg,
  },
});
