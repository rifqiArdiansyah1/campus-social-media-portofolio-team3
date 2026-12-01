import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X, MessageSquare, Shield, Link2, Send } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import {
  CollaborationMessageMode,
  PortfolioDetailResponse,
  PostDetailResponse,
  PostFeedResponse,
  PublicProfileResponse,
} from '../../api/types';
import { getInitials } from '../../utils/formatting';
import { generateClientMessageId, getMessageModeInfo } from '../../utils/dmHelpers';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';

export interface DmContextSelection {
  context_type: 'post' | 'portfolio';
  context_ref_id: number;
  title: string;
}

export interface CollaborationDmModalProps {
  visible: boolean;
  recipientId: number | null;
  recipientName: string;
  recipientProdi?: string | null;
  recipientAngkatan?: number | null;
  messageMode?: CollaborationMessageMode;
  defaultContext?: DmContextSelection | null;
  onClose: () => void;
  onSuccessConversation: (conversationId: number) => void;
}

const QUICK_TEMPLATES = [
  'Halo, tertarik berkolaborasi di tim proyek?',
  'Halo, saya ingin berdiskusi tentang karya portofolio Anda.',
];

export function CollaborationDmModal({
  visible,
  recipientId,
  recipientName,
  recipientProdi,
  recipientAngkatan,
  messageMode: messageModeProp,
  defaultContext = null,
  onClose,
  onSuccessConversation,
}: CollaborationDmModalProps) {
  const queryClient = useQueryClient();
  const [messageText, setMessageText] = useState('');
  const [selectedContext, setSelectedContext] = useState<DmContextSelection | null>(defaultContext);
  const [isSending, setIsSending] = useState(false);

  const { data: targetProfile } = useQuery<PublicProfileResponse>({
    queryKey: SOCIAL_QUERY_KEYS.USER_PROFILE(recipientId ?? undefined),
    queryFn: async () => {
      const res = await apiClient.get<PublicProfileResponse>(`/users/${recipientId}`);
      return res.data;
    },
    enabled: visible && Boolean(recipientId) && !messageModeProp,
    staleTime: 30 * 1000,
  });

  const effectiveMessageMode: CollaborationMessageMode =
    messageModeProp ?? targetProfile?.message_mode ?? 'request';
  const modeInfo = getMessageModeInfo(effectiveMessageMode);

  useEffect(() => {
    if (visible) {
      setSelectedContext(defaultContext ?? null);
      setMessageText('');
      setIsSending(false);
    }
  }, [visible, defaultContext]);

  const { data: myPosts } = useQuery<PostFeedResponse>({
    queryKey: ['posts', 'me', 'dm-picker'],
    queryFn: async () => {
      const res = await apiClient.get<PostFeedResponse>('/posts/me', { params: { limit: 10 } });
      return res.data;
    },
    enabled: visible && modeInfo.canOpenModal && !defaultContext,
    staleTime: 60 * 1000,
  });

  const { data: myPortfolios } = useQuery<PortfolioDetailResponse[]>({
    queryKey: ['portfolio', 'me', 'dm-picker'],
    queryFn: async () => {
      const res = await apiClient.get<PortfolioDetailResponse[]>('/portfolio/me', {
        params: { limit: 10 },
      });
      return res.data;
    },
    enabled: visible && modeInfo.canOpenModal && !defaultContext,
    staleTime: 60 * 1000,
  });

  const contextOptions: DmContextSelection[] = [
    ...(myPosts?.items ?? [])
      .filter((p: PostDetailResponse) => !p.is_deleted && p.status === 'tayang')
      .slice(0, 4)
      .map((p) => ({
        context_type: 'post' as const,
        context_ref_id: p.post_id,
        title: `Post: ${p.isi.slice(0, 48)}${p.isi.length > 48 ? '...' : ''}`,
      })),
    ...(myPortfolios ?? [])
      .filter((it) => it.status_verifikasi !== 'draft')
      .slice(0, 4)
      .map((it) => ({
        context_type: 'portfolio' as const,
        context_ref_id: it.portfolio_id,
        title: `Karya: ${it.judul}`,
      })),
  ];

  const handleSend = async () => {
    const trimmed = messageText.trim();
    if (!recipientId || !trimmed || !modeInfo.canOpenModal || isSending) return;

    try {
      setIsSending(true);
      const clientMsgId = generateClientMessageId();
      const res = await apiClient.post('/conversations/direct', {
        recipient_id: recipientId,
        isi: trimmed,
        client_message_id: clientMsgId,
        context_type: selectedContext?.context_type ?? null,
        context_ref_id: selectedContext?.context_ref_id ?? null,
      });

      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      const convId = res.data?.conversation?.conversation_id;
      onClose();
      if (typeof convId === 'number') {
        onSuccessConversation(convId);
      }
    } catch (err: any) {
      Alert.alert(
        'Tidak Dapat Mengirim Pesan',
        err?.message || 'Silakan coba lagi beberapa saat nanti.'
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <MessageSquare size={19} color={colors.primary} />
              <Text style={styles.headerTitle}>Ajak Kolaborasi via Pesan</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Tutup">
              <X size={20} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {/* Recipient Card (NIM strictly omitted for privacy) */}
            <View style={styles.recipientCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(recipientName)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recipientName} numberOfLines={1}>
                  {recipientName}
                </Text>
                <Text style={styles.recipientSub} numberOfLines={1}>
                  {recipientProdi || 'Mahasiswa CampusFolio'}
                  {recipientAngkatan ? ` • Angkatan ${recipientAngkatan}` : ''}
                </Text>
              </View>
            </View>

            {/* Hybrid Anti-Spam Banner */}
            <View style={styles.infoBanner}>
              <Shield size={15} color={colors.primary} />
              <Text style={styles.infoBannerText}>{modeInfo.bannerText}</Text>
            </View>

            {modeInfo.canOpenModal && (
              <>
                {/* Optional Context Selector */}
                <Text style={styles.sectionLabel}>Tautkan Konteks Proyek/Postingan (Opsional)</Text>
                {defaultContext ? (
                  <View style={styles.lockedContextChip}>
                    <Link2 size={14} color={colors.primary} />
                    <Text style={styles.lockedContextText} numberOfLines={2}>
                      {defaultContext.title}
                    </Text>
                  </View>
                ) : contextOptions.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.contextScroll}
                  >
                    <TouchableOpacity
                      onPress={() => setSelectedContext(null)}
                      style={[
                        styles.contextChip,
                        !selectedContext && styles.contextChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.contextChipText,
                          !selectedContext && styles.contextChipTextActive,
                        ]}
                      >
                        Tanpa Konteks
                      </Text>
                    </TouchableOpacity>
                    {contextOptions.map((opt) => {
                      const active =
                        selectedContext?.context_type === opt.context_type &&
                        selectedContext?.context_ref_id === opt.context_ref_id;
                      return (
                        <TouchableOpacity
                          key={`${opt.context_type}-${opt.context_ref_id}`}
                          onPress={() => setSelectedContext(opt)}
                          style={[styles.contextChip, active && styles.contextChipActive]}
                        >
                          <Text
                            style={[styles.contextChipText, active && styles.contextChipTextActive]}
                            numberOfLines={1}
                          >
                            {opt.title}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : null}

                {/* Quick Templates */}
                <View style={styles.templatesRow}>
                  {QUICK_TEMPLATES.map((tpl) => (
                    <TouchableOpacity
                      key={tpl}
                      onPress={() => setMessageText(tpl)}
                      style={styles.templateChip}
                    >
                      <Text style={styles.templateChipText} numberOfLines={1}>
                        + {tpl}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.sectionLabel}>
                  Pesan Pembuka ({messageText.length}/2000)
                </Text>
                <TextInput
                  value={messageText}
                  onChangeText={setMessageText}
                  placeholder="Tulis ajakan kolaborasi yang jelas dan sopan..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  numberOfLines={4}
                  maxLength={2000}
                  style={styles.input}
                />
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Tutup</Text>
            </TouchableOpacity>
            {modeInfo.canOpenModal && (
              <TouchableOpacity
                onPress={handleSend}
                disabled={!messageText.trim() || isSending}
                style={[
                  styles.sendBtn,
                  (!messageText.trim() || isSending) && styles.sendBtnDisabled,
                ]}
              >
                {isSending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Send size={15} color="#FFFFFF" />
                    <Text style={styles.sendText}>{modeInfo.ctaLabel}</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: colors.onSurface,
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  recipientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surfaceCanvas,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 12,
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
  recipientName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.onSurface,
  },
  recipientSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.brand[50],
    borderWidth: 1,
    borderColor: colors.brand[200],
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
  },
  infoBannerText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.primary,
    flex: 1,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 6,
  },
  lockedContextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  lockedContextText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.primary,
    flex: 1,
  },
  contextScroll: {
    gap: 8,
    paddingBottom: 12,
  },
  contextChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    maxWidth: 210,
  },
  contextChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  contextChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  contextChipTextActive: {
    color: '#FFFFFF',
  },
  templatesRow: {
    gap: 6,
    marginBottom: 12,
  },
  templateChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  templateChipText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '500',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    padding: 12,
    minHeight: 96,
    textAlignVertical: 'top',
    fontSize: 13.5,
    color: colors.onSurface,
    backgroundColor: colors.surfaceCanvas,
    marginBottom: 12,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  sendBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
