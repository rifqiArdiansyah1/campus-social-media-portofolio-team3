import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Bell, Shield, MessageSquarePlus } from 'lucide-react-native';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import {
  PostDetailResponse,
  PostFeedResponse,
  PostLikeStatusResponse,
  DashboardSummaryResponse,
  SkpiSummaryResponse,
  ModeratorDashboardSummary,
  AdminDashboardSummary,
  UnreadCountResponse,
} from '../../api/types';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { togglePostLikeOptimistic } from '../../utils/commentHelpers';
import { useAuth } from '../../context/AuthContext';
import { getInitials } from '../../utils/formatting';
import { ScopeTabBar, FeedScope } from '../../components/feed/ScopeTabBar';
import { PostItemCard } from '../../components/feed/PostItemCard';
import { DashboardReviewAlert } from '../../components/home/DashboardReviewAlert';
import { StudentSkpiWidget } from '../../components/home/StudentSkpiWidget';
import { EmptyState } from '../../components/common/EmptyState';
import { ReportPostModal } from '../../components/features/ReportPostModal';
import { PostLikersModal } from '../../components/features/PostLikersModal';
import { CollaborationDmModal } from '../../components/features/CollaborationDmModal';
import { SkpiTranscriptSheet } from '../../components/features/SkpiTranscriptSheet';

export interface HomeScreenProps {
  onNavigateToCreatePost: () => void;
  onNavigateToCreatePortfolio: () => void;
  onNavigateToPortfolioTab: () => void;
  onNavigateToStaffQueue: () => void;
  onNavigateToNotifications: () => void;
  onNavigateToPostDetail: (postId: number, focusCommentId?: number) => void;
  onNavigateToChatRoom: (conversationId: number) => void;
  onNavigateToUserProfile: (userId: number) => void;
}

export function HomeScreen({
  onNavigateToCreatePost,
  onNavigateToCreatePortfolio,
  onNavigateToPortfolioTab,
  onNavigateToStaffQueue,
  onNavigateToNotifications,
  onNavigateToPostDetail,
  onNavigateToChatRoom,
  onNavigateToUserProfile,
}: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [activeScope, setActiveScope] = useState<FeedScope>('all');

  const isStaff = role === 'moderator' || role === 'admin';
  const isStudent = role === 'mahasiswa';
  const hasProdi = Boolean(user?.jurusan);

  // Unread notifications single source of truth
  const { data: unreadData, refetch: refetchUnreadCount } = useQuery<UnreadCountResponse>({
    queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD,
    queryFn: async () => {
      const res = await apiClient.get<UnreadCountResponse>('/notifications/unread-count');
      return res.data;
    },
    staleTime: 30 * 1000,
  });

  useFocusEffect(
    useCallback(() => {
      refetchUnreadCount();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          refetchUnreadCount();
        }
      });
      return () => sub.remove();
    }, [refetchUnreadCount])
  );

  const unreadNotifCount = unreadData?.unread_count ?? 0;

  // 1. Fetch Staff Queue Summary if moderator/admin
  const { data: dashboardSummary } = useQuery<DashboardSummaryResponse>({
    queryKey: ['dashboard', 'summary'],
    queryFn: async () => {
      const res = await apiClient.get<DashboardSummaryResponse>('/dashboard/summary');
      return res.data;
    },
    enabled: isStaff,
    staleTime: 60 * 1000,
  });

  // 2. Fetch Student SKPI Summary if mahasiswa
  const { data: skpiSummary } = useQuery<SkpiSummaryResponse>({
    queryKey: ['portfolio', 'skpi-summary'],
    queryFn: async () => {
      const res = await apiClient.get<SkpiSummaryResponse>('/portfolio/skpi-summary');
      return res.data;
    },
    enabled: isStudent,
    staleTime: 2 * 60 * 1000,
  });

  // 3. Infinite Keyset Feed Query
  const {
    data: feedData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading: isLoadingFeed,
    refetch: refetchFeed,
    isRefetching,
  } = useInfiniteQuery({
    queryKey: ['posts', activeScope],
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<PostFeedResponse>('/posts', {
        params: {
          scope: activeScope,
          cursor: pageParam || undefined,
          limit: 10,
        },
      });
      return res.data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => (lastPage.has_more ? lastPage.next_cursor : undefined),
    staleTime: 30 * 1000,
  });

  // Flatten posts from pages
  const posts: PostDetailResponse[] =
    feedData?.pages.flatMap((page) => page.items) || [];

  // State for ReportPostModal, PostLikersModal, CollaborationDmModal, and SkpiTranscriptSheet
  const [reportingPost, setReportingPost] = useState<PostDetailResponse | null>(null);
  const [likersPostId, setLikersPostId] = useState<number | null>(null);
  const [dmTargetPost, setDmTargetPost] = useState<PostDetailResponse | null>(null);
  const [isSkpiSheetOpen, setIsSkpiSheetOpen] = useState(false);

  const toggleLikeMutation = useMutation({
    mutationFn: async (target: PostDetailResponse) => {
      if (target.is_liked) {
        const res = await apiClient.delete<PostLikeStatusResponse>(`/posts/${target.post_id}/like`);
        return res.data;
      }
      const res = await apiClient.put<PostLikeStatusResponse>(`/posts/${target.post_id}/like`);
      return res.data;
    },
    onMutate: async (target) => {
      await queryClient.cancelQueries({ queryKey: ['posts', activeScope] });
      const prev = queryClient.getQueryData(['posts', activeScope]);
      queryClient.setQueryData(['posts', activeScope], (oldData: any) => {
        if (!oldData) return oldData;
        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            items: page.items.map((item: PostDetailResponse) =>
              item.post_id === target.post_id ? togglePostLikeOptimistic(item) : item
            ),
          })),
        };
      });
      return { prev };
    },
    onSuccess: (statusData) => {
      queryClient.setQueryData(['posts', activeScope], (oldData: any) => {
        if (!oldData) return oldData;
        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            items: page.items.map((item: PostDetailResponse) =>
              item.post_id === statusData.post_id
                ? {
                    ...item,
                    likes_count: statusData.likes_count,
                    is_liked: statusData.is_liked,
                  }
                : item
            ),
          })),
        };
      });
    },
    onError: (err: any, _, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['posts', activeScope], ctx.prev);
      }
      Alert.alert('Gagal', err?.message || 'Tidak dapat memperbarui status apresiasi.');
    },
  });

  const handleReportPost = (postId: number) => {
    const targetPost = posts.find((p) => p.post_id === postId);
    if (targetPost) {
      setReportingPost(targetPost);
    }
  };

  const handleReportSuccess = (reportedPostId: number) => {
    queryClient.setQueryData(['posts', activeScope], (oldData: any) => {
      if (!oldData) return oldData;
      return {
        ...oldData,
        pages: oldData.pages.map((page: any) => ({
          ...page,
          items: page.items.map((item: PostDetailResponse) =>
            item.post_id === reportedPostId
              ? { ...item, reported_by_me: true, can_report: false }
              : item
          ),
        })),
      };
    });
  };

  // Extract staff metrics
  const staffSummary = isStaff ? (dashboardSummary as ModeratorDashboardSummary | AdminDashboardSummary | undefined) : undefined;
  const pendingPosts = staffSummary?.pending_posts || 0;
  const pendingComments = staffSummary?.pending_comments || 0;
  const pendingReports = staffSummary?.pending_reports || 0;
  const pendingPortfolios = staffSummary?.pending_portfolio_reviews || 0;

  const renderHeader = () => (
    <View>
      {/* Top Banner Greeting */}
      <View style={[styles.greetingBar, { paddingTop: Math.max(insets.top, 14) }]}>
        <View style={styles.userInfoRow}>
          <View style={styles.userAvatar}>
            <Text style={styles.avatarInitials}>{getInitials(user?.nama)}</Text>
          </View>
          <View>
            <Text style={styles.greetingSubtitle}>Selamat Datang,</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.nama || 'Mahasiswa'}
            </Text>
          </View>
        </View>

        <View style={styles.headerActionsRow}>
          <TouchableOpacity
            style={styles.bellBtn}
            onPress={onNavigateToNotifications}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              unreadNotifCount > 0
                ? `Buka notifikasi, ${unreadNotifCount} belum dibaca`
                : 'Buka notifikasi'
            }
          >
            <Bell size={20} color={colors.onSurface} />
            {unreadNotifCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {isStaff && (
            <TouchableOpacity
              style={styles.staffBadgeBtn}
              onPress={onNavigateToStaffQueue}
              activeOpacity={0.8}
            >
              <Shield size={16} color="#FFFFFF" />
              <Text style={styles.staffBadgeText}>Moderasi</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Staff Alert Banner */}
      {isStaff && (
        <DashboardReviewAlert
          pendingPosts={pendingPosts}
          pendingComments={pendingComments}
          pendingReports={pendingReports}
          pendingPortfolios={pendingPortfolios}
          onPressAction={onNavigateToStaffQueue}
        />
      )}

      {/* Student SKPI Points Banner */}
      {isStudent && Boolean(skpiSummary) && (
        <StudentSkpiWidget
          totalPoints={skpiSummary!.total_poin}
          totalVerified={skpiSummary!.total_terverifikasi}
          pendingReview={skpiSummary!.menunggu_review || 0}
          onPressView={onNavigateToPortfolioTab}
          onPressAdd={onNavigateToCreatePortfolio}
          onPressTranscriptPdf={() => setIsSkpiSheetOpen(true)}
        />
      )}

      {/* Scope Filter Tabs */}
      <ScopeTabBar
        activeScope={activeScope}
        onChangeScope={setActiveScope}
        showProdi={hasProdi}
        showFriends={isStudent}
      />
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={posts}
        keyExtractor={(item) => item.post_id.toString()}
        renderItem={({ item }) => (
          <PostItemCard
            post={item}
            onPressAuthor={onNavigateToUserProfile}
            onPressPost={(p) => onNavigateToPostDetail(p.post_id)}
            onToggleLike={(p) => toggleLikeMutation.mutate(p)}
            onPressLikers={(postId) => setLikersPostId(postId)}
            onPressMessage={(p) => setDmTargetPost(p)}
            onReport={handleReportPost}
          />
        )}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={
          !isLoadingFeed ? (
            <EmptyState
              title="Belum Ada Postingan"
              description={
                activeScope === 'friends'
                  ? 'Belum ada postingan dari teman Anda. Tambahkan teman di tab Jelajah!'
                  : activeScope === 'prodi'
                  ? 'Belum ada postingan dari rekan satu program studi Anda.'
                  : 'Jadilah yang pertama membagikan karya atau proyek di kampus!'
              }
              actionTitle={isStudent ? 'Buat Postingan Baru' : undefined}
              onAction={isStudent ? onNavigateToCreatePost : undefined}
            />
          ) : (
            <View style={styles.feedLoadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <View style={styles.loadingMore}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : undefined
        }
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetchFeed();
              refetchUnreadCount();
              if (isStaff) queryClient.invalidateQueries({ queryKey: ['dashboard', 'summary'] });
              if (isStudent) queryClient.invalidateQueries({ queryKey: ['portfolio', 'skpi-summary'] });
            }}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={styles.listContent}
      />

      {/* FAB: Buat Postingan Baru (Mahasiswa) */}
      {isStudent && (
        <TouchableOpacity
          style={styles.fab}
          activeOpacity={0.85}
          onPress={onNavigateToCreatePost}
        >
          <MessageSquarePlus size={24} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      {/* Modal Laporkan Postingan */}
      <ReportPostModal
        visible={!!reportingPost}
        postId={reportingPost?.post_id ?? null}
        postAuthorName={reportingPost?.author?.nama}
        onClose={() => setReportingPost(null)}
        onSuccess={handleReportSuccess}
      />

      {/* Modal Daftar Penyukai */}
      <PostLikersModal
        visible={Boolean(likersPostId)}
        postId={likersPostId}
        onClose={() => setLikersPostId(null)}
        onSelectUser={onNavigateToUserProfile}
      />

      {/* Modal Ajak Kolaborasi DM dari Post */}
      <CollaborationDmModal
        visible={Boolean(dmTargetPost)}
        recipientId={dmTargetPost?.user_id ?? null}
        recipientName={dmTargetPost?.author?.nama || 'Mahasiswa Kampus'}
        recipientProdi={dmTargetPost?.author?.jurusan}
        recipientAngkatan={dmTargetPost?.author?.angkatan}
        defaultContext={
          dmTargetPost
            ? {
                context_type: 'post',
                context_ref_id: dmTargetPost.post_id,
                title: `Post: ${dmTargetPost.isi.slice(0, 60)}`,
              }
            : null
        }
        onClose={() => setDmTargetPost(null)}
        onSuccessConversation={(conversationId) => {
          setDmTargetPost(null);
          onNavigateToChatRoom(conversationId);
        }}
      />

      <SkpiTranscriptSheet
        visible={isSkpiSheetOpen}
        targetUserId={user?.user_id ?? null}
        onClose={() => setIsSkpiSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
  },
  greetingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  userInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  greetingSubtitle: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
  userName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
    maxWidth: 200,
  },
  staffBadgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  staffBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.recruitingCoralText,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  listContent: {
    paddingBottom: 80,
  },
  feedLoadingContainer: {
    padding: 40,
    alignItems: 'center',
  },
  loadingMore: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
});
