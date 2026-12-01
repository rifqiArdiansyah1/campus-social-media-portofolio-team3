import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  Search,
  Shield,
  Users,
  WifiOff,
  Check,
  CheckCheck,
  ChevronRight,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { ConversationListResponse, ConversationSummaryResponse } from '../../api/types';
import { useChat } from '../../context/ChatContext';
import { formatRelativeTime, getInitials } from '../../utils/formatting';
import { getCursorNextPageParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { EmptyState } from '../../components/common/EmptyState';

export interface InboxScreenProps {
  onOpenConversation: (conversationId: number) => void;
  initialFilter?: InboxFilter;
}

export type InboxFilter = 'semua' | 'belum_dibaca' | 'permintaan';

export function InboxScreen({
  onOpenConversation,
  initialFilter = 'semua',
}: InboxScreenProps) {
  const insets = useSafeAreaInsets();
  const { isPollingFallback, totalUnread, pendingRequestsCount } = useChat();
  const [activeFilter, setActiveFilter] = useState<InboxFilter>(initialFilter);
  const [searchText, setSearchText] = useState('');

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
    isRefetching,
  } = useInfiniteQuery<ConversationListResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.CONVERSATIONS, activeFilter],
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<ConversationListResponse>('/conversations', {
        params: {
          filter: activeFilter,
          cursor: typeof pageParam === 'string' ? pageParam : undefined,
          limit: 20,
        },
      });
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: getCursorNextPageParam,
    staleTime: 15 * 1000,
    refetchInterval: isPollingFallback ? 30_000 : false,
  });

  useFocusEffect(
    useCallback(() => {
      refetch();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') refetch();
      });
      return () => sub.remove();
    }, [refetch])
  );

  const conversations = useMemo<ConversationSummaryResponse[]>(
    () => data?.pages.flatMap((p) => p.items ?? []) ?? [],
    [data]
  );

  const filteredConversations = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const name = c.participant.nama.toLowerCase();
      const prodi = (c.participant.jurusan || '').toLowerCase();
      const snippet = (c.last_message_snippet || '').toLowerCase();
      const ctxTitle = (c.context?.title || '').toLowerCase();
      return name.includes(q) || prodi.includes(q) || snippet.includes(q) || ctxTitle.includes(q);
    });
  }, [conversations, searchText]);

  const badgeUnread = data?.pages[0]?.total_unread ?? totalUnread;
  const badgePending = data?.pages[0]?.pending_requests_count ?? pendingRequestsCount;

  const renderHeader = () => (
    <View style={styles.headerBlock}>
      {isPollingFallback && (
        <View style={styles.fallbackBanner}>
          <WifiOff size={14} color={colors.warningText} />
          <Text style={styles.fallbackText}>
            Koneksi real-time terputus — Sinkronisasi otomatis via REST aktif (30 detik)
          </Text>
        </View>
      )}

      {activeFilter === 'semua' && badgePending > 0 && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveFilter('permintaan')}
          style={styles.requestsCallout}
        >
          <View style={styles.calloutIcon}>
            <Users size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.calloutTitle}>
              Permintaan Pesan Kolaborasi ({badgePending})
            </Text>
            <Text style={styles.calloutSub}>
              Pesan pembuka dari mahasiswa non-teman menunggu tinjauan Anda
            </Text>
          </View>
          <ChevronRight size={18} color={colors.primary} />
        </TouchableOpacity>
      )}
    </View>
  );

  const renderRow = ({ item }: { item: ConversationSummaryResponse }) => {
    const isUnavailable = item.participant.friendship_status === 'unavailable';
    const isIncomingRequest = item.status === 'permintaan' && !item.is_initiator;
    const isWaitingRequest = item.status === 'permintaan' && item.is_initiator;
    const unread = item.unread_count ?? 0;

    return (
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => onOpenConversation(item.conversation_id)}
        style={[styles.rowCard, isUnavailable && styles.unavailableRow]}
      >
        <View style={[styles.avatar, isUnavailable && styles.avatarMuted]}>
          <Text style={styles.avatarText}>{getInitials(item.participant.nama)}</Text>
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={[styles.rowName, isUnavailable && styles.mutedText]} numberOfLines={1}>
              {item.participant.nama}
              {!isUnavailable && item.participant.jurusan
                ? ` • ${item.participant.jurusan}`
                : ''}
            </Text>
            <Text style={styles.rowTime}>
              {formatRelativeTime(item.last_message_at || item.updated_at)}
            </Text>
          </View>

          {isUnavailable ? (
            <View style={styles.unavailableChip}>
              <Text style={styles.unavailableChipText}>Percakapan tidak tersedia</Text>
            </View>
          ) : isIncomingRequest ? (
            <View style={styles.incomingChip}>
              <Text style={styles.incomingChipText}>Permintaan Kolaborasi</Text>
            </View>
          ) : isWaitingRequest ? (
            <View style={styles.waitingChip}>
              <Text style={styles.waitingChipText}>Menunggu Persetujuan</Text>
            </View>
          ) : null}

          {Boolean(item.context) && !isUnavailable && (
            <Text style={styles.contextLine} numberOfLines={1}>
              Konteks: {item.context!.is_unavailable ? 'Konten tidak lagi tersedia' : item.context!.title}
            </Text>
          )}

          <View style={styles.snippetRow}>
            <Text
              style={[
                styles.snippetText,
                unread > 0 && styles.snippetUnread,
                isUnavailable && styles.mutedText,
              ]}
              numberOfLines={1}
            >
              {item.last_message_snippet || 'Mulai percakapan kolaborasi...'}
            </Text>

            {unread > 0 ? (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>{unread > 99 ? '99+' : unread}</Text>
              </View>
            ) : !isUnavailable &&
              item.last_message_id &&
              item.partner_last_read_message_id &&
              item.last_message_id <= item.partner_last_read_message_id ? (
              <CheckCheck size={14} color={colors.primary} />
            ) : !isUnavailable && item.last_message_id ? (
              <Check size={14} color="#94A3B8" />
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={[styles.topHeader, { paddingTop: Math.max(insets.top, 14) }]}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.title}>Pesan Kolaborasi</Text>
            <Text style={styles.subtitle}>Terhubung aman dengan rekan kampus</Text>
          </View>
          <View style={styles.privacyPill}>
            <Shield size={13} color={colors.secondary} />
            <Text style={styles.privacyPillText}>Privat</Text>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Search size={16} color="#64748B" />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Cari percakapan atau mahasiswa..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>

        <View style={styles.filterTabs}>
          <TouchableOpacity
            onPress={() => setActiveFilter('semua')}
            style={[styles.filterTab, activeFilter === 'semua' && styles.filterTabActive]}
          >
            <Text style={[styles.filterText, activeFilter === 'semua' && styles.filterTextActive]}>
              Semua
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveFilter('belum_dibaca')}
            style={[styles.filterTab, activeFilter === 'belum_dibaca' && styles.filterTabActive]}
          >
            <Text
              style={[styles.filterText, activeFilter === 'belum_dibaca' && styles.filterTextActive]}
            >
              Belum Dibaca
            </Text>
            {badgeUnread > 0 && (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{badgeUnread}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveFilter('permintaan')}
            style={[styles.filterTab, activeFilter === 'permintaan' && styles.filterTabActive]}
          >
            <Text
              style={[styles.filterText, activeFilter === 'permintaan' && styles.filterTextActive]}
            >
              Permintaan
            </Text>
            {badgePending > 0 && (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{badgePending}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={filteredConversations}
        keyExtractor={(item) => item.conversation_id.toString()}
        renderItem={renderRow}
        ListHeaderComponent={renderHeader}
        onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 48 }} />
          ) : (
            <EmptyState
              title={
                activeFilter === 'belum_dibaca'
                  ? 'Tidak Ada Pesan Belum Dibaca'
                  : activeFilter === 'permintaan'
                    ? 'Tidak Ada Permintaan Kolaborasi'
                    : 'Belum Ada Percakapan'
              }
              description={
                activeFilter === 'semua'
                  ? 'Kirim pesan kolaborasi dari profil mahasiswa atau kartu rekomendasi AI di tab Jelajah!'
                  : 'Semua percakapan di filter ini sudah bersih.'
              }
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
              void refetch();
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
  topHeader: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.onSurface,
  },
  subtitle: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 1,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  privacyPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.onSurface,
  },
  filterTabs: {
    flexDirection: 'row',
    gap: 6,
  },
  filterTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainerLow,
  },
  filterTabActive: {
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
  tabBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: colors.recruitingCoralText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  headerBlock: {
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  fallbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  fallbackText: {
    fontSize: 11.5,
    color: colors.warningText,
    flex: 1,
  },
  requestsCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.brand[50],
    borderWidth: 1,
    borderColor: colors.brand[200],
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  calloutIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primary,
  },
  calloutSub: {
    fontSize: 11.5,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  listContent: {
    paddingBottom: 32,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 14,
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 12,
  },
  unavailableRow: {
    backgroundColor: '#F8FAFC',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMuted: {
    backgroundColor: '#CBD5E1',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  rowBody: {
    flex: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
    flex: 1,
  },
  rowTime: {
    fontSize: 11,
    color: '#64748B',
  },
  mutedText: {
    color: '#64748B',
  },
  unavailableChip: {
    alignSelf: 'flex-start',
    backgroundColor: '#E2E8F0',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  unavailableChipText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#475569',
  },
  incomingChip: {
    alignSelf: 'flex-start',
    backgroundColor: '#CCFBF1',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  incomingChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.secondary,
  },
  waitingChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.warningBg,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  waitingChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.warningText,
  },
  contextLine: {
    fontSize: 11.5,
    color: colors.primary,
    marginTop: 3,
    fontWeight: '500',
  },
  snippetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  snippetText: {
    fontSize: 12.5,
    color: colors.onSurfaceVariant,
    flex: 1,
  },
  snippetUnread: {
    fontWeight: '700',
    color: colors.onSurface,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: colors.recruitingCoralText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
});
