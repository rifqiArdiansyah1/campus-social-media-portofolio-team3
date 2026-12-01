import React, { useState, useMemo, useCallback, useEffect } from 'react';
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
  Modal,
  StyleSheet,
  AccessibilityActionEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  ArrowLeft,
  MoreVertical,
  Send,
  Paperclip,
  X,
  Link2,
  Shield,
  Flag,
  Lock,
  Check,
  CheckCheck,
  RotateCw,
  User as UserIcon,
  ShieldAlert,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import {
  ConversationMessagesResponse,
  MessageAttachmentBrief,
  MessageDetailResponse,
  PortfolioDetailResponse,
  PostFeedResponse,
} from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import { formatRelativeTime, getInitials } from '../../utils/formatting';
import { getCursorNextPageParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS, invalidateSocialGraph } from '../../utils/socialSync';
import {
  createPendingOutboxMessage,
  DisplayChatMessage,
  generateClientMessageId,
  getConversationActionSheetOptions,
  isMessageReadByPartner,
  mergeServerMessagesAndOutbox,
} from '../../utils/dmHelpers';
import { ReportPostModal } from '../../components/features/ReportPostModal';
import { EmptyState } from '../../components/common/EmptyState';

export interface ChatRoomScreenProps {
  conversationId: number;
  onBack: () => void;
  onNavigateToUserProfile: (userId: number) => void;
  onNavigateToPostDetail: (postId: number) => void;
}

export function ChatRoomScreen({
  conversationId,
  onBack,
  onNavigateToUserProfile,
  onNavigateToPostDetail,
}: ChatRoomScreenProps) {
  const insets = useSafeAreaInsets();
  const { user: currentUser } = useAuth();
  const { isPollingFallback, setActiveConversationId, sendReadFrame } = useChat();
  const queryClient = useQueryClient();

  const [composerText, setComposerText] = useState('');
  const [outboxItems, setOutboxItems] = useState<DisplayChatMessage[]>([]);
  const [selectedAttachment, setSelectedAttachment] = useState<MessageAttachmentBrief | null>(null);
  const [isAttachmentPickerOpen, setIsAttachmentPickerOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [reportingMessage, setReportingMessage] = useState<MessageDetailResponse | null>(null);

  // Register active conversation ONLY while screen has focus
  useFocusEffect(
    useCallback(() => {
      setActiveConversationId(conversationId);
      return () => {
        setActiveConversationId(null);
      };
    }, [conversationId, setActiveConversationId])
  );

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
  } = useInfiniteQuery<ConversationMessagesResponse>({
    queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(conversationId),
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<ConversationMessagesResponse>(
        `/conversations/${conversationId}/messages`,
        {
          params: {
            cursor: typeof pageParam === 'string' ? pageParam : undefined,
            limit: 30,
          },
        }
      );
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: getCursorNextPageParam,
    refetchInterval: isPollingFallback ? 30_000 : false,
  });

  const conversation = data?.pages[0]?.conversation;

  const displayMessages = useMemo(
    () =>
      mergeServerMessagesAndOutbox(
        data?.pages.map((p) => p.items ?? []) ?? [],
        outboxItems
      ),
    [data, outboxItems]
  );

  // Sync read pointer cleanly when newest message from partner arrives while focused
  const newestMessageId = useMemo(() => {
    const firstServer = data?.pages[0]?.items?.[0];
    return firstServer?.message_id && firstServer.message_id > 0 ? firstServer.message_id : null;
  }, [data]);

  useEffect(() => {
    if (!newestMessageId || !conversation) return;
    if ((conversation.unread_count ?? 0) > 0) {
      void apiClient
        .post(`/conversations/${conversationId}/read`, {
          last_read_message_id: newestMessageId,
        })
        .then(() => {
          sendReadFrame(conversationId, newestMessageId);
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
        })
        .catch(() => {});
    }
  }, [newestMessageId, conversation, conversationId, sendReadFrame, queryClient]);

  // Own content options for Attachment Picker
  const { data: myPosts } = useQuery<PostFeedResponse>({
    queryKey: ['posts', 'me', 'dm-attach'],
    queryFn: async () => {
      const res = await apiClient.get<PostFeedResponse>('/posts/me', { params: { limit: 10 } });
      return res.data;
    },
    enabled: isAttachmentPickerOpen,
  });

  const { data: myPortfolios } = useQuery<PortfolioDetailResponse[]>({
    queryKey: ['portfolio', 'me', 'dm-attach'],
    queryFn: async () => {
      const res = await apiClient.get<PortfolioDetailResponse[]>('/portfolio/me', {
        params: { limit: 10 },
      });
      return res.data;
    },
    enabled: isAttachmentPickerOpen,
  });

  const transmitMessage = useCallback(
    async (pending: DisplayChatMessage) => {
      setOutboxItems((prev) => {
        const idx = prev.findIndex((x) => x.client_message_id === pending.client_message_id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...pending, deliveryStatus: 'sending', errorText: undefined };
          return copy;
        }
        return [...prev, { ...pending, deliveryStatus: 'sending' }];
      });

      try {
        const res = await apiClient.post<MessageDetailResponse>(
          `/conversations/${conversationId}/messages`,
          {
            isi: pending.isi,
            client_message_id: pending.client_message_id,
            attachment_type: pending.attachment?.attachment_type ?? null,
            attachment_id: pending.attachment?.attachment_id ?? null,
          }
        );

        // Replace outbox entry cleanly via query cache + refetch
        setOutboxItems((prev) =>
          prev.filter((x) => x.client_message_id !== pending.client_message_id)
        );
        queryClient.setQueryData(
          SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(conversationId),
          (old: any) => {
            if (!old?.pages?.length) return old;
            const first = old.pages[0];
            return {
              ...old,
              pages: [
                {
                  ...first,
                  items: [
                    res.data,
                    ...(first.items ?? []).filter(
                      (m: MessageDetailResponse) =>
                        m.client_message_id !== res.data.client_message_id &&
                        m.message_id !== res.data.message_id
                    ),
                  ],
                },
                ...old.pages.slice(1),
              ],
            };
          }
        );
        queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      } catch (err: any) {
        setOutboxItems((prev) =>
          prev.map((x) =>
            x.client_message_id === pending.client_message_id
              ? {
                  ...x,
                  deliveryStatus: 'failed',
                  errorText: err?.message || 'Gagal terkirim',
                }
              : x
          )
        );
      }
    },
    [conversationId, queryClient]
  );

  const handleSend = () => {
    const trimmed = composerText.trim();
    if (!trimmed || !conversation?.can_send) return;
    const pending = createPendingOutboxMessage({
      conversationId,
      senderId: currentUser?.user_id ?? 0,
      clientMessageId: generateClientMessageId(),
      isi: trimmed,
      attachment: selectedAttachment,
    });
    setComposerText('');
    setSelectedAttachment(null);
    void transmitMessage(pending);
  };

  const acceptMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/conversations/${conversationId}/accept`);
    },
    onSuccess: () => {
      refetch();
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
    },
    onError: (err: any) => Alert.alert('Gagal', err?.message || 'Tidak dapat menerima.'),
  });

  const declineMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/conversations/${conversationId}/decline`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      onBack();
    },
    onError: (err: any) => Alert.alert('Gagal', err?.message || 'Tidak dapat menolak.'),
  });

  const blockMutation = useMutation({
    mutationFn: async (targetUserId: number) => {
      await apiClient.post('/blocks', {
        blocked_id: targetUserId,
        alasan: 'Diblokir dari ruang obrolan DM',
      });
      return targetUserId;
    },
    onSuccess: async (targetUserId) => {
      await invalidateSocialGraph(queryClient, { targetUserId });
      onBack();
    },
    onError: (err: any) => Alert.alert('Gagal Memblokir', err?.message || 'Terjadi kesalahan.'),
  });

  const handleOpenAttachmentOrContext = (type: 'post' | 'portfolio', refId: number, unavailable: boolean) => {
    if (unavailable) {
      Alert.alert('Konten Tidak Tersedia', 'Tautan ini telah dihapus atau dibatasi.');
      return;
    }
    if (type === 'post') {
      onNavigateToPostDetail(refId);
    } else if (conversation?.participant?.user_id) {
      onNavigateToUserProfile(conversation.participant.user_id);
    }
  };

  const handleActionSheetReportConversation = () => {
    setIsMenuOpen(false);
    const partnerMsg = displayMessages.find(
      (m) => !m.is_mine && !m.is_deleted && m.can_report && m.message_id > 0
    );
    if (!partnerMsg) {
      Alert.alert(
        'Belum Ada Pesan untuk Dilaporkan',
        'Lawan bicara belum mengirim pesan yang dapat diaudit. Anda tetap dapat menggunakan Blokir Pengguna bila perlu.'
      );
      return;
    }
    setReportingMessage(partnerMsg);
  };

  const handleActionSheetBlock = () => {
    setIsMenuOpen(false);
    if (!conversation?.participant) return;
    Alert.alert(
      `Blokir ${conversation.participant.nama}?`,
      'Percakapan ini akan menjadi tidak aktif bagi kedua pihak dan akun tersebut tidak lagi dapat menghubungi Anda.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Blokir',
          style: 'destructive',
          onPress: () => blockMutation.mutate(conversation.participant.user_id),
        },
      ]
    );
  };

  if (isLoading && !conversation) {
    return (
      <View style={[styles.centerState, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!conversation) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
          <TouchableOpacity onPress={onBack} style={styles.iconBtn}>
            <ArrowLeft size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.headerName}>Percakapan</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.centerState}>
          <EmptyState
            title="Percakapan Tidak Tersedia"
            description="Ruang percakapan tidak ditemukan atau tidak dapat diakses."
            actionTitle="Kembali"
            onAction={onBack}
          />
        </View>
      </View>
    );
  }

  const sheetOpts = getConversationActionSheetOptions(conversation);

  const renderMessageItem = ({ item }: { item: DisplayChatMessage }) => {
    const isMine = Boolean(item.is_mine);
    const isFailed = item.deliveryStatus === 'failed';
    const isSending = item.deliveryStatus === 'sending';
    const canReportBubble = !isMine && !item.is_deleted && Boolean(item.can_report) && item.message_id > 0;
    const isRead = isMessageReadByPartner(item, conversation.partner_last_read_message_id);

    const a11yActions = canReportBubble
      ? [{ name: 'report', label: 'Laporkan pesan' }]
      : undefined;

    return (
      <View
        style={[styles.msgRow, isMine ? styles.msgRowMine : styles.msgRowTheirs]}
        accessible={Boolean(a11yActions)}
        accessibilityActions={a11yActions}
        onAccessibilityAction={(e: AccessibilityActionEvent) => {
          if (e.nativeEvent.actionName === 'report' && canReportBubble) {
            setReportingMessage(item);
          }
        }}
      >
        <TouchableOpacity
          activeOpacity={isFailed || canReportBubble ? 0.8 : 1}
          onPress={() => {
            if (isFailed) {
              void transmitMessage(item);
            }
          }}
          onLongPress={() => {
            if (canReportBubble) {
              setReportingMessage(item);
            }
          }}
          style={[
            styles.bubble,
            isMine ? styles.bubbleMine : styles.bubbleTheirs,
            item.is_deleted && styles.bubbleDeleted,
            isFailed && styles.bubbleFailed,
          ]}
        >
          {item.is_deleted ? (
            <Text style={styles.deletedMsgText}>
              {item.deleted_reason_label || 'Pesan telah dihapus.'}
            </Text>
          ) : (
            <Text style={[styles.msgText, isMine && styles.msgTextMine]}>{item.isi}</Text>
          )}

          {Boolean(item.attachment) && !item.is_deleted && (
            <TouchableOpacity
              onPress={() =>
                handleOpenAttachmentOrContext(
                  item.attachment!.attachment_type,
                  item.attachment!.attachment_id,
                  Boolean(item.attachment!.is_unavailable)
                )
              }
              style={[styles.attachCard, isMine && styles.attachCardMine]}
            >
              <Link2 size={13} color={isMine ? '#E0E7FF' : colors.primary} />
              <Text
                style={[styles.attachTitle, isMine && { color: '#FFFFFF' }]}
                numberOfLines={2}
              >
                {item.attachment!.is_unavailable
                  ? 'Lampiran tidak lagi tersedia'
                  : item.attachment!.title}
              </Text>
            </TouchableOpacity>
          )}

          <View style={styles.msgMeta}>
            <Text style={[styles.msgTime, isMine && styles.msgTimeMine]}>
              {isSending
                ? 'Mengirim...'
                : isFailed
                  ? 'Gagal — Ketuk ulangi'
                  : formatRelativeTime(item.created_at)}
            </Text>
            {isMine && !isSending && !isFailed && (
              isRead ? (
                <CheckCheck size={13} color="#C7D2FE" />
              ) : (
                <Check size={13} color="#C7D2FE" />
              )
            )}
            {isFailed && <RotateCw size={12} color="#FECACA" />}
          </View>
        </TouchableOpacity>

        {canReportBubble && (
          <TouchableOpacity
            onPress={() => setReportingMessage(item)}
            style={styles.bubbleReportBtn}
            accessibilityLabel="Laporkan pesan ini"
          >
            <Flag size={13} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* Room Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <TouchableOpacity onPress={onBack} style={styles.iconBtn} accessibilityLabel="Kembali">
          <ArrowLeft size={22} color={colors.onSurface} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.headerCenter}
          onPress={() => onNavigateToUserProfile(conversation.participant.user_id)}
        >
          <View style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>
              {getInitials(conversation.participant.nama)}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerName} numberOfLines={1}>
              {conversation.participant.nama}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {conversation.participant.friendship_status === 'unavailable'
                ? 'Status percakapan terbatas'
                : `${conversation.participant.jurusan || 'Mahasiswa'}${
                    conversation.participant.angkatan ? ` • ${conversation.participant.angkatan}` : ''
                  }`}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setIsMenuOpen(true)}
          style={styles.iconBtn}
          accessibilityLabel="Menu tindakan percakapan"
        >
          <MoreVertical size={20} color={colors.onSurface} />
        </TouchableOpacity>
      </View>

      {/* Context Reference Banner (Never renders ai_match_percent) */}
      {Boolean(conversation.context) && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() =>
            handleOpenAttachmentOrContext(
              conversation.context!.context_type,
              conversation.context!.context_ref_id,
              Boolean(conversation.context!.is_unavailable)
            )
          }
          style={styles.contextBanner}
        >
          <Link2 size={14} color={colors.primary} />
          <Text style={styles.contextBannerText} numberOfLines={1}>
            Konteks:{' '}
            {conversation.context!.is_unavailable
              ? 'Konten tidak lagi tersedia'
              : conversation.context!.title}
          </Text>
        </TouchableOpacity>
      )}

      {/* Hybrid Incoming Request Decision Banner */}
      {(conversation.can_accept_request || conversation.can_decline_request) && (
        <View style={styles.requestBanner}>
          <Text style={styles.requestBannerText}>
            {conversation.participant.nama} mengirim pesan pembuka kolaborasi. Terima untuk membalas bebas.
          </Text>
          <View style={styles.requestBtns}>
            <TouchableOpacity
              onPress={() => declineMutation.mutate()}
              disabled={declineMutation.isPending}
              style={styles.declineBtn}
            >
              <Text style={styles.declineText}>Tolak</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => acceptMutation.mutate()}
              disabled={acceptMutation.isPending}
              style={styles.acceptBtn}
            >
              <Text style={styles.acceptText}>Terima & Balas</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Messages List (Inverted FlatList: index 0 at bottom, load older at top via onEndReached) */}
      <FlatList
        inverted
        data={displayMessages}
        keyExtractor={(m) => (m.message_id > 0 ? `m-${m.message_id}` : `cli-${m.client_message_id}`)}
        renderItem={renderMessageItem}
        onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
          ) : undefined
        }
        contentContainerStyle={styles.messagesList}
        keyboardShouldPersistTaps="handled"
      />

      {/* Read-Only Banner shown ONLY when is_read_only == true (never permanent block warning) */}
      {conversation.is_read_only && (
        <View style={[styles.readOnlyBanner, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Lock size={15} color="#475569" />
          <Text style={styles.readOnlyText}>
            {conversation.read_only_message || 'Percakapan ini tidak dapat dilanjutkan saat ini.'}
          </Text>
        </View>
      )}

      {/* Active Composer */}
      {conversation.can_send && (
        <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {Boolean(selectedAttachment) && (
            <View style={styles.selectedAttachChip}>
              <Link2 size={13} color={colors.primary} />
              <Text style={styles.selectedAttachText} numberOfLines={1}>
                {selectedAttachment!.title}
              </Text>
              <TouchableOpacity onPress={() => setSelectedAttachment(null)}>
                <X size={14} color={colors.primary} />
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.composerRow}>
            <TouchableOpacity
              onPress={() => setIsAttachmentPickerOpen(true)}
              style={styles.attachBtn}
              accessibilityLabel="Lampirkan postingan atau portofolio"
            >
              <Paperclip size={19} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
            <TextInput
              value={composerText}
              onChangeText={setComposerText}
              placeholder="Tulis pesan kolaborasi..."
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={2000}
              style={styles.composerInput}
            />
            <TouchableOpacity
              onPress={handleSend}
              disabled={!composerText.trim()}
              style={[styles.sendBtn, !composerText.trim() && styles.sendBtnDisabled]}
              accessibilityLabel="Kirim pesan"
            >
              <Send size={17} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Overflow ActionSheet Modal */}
      <Modal
        visible={isMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsMenuOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setIsMenuOpen(false)}
          style={styles.menuOverlay}
        >
          <View style={[styles.menuSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            {sheetOpts.showViewProfile && (
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  onNavigateToUserProfile(conversation.participant.user_id);
                }}
              >
                <UserIcon size={18} color={colors.onSurface} />
                <Text style={styles.menuItemText}>Lihat Profil</Text>
              </TouchableOpacity>
            )}
            {sheetOpts.showReportConversation && (
              <TouchableOpacity
                style={styles.menuItem}
                onPress={handleActionSheetReportConversation}
              >
                <Flag size={18} color={colors.warningText} />
                <Text style={styles.menuItemText}>Laporkan Percakapan</Text>
              </TouchableOpacity>
            )}
            {sheetOpts.showBlockUser && (
              <TouchableOpacity style={styles.menuItem} onPress={handleActionSheetBlock}>
                <ShieldAlert size={18} color={colors.dangerText} />
                <Text style={[styles.menuItemText, { color: colors.dangerText }]}>
                  Blokir Pengguna
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Attachment Picker Modal */}
      <Modal
        visible={isAttachmentPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsAttachmentPickerOpen(false)}
      >
        <View style={styles.menuOverlay}>
          <View style={[styles.menuSheet, { maxHeight: '65%', paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.attachPickerHeader}>
              <Text style={styles.attachPickerTitle}>Lampirkan Karya atau Postingan</Text>
              <TouchableOpacity onPress={() => setIsAttachmentPickerOpen(false)}>
                <X size={20} color={colors.onSurfaceVariant} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={[
                ...(myPosts?.items ?? [])
                  .filter((p) => !p.is_deleted && p.status === 'tayang')
                  .map((p) => ({
                    attachment_type: 'post' as const,
                    attachment_id: p.post_id,
                    title: `Post: ${p.isi.slice(0, 60)}`,
                    is_unavailable: false,
                  })),
                ...(myPortfolios ?? [])
                  .filter((it) => it.status_verifikasi !== 'draft')
                  .map((it) => ({
                    attachment_type: 'portfolio' as const,
                    attachment_id: it.portfolio_id,
                    title: `Karya: ${it.judul}`,
                    is_unavailable: false,
                  })),
              ]}
              keyExtractor={(it) => `${it.attachment_type}-${it.attachment_id}`}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => {
                    setSelectedAttachment(item);
                    setIsAttachmentPickerOpen(false);
                  }}
                >
                  <Shield size={16} color={colors.primary} />
                  <Text style={styles.menuItemText} numberOfLines={2}>
                    {item.title}
                  </Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text style={{ padding: 16, fontSize: 13, color: colors.onSurfaceVariant }}>
                  Belum ada postingan tayang atau portofolio terpublikasi untuk dilampirkan.
                </Text>
              }
            />
          </View>
        </View>
      </Modal>

      {/* Report Specific DM Message Modal */}
      <ReportPostModal
        visible={Boolean(reportingMessage)}
        targetType="message"
        targetId={reportingMessage?.message_id ?? null}
        postAuthorName={conversation.participant.nama}
        targetSnippet={reportingMessage?.isi}
        onClose={() => setReportingMessage(null)}
        onSuccess={() => {
          setReportingMessage(null);
          refetch();
        }}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    gap: 8,
  },
  iconBtn: {
    padding: 6,
  },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  headerName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.onSurface,
  },
  headerSub: {
    fontSize: 11.5,
    color: colors.onSurfaceVariant,
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.brand[50],
    borderBottomWidth: 1,
    borderBottomColor: colors.brand[200],
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  contextBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    flex: 1,
  },
  requestBanner: {
    backgroundColor: '#EEF2FF',
    borderBottomWidth: 1,
    borderBottomColor: colors.brand[200],
    padding: 12,
    gap: 10,
  },
  requestBannerText: {
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.onSurface,
  },
  requestBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  declineBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  declineText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  acceptBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  acceptText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  messagesList: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 8,
    gap: 6,
  },
  msgRowMine: {
    justifyContent: 'flex-end',
  },
  msgRowTheirs: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bubbleMine: {
    backgroundColor: colors.primaryContainer,
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderBottomLeftRadius: 4,
  },
  bubbleDeleted: {
    backgroundColor: '#F1F5F9',
    borderStyle: 'dashed',
  },
  bubbleFailed: {
    backgroundColor: colors.dangerText,
  },
  msgText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSurface,
  },
  msgTextMine: {
    color: '#FFFFFF',
  },
  deletedMsgText: {
    fontSize: 12.5,
    fontStyle: 'italic',
    color: '#64748B',
  },
  attachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 8,
    padding: 8,
    marginTop: 6,
  },
  attachCardMine: {
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  attachTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    flex: 1,
  },
  msgMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  msgTime: {
    fontSize: 10.5,
    color: '#64748B',
  },
  msgTimeMine: {
    color: '#E0E7FF',
  },
  bubbleReportBtn: {
    padding: 4,
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  readOnlyText: {
    fontSize: 12.5,
    color: '#475569',
    textAlign: 'center',
  },
  composerWrap: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  selectedAttachChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brand[50],
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 6,
  },
  selectedAttachText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
    flex: 1,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  attachBtn: {
    padding: 9,
  },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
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
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  menuSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  menuItemText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.onSurface,
    flex: 1,
  },
  attachPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  attachPickerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
});
