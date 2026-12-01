import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Sparkles,
  FileText,
  Bookmark,
  Lock,
  MessageSquare,
} from 'lucide-react-native';
import {
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import {
  BookmarkItemResponse,
  BookmarkListResponse,
  CollaborationMessageMode,
  PortfolioSearchResult,
  PostSearchResult,
  RecommendationItem,
  RecommendationResponse,
  SearchResponse,
  StudentSearchResult,
} from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { getInitials } from '../../utils/formatting';
import { getHasMoreNextPageParam } from '../../utils/pagination';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { SearchBar } from '../../components/explore/SearchBar';
import { RecommendationCard } from '../../components/explore/RecommendationCard';
import { BookmarkNoteModal } from '../../components/features/BookmarkNoteModal';
import { CollaborationDmModal } from '../../components/features/CollaborationDmModal';
import { EmptyState } from '../../components/common/EmptyState';

export interface ExploreScreenProps {
  onNavigateToUserProfile: (userId: number) => void;
  onNavigateToPostDetail?: (postId: number) => void;
  onNavigateToChatRoom?: (conversationId: number) => void;
}

type ExploreTab = 'mahasiswa' | 'postingan' | 'portofolio' | 'tersimpan';

export function ExploreScreen({
  onNavigateToUserProfile,
  onNavigateToPostDetail,
  onNavigateToChatRoom,
}: ExploreScreenProps) {
  const insets = useSafeAreaInsets();
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<ExploreTab>('mahasiswa');
  const [pendingAddFriendIds, setPendingAddFriendIds] = useState<number[]>([]);
  const [sentFriendIds, setSentFriendIds] = useState<number[]>([]);
  const [friendUserIds, setFriendUserIds] = useState<number[]>([]);

  const [bookmarkTarget, setBookmarkTarget] = useState<{
    userId: number;
    nama: string;
    isBookmarked: boolean;
    note?: string | null;
  } | null>(null);

  const [dmTarget, setDmTarget] = useState<{
    userId: number;
    nama: string;
    prodi?: string | null;
    angkatan?: number | null;
    messageMode?: CollaborationMessageMode;
  } | null>(null);

  const isStudent = role === 'mahasiswa';
  const isBookmarksTab = activeTab === 'tersimpan';
  const isSearchActive = !isBookmarksTab && searchQuery.trim().length >= 2;

  // 1. Search Query (non-bookmark tabs)
  const { data: searchResults, isFetching: isSearching } = useQuery<SearchResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.SEARCH, searchQuery, activeTab],
    queryFn: async () => {
      const res = await apiClient.get<SearchResponse>('/search', {
        params: {
          q: searchQuery,
          tipe: activeTab,
        },
      });
      return res.data;
    },
    enabled: isSearchActive,
    staleTime: 30 * 1000,
  });

  // 2. AI Collaborator Matchmaker Query (students default explore view)
  const {
    data: recommendations,
    isLoading: isLoadingRecs,
    refetch: refetchRecs,
  } = useQuery<RecommendationResponse>({
    queryKey: SOCIAL_QUERY_KEYS.RECOMMENDATIONS,
    queryFn: async () => {
      const res = await apiClient.post<RecommendationResponse>('/recommendations/match', {
        top_k: 5,
      });
      return res.data;
    },
    enabled: isStudent && !isBookmarksTab,
    staleTime: 5 * 60 * 1000,
  });

  // 3. Private Saved Profiles Query (Bookmarks tab)
  const {
    data: bookmarkPages,
    fetchNextPage: fetchMoreBookmarks,
    hasNextPage: hasMoreBookmarks,
    isFetchingNextPage: isFetchingMoreBookmarks,
    isLoading: isLoadingBookmarks,
  } = useInfiniteQuery<BookmarkListResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.BOOKMARKS, searchQuery.trim()],
    queryFn: async ({ pageParam = 1 }) => {
      const res = await apiClient.get<BookmarkListResponse>('/bookmarks', {
        params: {
          page: pageParam,
          limit: 20,
          q: searchQuery.trim() || undefined,
        },
      });
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: getHasMoreNextPageParam,
    enabled: isBookmarksTab,
    staleTime: 20 * 1000,
  });

  const savedProfiles = useMemo<BookmarkItemResponse[]>(
    () => bookmarkPages?.pages.flatMap((p) => p.items ?? []) ?? [],
    [bookmarkPages]
  );

  // 4. Friendship Request Mutation
  const addFriendMutation = useMutation({
    mutationFn: async (targetUserId: number) => {
      await apiClient.post('/friendships', {
        addressee_id: targetUserId,
      });
      return targetUserId;
    },
    onMutate: (targetUserId) => {
      setPendingAddFriendIds((prev) => [...prev, targetUserId]);
    },
    onSuccess: (targetUserId) => {
      setSentFriendIds((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
      Alert.alert('Permintaan Terkirim', 'Permintaan pertemanan berhasil dikirimkan.');
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.RECOMMENDATIONS });
    },
    onError: (err: any, targetUserId) => {
      const errCode = err?.code || err?.response?.data?.code;
      const errDetail = err?.detail || err?.response?.data?.detail || err?.message || '';

      if (errCode === 'PENDING_REQUEST_EXISTS' || errDetail.toLowerCase().includes('sudah dikirimkan')) {
        setSentFriendIds((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
        Alert.alert('Info Pertemanan', 'Permohonan pertemanan sudah dikirimkan sebelumnya dan masih menunggu respon.');
        queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.RECOMMENDATIONS });
      } else if (errCode === 'ALREADY_FRIENDS' || errDetail.toLowerCase().includes('sudah berteman')) {
        setFriendUserIds((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
        Alert.alert('Info Pertemanan', 'Anda sudah berteman dengan mahasiswa ini.');
        queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.RECOMMENDATIONS });
      } else {
        Alert.alert('Gagal Mengirim Permintaan', errDetail || 'Terjadi kesalahan.');
      }
    },
    onSettled: (_, __, targetUserId) => {
      setPendingAddFriendIds((prev) => prev.filter((id) => id !== targetUserId));
    },
  });

  // 5. Recommendation Feedback Mutation
  const feedbackMutation = useMutation({
    mutationFn: async (recId: number) => {
      await apiClient.post(`/recommendations/${recId}/feedback`, {
        umpan_balik: 'tidak_relevan',
      });
    },
    onSuccess: () => {
      Alert.alert('Umpan Balik Dicatat', 'Rekomendasi kolaborator telah diperbarui.');
      refetchRecs();
    },
    onError: (err: any) => {
      Alert.alert('Gagal Mengirim Feedback', err?.message || 'Terjadi kesalahan.');
    },
  });

  const searchItems = searchResults?.items ?? [];

  const handleOpenDm = (target: {
    userId: number;
    nama: string;
    prodi?: string | null;
    angkatan?: number | null;
    messageMode?: CollaborationMessageMode;
  }) => {
    setDmTarget(target);
  };

  return (
    <View style={styles.container}>
      {/* Top Search & 4 Segmented Tabs (Always accessible including Profil Tersimpan) */}
      <View style={[styles.searchHeader, { paddingTop: Math.max(insets.top, 12) }]}>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={
            isBookmarksTab
              ? 'Cari profil tersimpan atau catatan...'
              : 'Cari rekan, keahlian, karya...'
          }
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryTabs}
        >
          {(
            [
              { key: 'mahasiswa', label: 'Mahasiswa' },
              { key: 'postingan', label: 'Postingan' },
              { key: 'portofolio', label: 'Portofolio' },
              { key: 'tersimpan', label: 'Profil Tersimpan' },
            ] as { key: ExploreTab; label: string }[]
          ).map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.categoryTab, isActive && styles.categoryTabActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text style={[styles.categoryTabText, isActive && styles.categoryTabTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {isBookmarksTab ? (
          /* Profil Tersimpan (Private Bookmarks) */
          <View>
            <View style={styles.bookmarkPrivacyHeader}>
              <Lock size={14} color={colors.secondary} />
              <Text style={styles.bookmarkPrivacyText}>
                Privat — pemilik akun tidak diberi tahu; akun yang saling memblokir otomatis disembunyikan.
              </Text>
            </View>

            {isLoadingBookmarks ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>Memuat profil tersimpan...</Text>
              </View>
            ) : savedProfiles.length > 0 ? (
              <View>
                {savedProfiles.map((bm) => (
                  <View key={bm.target_user_id} style={styles.bookmarkCard}>
                    <View style={styles.bookmarkTopRow}>
                      <TouchableOpacity
                        style={styles.bookmarkProfileLink}
                        onPress={() => onNavigateToUserProfile(bm.target_user_id)}
                      >
                        <View style={styles.studentAvatar}>
                          <Text style={styles.studentAvatarText}>{getInitials(bm.nama)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.studentName} numberOfLines={1}>
                            {bm.nama}
                          </Text>
                          <Text style={styles.studentProdi} numberOfLines={1}>
                            {bm.jurusan || 'Mahasiswa'}
                            {bm.angkatan ? ` • ${bm.angkatan}` : ''}
                          </Text>
                        </View>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() =>
                          setBookmarkTarget({
                            userId: bm.target_user_id,
                            nama: bm.nama,
                            isBookmarked: true,
                            note: bm.catatan,
                          })
                        }
                        style={styles.bookmarkToggleBtn}
                        accessibilityLabel={`Edit catatan bookmark ${bm.nama}`}
                      >
                        <Bookmark size={17} color={colors.primary} fill={colors.primary} />
                      </TouchableOpacity>
                    </View>

                    {Boolean(bm.catatan) && (
                      <View style={styles.noteBox}>
                        <Text style={styles.noteText}>Catatan: {bm.catatan}</Text>
                      </View>
                    )}

                    {Boolean(bm.skills && bm.skills.length > 0) && (
                      <View style={styles.studentSkillChips}>
                        {bm.skills!.slice(0, 4).map((s) => (
                          <Text key={s.skill_id} style={styles.studentSkillChip}>
                            #{s.nama}
                          </Text>
                        ))}
                      </View>
                    )}

                    <View style={styles.bookmarkActions}>
                      <TouchableOpacity
                        onPress={() => onNavigateToUserProfile(bm.target_user_id)}
                        style={styles.outlineSmallBtn}
                      >
                        <Text style={styles.outlineSmallBtnText}>Lihat Profil</Text>
                      </TouchableOpacity>

                      {bm.can_message && (
                        <TouchableOpacity
                          onPress={() =>
                            handleOpenDm({
                              userId: bm.target_user_id,
                              nama: bm.nama,
                              prodi: bm.jurusan,
                              angkatan: bm.angkatan,
                              messageMode: bm.message_mode,
                            })
                          }
                          style={styles.primarySmallBtn}
                        >
                          <MessageSquare size={14} color="#FFFFFF" />
                          <Text style={styles.primarySmallBtnText}>Pesan Kolaborasi</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}

                {hasMoreBookmarks && (
                  <TouchableOpacity
                    onPress={() => fetchMoreBookmarks()}
                    disabled={isFetchingMoreBookmarks}
                    style={styles.loadMoreBtn}
                  >
                    {isFetchingMoreBookmarks ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Text style={styles.loadMoreText}>Muat Lebih Banyak</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <EmptyState
                title="Belum Ada Profil Tersimpan"
                description="Tekan ikon Bookmark pada kartu kandidat atau profil mahasiswa untuk menyimpannya secara privat."
              />
            )}
          </View>
        ) : isSearchActive ? (
          /* Search Results View */
          <View>
            <Text style={styles.sectionHeader}>
              Hasil Pencarian: "{searchQuery}" ({activeTab})
            </Text>

            {isSearching ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>Mencari seluruh kampus...</Text>
              </View>
            ) : searchItems.length > 0 ? (
              <View style={styles.resultGroup}>
                {activeTab === 'mahasiswa' &&
                  (searchItems as StudentSearchResult[]).map((student) => {
                    const isSelf = Boolean(student.is_self || student.friendship_status === 'self');
                    const isBookmarked = Boolean(student.is_bookmarked);
                    return (
                      <View key={student.user_id} style={styles.studentCardOuter}>
                        <TouchableOpacity
                          style={styles.studentCardMain}
                          activeOpacity={0.7}
                          onPress={() => onNavigateToUserProfile(student.user_id)}
                        >
                          <View style={styles.studentAvatar}>
                            <Text style={styles.studentAvatarText}>{getInitials(student.nama)}</Text>
                          </View>
                          <View style={styles.studentInfo}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.studentName}>{student.nama}</Text>
                              {isSelf && (
                                <View style={styles.selfBadge}>
                                  <Text style={styles.selfBadgeText}>Anda</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.studentProdi}>
                              {student.jurusan || 'Mahasiswa'}{' '}
                              {student.angkatan ? `• ${student.angkatan}` : ''}
                            </Text>
                            {Boolean(student.skills && student.skills.length > 0) && (
                              <View style={styles.studentSkillChips}>
                                {student.skills!.slice(0, 3).map((s, idx) => (
                                  <Text key={idx} style={styles.studentSkillChip}>
                                    #{s.nama}
                                  </Text>
                                ))}
                              </View>
                            )}
                          </View>
                        </TouchableOpacity>

                        <View style={styles.searchCardIcons}>
                          {Boolean(student.can_message) && !isSelf && (
                            <TouchableOpacity
                              onPress={() =>
                                handleOpenDm({
                                  userId: student.user_id,
                                  nama: student.nama,
                                  prodi: student.jurusan,
                                  angkatan: student.angkatan,
                                  messageMode: student.message_mode,
                                })
                              }
                              style={styles.iconCircleBtn}
                              accessibilityLabel={`Ajak kolaborasi ${student.nama}`}
                            >
                              <MessageSquare size={16} color={colors.primary} />
                            </TouchableOpacity>
                          )}
                          {Boolean(student.can_bookmark) && !isSelf && (
                            <TouchableOpacity
                              onPress={() =>
                                setBookmarkTarget({
                                  userId: student.user_id,
                                  nama: student.nama,
                                  isBookmarked,
                                  note: student.bookmark_note,
                                })
                              }
                              style={styles.iconCircleBtn}
                              accessibilityLabel={`Bookmark ${student.nama}`}
                            >
                              <Bookmark
                                size={16}
                                color={isBookmarked ? colors.primary : '#64748B'}
                                fill={isBookmarked ? colors.primary : 'transparent'}
                              />
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    );
                  })}

                {activeTab === 'postingan' &&
                  (searchItems as PostSearchResult[]).map((post) => (
                    <TouchableOpacity
                      key={post.post_id}
                      style={styles.postSnippetCard}
                      activeOpacity={0.7}
                      onPress={() =>
                        onNavigateToPostDetail
                          ? onNavigateToPostDetail(post.post_id)
                          : onNavigateToUserProfile(post.user_id)
                      }
                    >
                      <View style={styles.postSnippetHeader}>
                        <Text style={styles.authorTitle}>{post.author_nama}</Text>
                        {Boolean(post.author_jurusan) && (
                          <Text style={styles.postSnippetProdi}>• {post.author_jurusan}</Text>
                        )}
                      </View>
                      <Text style={styles.postSnippetText} numberOfLines={3}>
                        {post.isi}
                      </Text>
                    </TouchableOpacity>
                  ))}

                {activeTab === 'portofolio' &&
                  (searchItems as PortfolioSearchResult[]).map((item) => (
                    <TouchableOpacity
                      key={item.portfolio_id}
                      style={styles.portfolioCard}
                      activeOpacity={0.7}
                      onPress={() => onNavigateToUserProfile(item.user_id)}
                    >
                      <FileText size={18} color={colors.primary} />
                      <View style={styles.portfolioInfo}>
                        <Text style={styles.portfolioTitle}>{item.judul}</Text>
                        <Text style={styles.portfolioCategory}>
                          {item.kategori.toUpperCase()} • {item.author_nama}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
              </View>
            ) : (
              <EmptyState
                title="Tidak Ada Hasil Ditemukan"
                description={`Tidak menemukan data yang cocok dengan kata kunci "${searchQuery}". Coba kata kunci keahlian atau nama lain.`}
              />
            )}
          </View>
        ) : (
          /* Default Explore: AI Matchmaker */
          <View>
            {isStudent ? (
              <View style={styles.aiSection}>
                <View style={styles.aiHeader}>
                  <View style={styles.aiBadge}>
                    <Sparkles size={14} color={colors.primary} />
                    <Text style={styles.aiBadgeText}>AI-1 MATCHMAKER</Text>
                  </View>
                  <Text style={styles.aiTitle}>Rekomendasi Rekan Kolaborator</Text>
                  <Text style={styles.aiSubtitle}>
                    Menganalisis kemiripan minat dan keahlian komplementer untuk proyek dan lomba Anda.
                  </Text>
                </View>

                {isLoadingRecs ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.loadingText}>Menghitung kecocokan semantik...</Text>
                  </View>
                ) : recommendations?.recommendations &&
                  recommendations.recommendations.length > 0 ? (
                  <View>
                    {recommendations.recommendations.map((item: RecommendationItem) => {
                      const targetIdNum = parseInt(item.user_id, 10);
                      const isRequested =
                        sentFriendIds.includes(targetIdNum) || item.friendship_status === 'menunggu';
                      const isFriend =
                        friendUserIds.includes(targetIdNum) || item.friendship_status === 'diterima';

                      return (
                        <RecommendationCard
                          key={item.user_id}
                          item={item}
                          canAddFriend={isStudent}
                          isRequested={isRequested}
                          isFriend={isFriend}
                          onAddFriend={(targetId) => addFriendMutation.mutate(targetId)}
                          onDismissFeedback={(recId) => feedbackMutation.mutate(recId)}
                          onPressProfile={onNavigateToUserProfile}
                          onPressBookmark={(rec) =>
                            !isNaN(targetIdNum) &&
                            setBookmarkTarget({
                              userId: targetIdNum,
                              nama: rec.name || 'Mahasiswa Kampus',
                              isBookmarked: Boolean(rec.is_bookmarked),
                              note: rec.bookmark_note,
                            })
                          }
                          onPressMessage={(rec) =>
                            !isNaN(targetIdNum) &&
                            handleOpenDm({
                              userId: targetIdNum,
                              nama: rec.name || 'Mahasiswa Kampus',
                              prodi: rec.department,
                              messageMode: rec.message_mode,
                            })
                          }
                          isAddingFriend={pendingAddFriendIds.includes(targetIdNum)}
                        />
                      );
                    })}
                  </View>
                ) : (
                  <EmptyState
                    title="Belum Ada Rekomendasi"
                    description="Lengkapi daftar keahlian dan minat di profil Anda agar AI dapat mencarikan kolaborator terbaik!"
                  />
                )}
              </View>
            ) : (
              <EmptyState
                title="Pencarian Sivitas & Karya"
                description="Ketik minimal 2 karakter pada kolom pencarian di atas untuk menemukan mahasiswa, postingan, atau karya portofolio."
              />
            )}
          </View>
        )}
      </ScrollView>

      {/* Private Bookmark Note Modal */}
      <BookmarkNoteModal
        visible={Boolean(bookmarkTarget)}
        targetUserId={bookmarkTarget?.userId ?? null}
        targetName={bookmarkTarget?.nama || 'Mahasiswa'}
        initialIsBookmarked={Boolean(bookmarkTarget?.isBookmarked)}
        initialNote={bookmarkTarget?.note}
        onClose={() => setBookmarkTarget(null)}
      />

      {/* Hybrid DM Starter Modal */}
      <CollaborationDmModal
        visible={Boolean(dmTarget)}
        recipientId={dmTarget?.userId ?? null}
        recipientName={dmTarget?.nama || 'Mahasiswa'}
        recipientProdi={dmTarget?.prodi}
        recipientAngkatan={dmTarget?.angkatan}
        messageMode={dmTarget?.messageMode}
        onClose={() => setDmTarget(null)}
        onSuccessConversation={(conversationId) => {
          setDmTarget(null);
          onNavigateToChatRoom?.(conversationId);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
  },
  searchHeader: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  categoryTabs: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingRight: 8,
  },
  categoryTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainerLow,
  },
  categoryTabActive: {
    backgroundColor: colors.primary,
  },
  categoryTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  categoryTabTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 14,
  },
  loadingContainer: {
    padding: 32,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  aiSection: {
    marginBottom: 20,
  },
  aiHeader: {
    marginBottom: 16,
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  aiBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  aiTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.onSurface,
  },
  aiSubtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginTop: 4,
    lineHeight: 18,
  },
  resultGroup: {
    marginBottom: 20,
  },
  studentCardOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  studentCardMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  searchCardIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
  },
  iconCircleBtn: {
    padding: 7,
    borderRadius: 8,
    backgroundColor: colors.surfaceContainerLow,
  },
  studentAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  studentAvatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  studentInfo: {
    flex: 1,
  },
  studentName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  studentProdi: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  studentSkillChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  studentSkillChip: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '500',
  },
  postSnippetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  postSnippetProdi: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  authorTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  portfolioCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  portfolioInfo: {
    flex: 1,
  },
  portfolioTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
  },
  portfolioCategory: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  postSnippetCard: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  postSnippetText: {
    fontSize: 13,
    color: colors.onSurface,
    lineHeight: 18,
  },
  selfBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    marginLeft: 6,
  },
  selfBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  bookmarkPrivacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  bookmarkPrivacyText: {
    fontSize: 11.5,
    color: colors.secondary,
    flex: 1,
    lineHeight: 16,
  },
  bookmarkCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 14,
    marginBottom: 10,
  },
  bookmarkTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bookmarkProfileLink: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  bookmarkToggleBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.brand[50],
  },
  noteBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
  },
  noteText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    fontStyle: 'italic',
  },
  bookmarkActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  outlineSmallBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
  },
  outlineSmallBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.onSurface,
  },
  primarySmallBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  primarySmallBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  loadMoreBtn: {
    marginTop: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.brand[50],
    alignItems: 'center',
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
});
