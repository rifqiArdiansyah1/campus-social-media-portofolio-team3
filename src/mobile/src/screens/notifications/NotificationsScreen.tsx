import React, { useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  AppState,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  Heart,
  MessageSquare,
  ShieldCheck,
  Award,
  UserPlus,
  Mail,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { NotificationResponse } from '../../api/types';
import { formatRelativeTime } from '../../utils/formatting';
import { getOffsetNextPageParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import {
  NotificationNavigationTarget,
  resolveNotificationTarget,
} from '../../utils/notificationRouter';
import { EmptyState } from '../../components/common/EmptyState';

export interface NotificationsScreenProps {
  onBack: () => void;
  onNavigateTarget: (target: NotificationNavigationTarget) => void;
}

const PAGE_LIMIT = 20;

function renderNotificationIcon(jenis: string) {
  if (jenis === 'post_disukai') return <Heart size={18} color={colors.recruitingCoralText} />;
  if (jenis.startsWith('komentar_')) return <MessageSquare size={18} color={colors.primary} />;
  if (jenis.includes('pesan')) return <Mail size={18} color={colors.secondary} />;
  if (jenis.startsWith('skpi_')) return <Award size={18} color={colors.matchEmeraldText} />;
  if (jenis.startsWith('pertemanan_')) return <UserPlus size={18} color={colors.primary} />;
  if (jenis.startsWith('moderasi_') || jenis.startsWith('laporan_')) {
    return <ShieldCheck size={18} color={colors.warningText} />;
  }
  return <Bell size={18} color={colors.onSurfaceVariant} />;
}

export function NotificationsScreen({
  onBack,
  onNavigateTarget,
}: NotificationsScreenProps) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
    isRefetching,
  } = useInfiniteQuery<NotificationResponse[]>({
    queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS,
    queryFn: async ({ pageParam = 0 }) => {
      const offset = typeof pageParam === 'number' ? pageParam : 0;
      const res = await apiClient.get<NotificationResponse[]>('/notifications', {
        params: { limit: PAGE_LIMIT, offset },
      });
      return res.data;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const currentOffset = allPages.slice(0, -1).reduce((sum, p) => sum + p.length, 0);
      return getOffsetNextPageParam(lastPage.length, currentOffset, PAGE_LIMIT);
    },
    staleTime: 15 * 1000,
  });

  useFocusEffect(
    useCallback(() => {
      refetch();
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD });

      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          refetch();
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD });
        }
      });
      return () => sub.remove();
    }, [refetch, queryClient])
  );

  const markReadMutation = useMutation({
    mutationFn: async (notificationId: number) => {
      await apiClient.patch(`/notifications/${notificationId}/read`);
      return notificationId;
    },
    onSuccess: (notificationId) => {
      queryClient.setQueryData(SOCIAL_QUERY_KEYS.NOTIFICATIONS, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page: NotificationResponse[]) =>
            page.map((n) => (n.notification_id === notificationId ? { ...n, is_read: true } : n))
          ),
        };
      });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await apiClient.patch('/notifications/read-all');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD });
    },
    onError: (err: any) => {
      Alert.alert('Gagal', err?.message || 'Tidak dapat menandai semua notifikasi.');
    },
  });

  const notifications = data?.pages.flat() ?? [];
  const hasUnread = notifications.some((n) => !n.is_read);

  const handlePressItem = (item: NotificationResponse) => {
    if (!item.is_read) {
      markReadMutation.mutate(item.notification_id);
    }
    const target = resolveNotificationTarget(item);
    if (target) {
      onNavigateTarget(target);
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <ArrowLeft size={22} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifikasi</Text>
        <TouchableOpacity
          onPress={() => hasUnread && markAllReadMutation.mutate()}
          disabled={!hasUnread || markAllReadMutation.isPending}
          style={styles.markAllBtn}
          accessibilityRole="button"
          accessibilityLabel="Tandai semua notifikasi dibaca"
        >
          <CheckCheck size={16} color={hasUnread ? colors.primary : '#94A3B8'} />
          <Text style={[styles.markAllText, !hasUnread && { color: '#94A3B8' }]}>
            Baca Semua
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.notification_id.toString()}
        renderItem={({ item }) => (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => handlePressItem(item)}
            style={[styles.card, !item.is_read && styles.unreadCard]}
            accessibilityRole="button"
            accessibilityLabel={`${item.judul}: ${item.isi}`}
          >
            <View style={styles.iconCircle}>{renderNotificationIcon(item.jenis)}</View>
            <View style={styles.cardBody}>
              <View style={styles.cardTopRow}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.judul}
                </Text>
                {!item.is_read && <View style={styles.unreadDot} />}
              </View>
              <Text style={styles.cardMessage} numberOfLines={3}>
                {item.isi}
              </Text>
              <Text style={styles.cardTime}>{formatRelativeTime(item.created_at)}</Text>
            </View>
          </TouchableOpacity>
        )}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 48 }} />
          ) : (
            <EmptyState
              title="Belum Ada Notifikasi"
              description="Aktivitas like, komentar, pesan kolaborasi, pertemanan, dan verifikasi SKPI akan muncul di sini."
            />
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 16 }} />
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetch();
              queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD });
            }}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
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
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  markAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  listContent: {
    padding: 14,
    paddingBottom: 32,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  unreadCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderColor: colors.brand[200],
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.recruitingCoralText,
  },
  cardMessage: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
    marginTop: 4,
  },
  cardTime: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 6,
  },
});
