import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  ArrowLeft,
  Heart,
  MessageSquare,
  Send,
  Flag,
  X,
  Info,
  Users,
  Clock,
} from 'lucide-react-native';
import { Image } from 'expo-image';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import {
  CommentDetailResponse,
  CommentRepliesResponse,
  CommentThreadResponse,
  PostDetailResponse,
  PostLikeStatusResponse,
} from '../../api/types';
import { formatRelativeTime, getInitials, resolveMediaUrl } from '../../utils/formatting';
import { getCursorNextPageParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import {
  CommentSortOrder,
  FlatCommentRow,
  flattenCommentRows,
  hasFocusedCommentInRows,
  mergeUniqueComments,
  togglePostLikeOptimistic,
} from '../../utils/commentHelpers';
import { Badge } from '../../components/common/Badge';
import { SkillTagChip } from '../../components/feed/SkillTagChip';
import { CommentItemRow } from '../../components/feed/CommentItemRow';
import { PostLikersModal } from '../../components/features/PostLikersModal';
import { ReportPostModal } from '../../components/features/ReportPostModal';
import { StaffDecisionModal } from '../../components/features/StaffDecisionModal';
import { EmptyState } from '../../components/common/EmptyState';

export interface PostDetailScreenProps {
  postId: number;
  focusCommentId?: number;
  onBack: () => void;
  onNavigateToUserProfile: (userId: number) => void;
  onPressMessageAuthor?: (post: PostDetailResponse) => void;
}

export function PostDetailScreen({
  postId,
  focusCommentId,
  onBack,
  onNavigateToUserProfile,
  onPressMessageAuthor,
}: PostDetailScreenProps) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [sortOrder, setSortOrder] = useState<CommentSortOrder>('terbaru');
  const [composerText, setComposerText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentDetailResponse | null>(null);
  const [extraRepliesMap, setExtraRepliesMap] = useState<Record<number, CommentDetailResponse[]>>({});
  const [replyCursorMap, setReplyCursorMap] = useState<Record<number, string | null>>({});
  const [loadingRepliesParentId, setLoadingRepliesParentId] = useState<number | null>(null);

  const [isLikersOpen, setIsLikersOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: 'post' | 'comment';
    id: number;
    authorName?: string;
    snippet?: string;
  } | null>(null);
  const [editingComment, setEditingComment] = useState<CommentDetailResponse | null>(null);
  const [editText, setEditText] = useState('');
  const [takedownTarget, setTakedownTarget] = useState<CommentDetailResponse | null>(null);

  // 1. Post Detail Query
  const {
    data: post,
    isLoading: isLoadingPost,
    isError: isPostError,
    error: postError,
    refetch: refetchPost,
  } = useQuery<PostDetailResponse>({
    queryKey: SOCIAL_QUERY_KEYS.POST_DETAIL(postId),
    queryFn: async () => {
      const res = await apiClient.get<PostDetailResponse>(`/posts/${postId}`);
      return res.data;
    },
  });

  // 2. Comments Thread Query (separate queryKey per sort order)
  const {
    data: commentPages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading: isLoadingComments,
    refetch: refetchComments,
  } = useInfiniteQuery<CommentThreadResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.COMMENTS, postId, sortOrder],
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<CommentThreadResponse>(`/posts/${postId}/comments`, {
        params: {
          sort: sortOrder,
          cursor: typeof pageParam === 'string' ? pageParam : undefined,
          limit: 20,
        },
      });
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: getCursorNextPageParam,
    enabled: Boolean(post),
  });

  const parentComments = useMemo<CommentDetailResponse[]>(
    () => commentPages?.pages.flatMap((p) => p.items ?? []) ?? [],
    [commentPages]
  );

  const flatRows = useMemo(
    () => flattenCommentRows(parentComments, extraRepliesMap, focusCommentId),
    [parentComments, extraRepliesMap, focusCommentId]
  );

  const isFocusMissing =
    Boolean(focusCommentId) &&
    !isLoadingComments &&
    !hasNextPage &&
    !hasFocusedCommentInRows(flatRows, focusCommentId);

  // 3. Like Toggle Mutation with Optimistic Update
  const likeMutation = useMutation({
    mutationFn: async (currentlyLiked: boolean) => {
      if (currentlyLiked) {
        const res = await apiClient.delete<PostLikeStatusResponse>(`/posts/${postId}/like`);
        return res.data;
      }
      const res = await apiClient.put<PostLikeStatusResponse>(`/posts/${postId}/like`);
      return res.data;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: SOCIAL_QUERY_KEYS.POST_DETAIL(postId) });
      const prev = queryClient.getQueryData<PostDetailResponse>(
        SOCIAL_QUERY_KEYS.POST_DETAIL(postId)
      );
      if (prev) {
        queryClient.setQueryData(SOCIAL_QUERY_KEYS.POST_DETAIL(postId), togglePostLikeOptimistic(prev));
      }
      return { prev };
    },
    onSuccess: (statusData) => {
      queryClient.setQueryData<PostDetailResponse>(
        SOCIAL_QUERY_KEYS.POST_DETAIL(postId),
        (cur) =>
          cur
            ? {
                ...cur,
                likes_count: statusData.likes_count,
                is_liked: statusData.is_liked,
              }
            : cur
      );
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS });
    },
    onError: (err: any, _, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(SOCIAL_QUERY_KEYS.POST_DETAIL(postId), ctx.prev);
      }
      Alert.alert('Gagal', err?.message || 'Tidak dapat memperbarui apresiasi.');
    },
  });

  // 4. Create Comment Mutation
  const createCommentMutation = useMutation({
    mutationFn: async (payload: { isi: string; parent_comment_id?: number }) => {
      const res = await apiClient.post<CommentDetailResponse>(`/posts/${postId}/comments`, payload);
      return res.data;
    },
    onSuccess: (created) => {
      setComposerText('');
      setReplyTarget(null);
      refetchComments();
      refetchPost();
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS });
      if (created.status && created.status !== 'tayang') {
        Alert.alert(
          'Menunggu Tinjauan AI / Moderator',
          'Komentar Anda memerlukan verifikasi moderator sebelum tampil kepada publik.'
        );
      }
    },
    onError: (err: any) => {
      Alert.alert('Gagal Mengirim Komentar', err?.message || 'Terjadi kesalahan.');
    },
  });

  // 5. Edit Comment Mutation
  const editCommentMutation = useMutation({
    mutationFn: async ({ commentId, isi }: { commentId: number; isi: string }) => {
      const res = await apiClient.patch<CommentDetailResponse>(`/comments/${commentId}`, { isi });
      return res.data;
    },
    onSuccess: (updated) => {
      setEditingComment(null);
      setEditText('');
      refetchComments();
      if (updated.status && updated.status !== 'tayang') {
        Alert.alert(
          'Perubahan Ditinjau Ulang',
          'Komentar yang diperbarui masuk ke antrean tinjauan AI/Moderator.'
        );
      }
    },
    onError: (err: any) => {
      Alert.alert('Gagal Menyimpan', err?.message || 'Tidak dapat memperbarui komentar.');
    },
  });

  // 6. Delete Comment Mutation
  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: number) => {
      await apiClient.delete(`/comments/${commentId}`);
    },
    onSuccess: () => {
      refetchComments();
      refetchPost();
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS });
    },
    onError: (err: any) => {
      Alert.alert('Gagal Menghapus', err?.message || 'Tidak dapat menghapus komentar.');
    },
  });

  // 7. Staff Comment Takedown Mutation
  const takedownCommentMutation = useMutation({
    mutationFn: async ({ commentId, alasan }: { commentId: number; alasan: string }) => {
      await apiClient.post(`/comments/${commentId}/takedown`, { alasan_hapus: alasan });
    },
    onSuccess: () => {
      setTakedownTarget(null);
      refetchComments();
      refetchPost();
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.MODERATION });
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.DASHBOARD });
    },
    onError: (err: any) => {
      Alert.alert('Gagal Takedown', err?.message || 'Tidak dapat men-takedown komentar.');
    },
  });

  const handleLoadMoreReplies = useCallback(
    async (parentCommentId: number) => {
      try {
        setLoadingRepliesParentId(parentCommentId);
        const existingParent = parentComments.find((c) => c?.comment_id === parentCommentId);
        const alreadyLoaded = extraRepliesMap[parentCommentId] ?? existingParent?.replies ?? [];
        const res = await apiClient.get<CommentRepliesResponse>(
          `/comments/${parentCommentId}/replies`,
          {
            params: {
              cursor: replyCursorMap[parentCommentId] ?? undefined,
              limit: 20,
            },
          }
        );
        setExtraRepliesMap((prev) => ({
          ...prev,
          [parentCommentId]: mergeUniqueComments(alreadyLoaded, res.data.items ?? []),
        }));
        setReplyCursorMap((prev) => ({
          ...prev,
          [parentCommentId]: res.data.has_more ? res.data.next_cursor ?? null : null,
        }));
      } catch (err: any) {
        Alert.alert('Gagal', err?.message || 'Tidak dapat memuat balasan tambahan.');
      } finally {
        setLoadingRepliesParentId(null);
      }
    },
    [parentComments, extraRepliesMap, replyCursorMap]
  );

  const handleDeletePrompt = useCallback(
    (comment: CommentDetailResponse) => {
      Alert.alert('Hapus Komentar?', 'Komentar yang dihapus tidak dapat dipulihkan.', [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => deleteCommentMutation.mutate(comment.comment_id),
        },
      ]);
    },
    [deleteCommentMutation]
  );

  const handleSendComment = () => {
    const trimmed = composerText.trim();
    if (!trimmed || createCommentMutation.isPending) return;
    createCommentMutation.mutate({
      isi: trimmed,
      parent_comment_id: replyTarget?.comment_id,
    });
  };

  if (isLoadingPost) {
    return (
      <View style={[styles.centerState, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const statusCode = (postError as any)?.response?.status;
  if (isPostError || !post) {
    return (
      <View style={styles.container}>
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) }]}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}>
            <ArrowLeft size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Detail Postingan</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.centerState}>
          <EmptyState
            title={statusCode === 404 ? 'Postingan Tidak Tersedia' : 'Gagal Memuat Postingan'}
            description={
              statusCode === 404
                ? 'Konten ini tidak lagi tersedia atau tidak dapat diakses.'
                : 'Periksa koneksi internet Anda lalu coba lagi.'
            }
            actionTitle="Kembali"
            onAction={onBack}
          />
        </View>
      </View>
    );
  }

  const authorName = post.author?.nama || 'Mahasiswa Kampus';
  const resolvedImageUrl = resolveMediaUrl(post.gambar_url);
  const canLike = Boolean(post.can_like);
  const canComment = Boolean(post.can_comment);

  const renderHeader = () => (
    <View>
      <View style={styles.postCard}>
        <View style={styles.postHeader}>
          <TouchableOpacity
            onPress={() => onNavigateToUserProfile(post.user_id)}
            style={styles.authorRow}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInitials(authorName)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.authorName} numberOfLines={1}>
                {authorName}
              </Text>
              <View style={styles.metaRow}>
                <Text style={styles.metaText}>{post.author?.jurusan || 'Civitas Kampus'}</Text>
                <Text style={styles.metaDot}>•</Text>
                <Clock size={11} color={colors.onSurfaceVariant} />
                <Text style={styles.metaText}>{formatRelativeTime(post.created_at)}</Text>
              </View>
            </View>
          </TouchableOpacity>

          {post.tipe === 'cari_anggota' && (
            <Badge
              label="Rekrutmen Tim"
              variant="recruiting"
              icon={<Users size={12} color={colors.recruitingCoralText} />}
            />
          )}
        </View>

        <Text style={styles.postBody}>{post.isi}</Text>

        {Boolean(resolvedImageUrl) && (
          <View style={styles.imageWrapper}>
            <Image
              source={{ uri: resolvedImageUrl! }}
              style={styles.postImage}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          </View>
        )}

        {Boolean(post.skills && post.skills.length > 0) && (
          <View style={styles.skillsRow}>
            {post.skills!.map((s) => (
              <SkillTagChip key={s.skill_id} skill={s} />
            ))}
          </View>
        )}

        <View style={styles.postActionsRow}>
          <View style={styles.leftActions}>
            <TouchableOpacity
              onPress={() => canLike && likeMutation.mutate(Boolean(post.is_liked))}
              disabled={!canLike || likeMutation.isPending}
              style={styles.iconActionBtn}
              accessibilityRole="button"
              accessibilityState={{ selected: Boolean(post.is_liked) }}
              accessibilityLabel={`${post.likes_count ?? 0} suka`}
            >
              <Heart
                size={19}
                color={post.is_liked ? colors.recruitingCoralText : '#64748B'}
                fill={post.is_liked ? colors.recruitingCoralText : 'transparent'}
              />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setIsLikersOpen(true)}>
              <Text style={styles.countText}>{post.likes_count ?? 0} Suka</Text>
            </TouchableOpacity>

            <View style={styles.commentCountPill}>
              <MessageSquare size={17} color="#64748B" />
              <Text style={styles.countText}>{post.comments_count ?? 0} Komentar</Text>
            </View>
          </View>

          <View style={styles.rightActions}>
            {Boolean(post.can_message_author && onPressMessageAuthor) && (
              <TouchableOpacity
                onPress={() => onPressMessageAuthor?.(post)}
                style={styles.messageCtaBtn}
              >
                <Send size={13} color="#FFFFFF" />
                <Text style={styles.messageCtaText}>Pesan</Text>
              </TouchableOpacity>
            )}
            {Boolean(post.can_report && !post.reported_by_me) && (
              <TouchableOpacity
                onPress={() =>
                  setReportTarget({
                    type: 'post',
                    id: post.post_id,
                    authorName,
                    snippet: post.isi,
                  })
                }
                style={styles.reportPostBtn}
                accessibilityLabel="Laporkan postingan"
              >
                <Flag size={16} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* Comments Section Header + Sort Switch (Terbaru / Terlama only) */}
      <View style={styles.commentsHeaderBar}>
        <Text style={styles.commentsTitle}>
          Diskusi & Komentar ({post.comments_count ?? 0})
        </Text>
        <View style={styles.sortChips}>
          {(['terbaru', 'terlama'] as CommentSortOrder[]).map((opt) => (
            <TouchableOpacity
              key={opt}
              onPress={() => setSortOrder(opt)}
              style={[styles.sortChip, sortOrder === opt && styles.sortChipActive]}
            >
              <Text style={[styles.sortChipText, sortOrder === opt && styles.sortChipTextActive]}>
                {opt === 'terbaru' ? 'Terbaru' : 'Terlama'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {isFocusMissing && (
        <View style={styles.focusMissingBanner}>
          <Info size={15} color={colors.warningText} />
          <Text style={styles.focusMissingText}>
            Komentar yang ditautkan dari notifikasi sudah dihapus atau tidak lagi tersedia.
          </Text>
        </View>
      )}
    </View>
  );

  const renderFlatRow = ({ item }: { item: FlatCommentRow }) => {
    if (item.type === 'load_more_replies') {
      const isLoadingMore = loadingRepliesParentId === item.parentCommentId;
      return (
        <TouchableOpacity
          onPress={() => handleLoadMoreReplies(item.parentCommentId)}
          disabled={isLoadingMore}
          style={styles.loadMoreRepliesBtn}
        >
          {isLoadingMore ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={styles.loadMoreRepliesText}>
              Muat {item.remainingCount} balasan lainnya
            </Text>
          )}
        </TouchableOpacity>
      );
    }

    return (
      <CommentItemRow
        comment={item.comment}
        isReply={item.isReply}
        isFocused={item.isFocused}
        onPressAuthor={onNavigateToUserProfile}
        onReply={(c) => setReplyTarget(c)}
        onEdit={(c) => {
          setEditingComment(c);
          setEditText(c.isi);
        }}
        onDelete={handleDeletePrompt}
        onReport={(c) =>
          setReportTarget({
            type: 'comment',
            id: c.comment_id,
            authorName: c.author?.nama,
            snippet: c.isi,
          })
        }
        onTakedown={(c) => setTakedownTarget(c)}
      />
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) }]}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Kembali">
          <ArrowLeft size={22} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Detail Postingan</Text>
        <View style={{ width: 22 }} />
      </View>

      <FlatList
        data={flatRows}
        keyExtractor={(row) => row.key}
        renderItem={renderFlatRow}
        ListHeaderComponent={renderHeader}
        onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          isLoadingComments ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 24 }} />
          ) : (
            <View style={styles.emptyComments}>
              <Text style={styles.emptyCommentsText}>
                Belum ada komentar. Mulai diskusi kolaborasi yang konstruktif!
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 16 }} />
          ) : undefined
        }
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
      />

      {/* Sticky Bottom Composer */}
      {canComment && (
        <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {Boolean(replyTarget) && (
            <View style={styles.replyingBanner}>
              <Text style={styles.replyingText} numberOfLines={1}>
                Membalas {replyTarget?.author?.nama || 'Komentar'}
              </Text>
              <TouchableOpacity onPress={() => setReplyTarget(null)} accessibilityLabel="Batal balas">
                <X size={15} color={colors.primary} />
              </TouchableOpacity>
            </View>
          )}
          <Text style={styles.aiHintText}>
            Komentar dipindai otomatis AI Moderasi sebelum tayang ({composerText.length}/1000)
          </Text>
          <View style={styles.composerRow}>
            <TextInput
              value={composerText}
              onChangeText={setComposerText}
              placeholder={
                replyTarget ? 'Tulis balasan (maks. 1 tingkat)...' : 'Tulis komentar konstruktif...'
              }
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={1000}
              style={styles.composerInput}
            />
            <TouchableOpacity
              onPress={handleSendComment}
              disabled={!composerText.trim() || createCommentMutation.isPending}
              style={[
                styles.sendBtn,
                (!composerText.trim() || createCommentMutation.isPending) && styles.sendBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Kirim komentar"
            >
              {createCommentMutation.isPending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Send size={17} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Edit Comment Modal */}
      <Modal
        visible={Boolean(editingComment)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingComment(null)}
      >
        <View style={styles.editModalOverlay}>
          <View style={styles.editModalCard}>
            <Text style={styles.editModalTitle}>Edit Komentar</Text>
            <TextInput
              value={editText}
              onChangeText={setEditText}
              multiline
              maxLength={1000}
              style={styles.editInput}
            />
            <View style={styles.editActions}>
              <TouchableOpacity
                onPress={() => setEditingComment(null)}
                style={styles.editCancelBtn}
              >
                <Text style={styles.editCancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={!editText.trim() || editCommentMutation.isPending}
                onPress={() =>
                  editingComment &&
                  editCommentMutation.mutate({
                    commentId: editingComment.comment_id,
                    isi: editText.trim(),
                  })
                }
                style={styles.editSaveBtn}
              >
                <Text style={styles.editSaveText}>Simpan</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <PostLikersModal
        visible={isLikersOpen}
        postId={postId}
        onClose={() => setIsLikersOpen(false)}
        onSelectUser={onNavigateToUserProfile}
      />

      <ReportPostModal
        visible={Boolean(reportTarget)}
        targetType={reportTarget?.type ?? 'post'}
        targetId={reportTarget?.id ?? null}
        postId={reportTarget?.type === 'post' ? reportTarget.id : null}
        postAuthorName={reportTarget?.authorName}
        targetSnippet={reportTarget?.snippet}
        onClose={() => setReportTarget(null)}
        onSuccess={() => {
          refetchComments();
          refetchPost();
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS });
        }}
      />

      <StaffDecisionModal
        visible={Boolean(takedownTarget)}
        title="Takedown Komentar"
        subtitle="Komentar yang di-takedown akan diganti label netral dan dicatat di log audit moderasi."
        confirmLabel="Takedown Komentar"
        requireReason
        minLength={5}
        variant="danger"
        isSubmitting={takedownCommentMutation.isPending}
        onClose={() => setTakedownTarget(null)}
        onConfirm={(alasan) =>
          takedownTarget &&
          takedownCommentMutation.mutate({ commentId: takedownTarget.comment_id, alasan })
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceCanvas,
  },
  topBar: {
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
  topBarTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  listContent: {
    paddingBottom: 24,
  },
  postCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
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
  authorName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  metaDot: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  postBody: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.onSurface,
    marginBottom: 12,
  },
  imageWrapper: {
    width: '100%',
    height: 220,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surfaceContainerLow,
    marginBottom: 12,
  },
  postImage: {
    width: '100%',
    height: '100%',
  },
  skillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  postActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconActionBtn: {
    padding: 4,
  },
  countText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  commentCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginLeft: 10,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  messageCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  messageCtaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  reportPostBtn: {
    padding: 4,
  },
  commentsHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  commentsTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.onSurface,
  },
  sortChips: {
    flexDirection: 'row',
    gap: 6,
  },
  sortChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  sortChipActive: {
    backgroundColor: colors.primary,
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  sortChipTextActive: {
    color: '#FFFFFF',
  },
  focusMissingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginHorizontal: 14,
    marginBottom: 10,
    padding: 10,
    borderRadius: 10,
  },
  focusMissingText: {
    fontSize: 12,
    color: colors.warningText,
    flex: 1,
  },
  loadMoreRepliesBtn: {
    marginLeft: 32,
    marginRight: 14,
    marginBottom: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.brand[50],
    borderRadius: 8,
    alignItems: 'center',
  },
  loadMoreRepliesText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  emptyComments: {
    padding: 24,
    alignItems: 'center',
  },
  emptyCommentsText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  composerWrap: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  replyingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.brand[50],
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 6,
  },
  replyingText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    flex: 1,
  },
  aiHintText: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 6,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 13.5,
    color: colors.onSurface,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  editModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  editModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
  },
  editModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 10,
  },
  editInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    padding: 10,
    minHeight: 90,
    textAlignVertical: 'top',
    fontSize: 13.5,
    color: colors.onSurface,
  },
  editActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  editCancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
  },
  editCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  editSaveBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  editSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
