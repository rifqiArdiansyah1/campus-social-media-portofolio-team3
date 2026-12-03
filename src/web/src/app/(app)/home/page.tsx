"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiClient } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/utils";
import {
  createPostLikeIntentTracker,
  executeOptimisticPostLike,
} from "@/lib/likeSync";
import { PostCard, PostViewModel } from "@/components/features/PostCard";
import { CreatePostCard } from "@/components/features/CreatePostCard";
import { FriendRequestItem } from "@/components/features/FriendRequestWidget";
import { DashboardReviewAlert } from "@/components/dashboard/DashboardReviewAlert";
import { FeedScopeTabs, FeedScopeTab } from "@/components/home/FeedScopeTabs";
import { HomeSidebar } from "@/components/home/HomeSidebar";
import { ReportPostModal } from "@/components/features/ReportPostModal";
import { TakedownPostModal } from "@/components/features/TakedownPostModal";
import { PostLikersModal } from "@/components/features/PostLikersModal";
import {
  CollaborationDmModal,
  CollaborationDmTarget,
} from "@/components/features/CollaborationDmModal";
import { EmptyState } from "@/components/common/EmptyState";
import {
  getDashboardSummary,
  ModeratorDashboardSummary,
  AdminDashboardSummary,
} from "@/services/dashboardService";
import { Sparkles, Loader2, FolderOpen, Bell } from "lucide-react";

interface PostSkillApi {
  skill_id: number;
  nama: string;
  tipe: string;
}

interface PostDetailApi {
  post_id: number;
  user_id: number;
  author: {
    user_id: number;
    nama: string;
    jurusan: string | null;
    angkatan: number | null;
    role: string;
  };
  isi: string;
  gambar_url: string | null;
  tipe: "umum" | "cari_anggota";
  status: string;
  is_deleted: boolean;
  created_at: string;
  skills: PostSkillApi[];
  moderation_note: string | null;
  is_owner: boolean;
  can_takedown: boolean;
  can_report: boolean;
  can_edit: boolean;
  reported_by_me?: boolean;
  likes_count?: number;
  comments_count?: number;
  is_liked?: boolean;
  can_like?: boolean;
  can_comment?: boolean;
  can_message_author?: boolean;
}

interface PostFeedApiResponse {
  items: PostDetailApi[];
  has_more: boolean;
  next_cursor: string | null;
}

interface FriendRequestsApiResponse {
  items: Array<{
    friendship_id: number;
    counterpart: {
      user_id: number;
      nama: string;
      jurusan: string | null;
      avatar_url: string | null;
    };
    created_at: string;
  }>;
}

function mapApiToViewModel(item: PostDetailApi): PostViewModel {
  return {
    id: item.post_id,
    author_id: item.author.user_id,
    author_name: item.author.nama,
    author_jurusan: item.author.jurusan,
    author_avatar: null,
    konten: item.isi,
    media_url: item.gambar_url,
    created_at: item.created_at,
    tipe: item.tipe,
    status: item.status,
    skills: item.skills,
    moderation_note: item.moderation_note,
    is_owner: item.is_owner,
    can_takedown: item.can_takedown,
    can_report: item.can_report,
    can_delete: false,
    can_edit: item.can_edit,
    reported_by_me: Boolean(item.reported_by_me),
    likes_count: item.likes_count ?? 0,
    comments_count: item.comments_count ?? 0,
    is_liked: Boolean(item.is_liked),
    can_like: item.can_like ?? item.status === "tayang",
    can_comment: item.can_comment ?? item.status === "tayang",
    can_message_author: Boolean(item.can_message_author),
  };
}

export default function HomePage() {
  const { user } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const queryClient = useQueryClient();
  const likeIntentTrackerRef = useRef(createPostLikeIntentTracker());

  const isStudent = user?.role === "mahasiswa";
  const isModerator = user?.role === "moderator";
  const isAdmin = user?.role === "admin";
  const isStaff = isModerator || isAdmin;

  const { data: summary, isLoading: isSummaryLoading } = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: getDashboardSummary,
    staleTime: 30 * 1000,
    retry: 1,
  });

  const [activeTab, setActiveTab] = useState<FeedScopeTab>("all");
  const [posts, setPosts] = useState<PostViewModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [reportModalPost, setReportModalPost] = useState<{ id: number; authorName: string } | null>(null);
  const [takedownModalPost, setTakedownModalPost] = useState<{ id: number; authorName: string } | null>(null);
  const [likersPostId, setLikersPostId] = useState<number | null>(null);
  const [dmTarget, setDmTarget] = useState<CollaborationDmTarget | null>(null);

  const { data: friendRequests = [], isLoading: isLoadingRequests } = useQuery<FriendRequestItem[]>({
    queryKey: ["friendships", "incoming"],
    queryFn: async () => {
      const res = await apiClient.get<FriendRequestsApiResponse>("/friendships", {
        params: { direction: "incoming" },
      });
      return res.data.items.map((item) => ({
        id: item.friendship_id,
        sender_id: item.counterpart.user_id,
        sender_name: item.counterpart.nama,
        sender_jurusan: item.counterpart.jurusan,
        sender_avatar: item.counterpart.avatar_url,
        created_at: item.created_at,
      }));
    },
    enabled: isStudent,
    staleTime: 30 * 1000,
  });

  const fetchFeed = useCallback(
    async (scope: FeedScopeTab, cursor?: string | null) => {
      try {
        if (!cursor) {
          setIsLoading(true);
        } else {
          setIsLoadingMore(true);
        }

        const params: Record<string, any> = {
          scope,
          limit: 10,
        };
        if (cursor) {
          params.cursor = cursor;
        }

        const res = await apiClient.get<PostFeedApiResponse>("/posts", { params });
        const data = res.data;
        const mapped = data.items.map(mapApiToViewModel);

        if (!cursor) {
          setPosts(mapped);
        } else {
          setPosts((prev) => [...prev, ...mapped]);
        }

        setHasMore(data.has_more);
        setNextCursor(data.next_cursor);
      } catch (err: any) {
        toastRef.current.error(err.response?.data?.detail || "Gagal memuat linimasa postingan");
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchFeed(activeTab, null);
  }, [activeTab, fetchFeed]);

  const handlePostCreated = (newPostApi: PostDetailApi) => {
    if (newPostApi.status === "tayang") {
      const viewModel = mapApiToViewModel(newPostApi);
      if (
        activeTab === "all" ||
        (activeTab === "recruiting" && newPostApi.tipe === "cari_anggota") ||
        (activeTab === "friends" && isStudent) ||
        (activeTab === "prodi" && Boolean(user?.jurusan))
      ) {
        setPosts((prev) => [viewModel, ...prev]);
      }
    }
  };

  const applyLikePatch = useCallback((postId: number, liked: boolean, count: number) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, is_liked: liked, likes_count: count } : p
      )
    );
  }, []);

  const handleLike = async (postId: number) => {
    const target = posts.find((p) => p.id === postId);
    if (!target || target.can_like === false) return;

    const previousLiked = Boolean(target.is_liked);
    const previousCount = target.likes_count ?? 0;

    try {
      await executeOptimisticPostLike({
        postId,
        nextLiked: !previousLiked,
        previousLiked,
        previousCount,
        tracker: likeIntentTrackerRef.current,
        queryClient,
        applyStatePatch: applyLikePatch,
      });
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, "Gagal memperbarui apresiasi postingan."));
    }
  };

  const handleTakedown = (postId: number) => {
    const post = posts.find((p) => p.id === postId);
    setTakedownModalPost({ id: postId, authorName: post?.author_name || "Pengguna" });
  };

  const handleReport = (postId: number) => {
    const post = posts.find((p) => p.id === postId);
    setReportModalPost({ id: postId, authorName: post?.author_name || "Pengguna" });
  };

  const handleAcceptFriend = async (reqId: number) => {
    try {
      await apiClient.patch(`/friendships/${reqId}`, { status: "diterima" });
      toast.success("Permohonan koneksi diterima!");
      queryClient.invalidateQueries({ queryKey: ["friendships", "incoming"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard", "summary"] });
      if (activeTab === "friends") {
        fetchFeed("friends", null);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menerima permohonan koneksi.");
    }
  };

  const handleRejectFriend = async (reqId: number) => {
    try {
      await apiClient.patch(`/friendships/${reqId}`, { status: "ditolak" });
      toast.info("Permohonan koneksi ditolak.");
      queryClient.invalidateQueries({ queryKey: ["friendships", "incoming"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard", "summary"] });
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menolak permohonan koneksi.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl mx-auto">
      <section className="lg:col-span-2 space-y-5">
        {summary && isStaff && (
          <DashboardReviewAlert summary={summary as ModeratorDashboardSummary | AdminDashboardSummary} />
        )}

        <div className="p-6 rounded-2xl bg-gradient-to-r from-primary to-primary-container text-white shadow-sm flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4 text-secondary-container" />
              <span className="text-xs font-semibold text-secondary-container uppercase tracking-wider">
                {isModerator
                  ? "Panel Program Studi"
                  : isAdmin
                  ? "Pusat Administrator Kampus"
                  : "Beranda Kolaborasi Mahasiswa"}
              </span>
            </div>
            <h1 className="text-xl font-extrabold font-heading">
              Halo, {user?.nama || "Pengguna"}! 👋
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-white/80 max-w-lg font-body">
              {isModerator
                ? "Pantau dan kelola kurasi karya ilmiah, portofolio SKPI mahasiswa, serta postingan prodi."
                : isAdmin
                ? "Kelola ekosistem karya, kepatuhan moderasi konten, dan pertumbuhan portofolio seluruh kampus."
                : "Temukan inovasi karya kampus, diskusikan proyek riset, dan temukan mitra kolaborasi terbaikmu."}
            </p>
          </div>

          {isStudent && summary && summary.role === "mahasiswa" && summary.unread_notifications_count > 0 && (
            <div
              data-testid="student-unread-notifs-pill"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 backdrop-blur-xs text-white text-xs font-semibold border border-white/30 self-start sm:self-auto shrink-0 shadow-xs"
            >
              <Bell className="w-3.5 h-3.5 text-amber-300" />
              <span>{summary.unread_notifications_count} Notifikasi Baru</span>
            </div>
          )}
        </div>

        <CreatePostCard onPostCreated={handlePostCreated} />

        <FeedScopeTabs
          activeTab={activeTab}
          isStudent={isStudent}
          hasJurusan={Boolean(user?.jurusan)}
          onChangeTab={setActiveTab}
        />

        {isLoading ? (
          <div className="space-y-4 py-8">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="p-6 rounded-2xl bg-white border border-border-subtle shadow-sm animate-pulse space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-slate-200"></div>
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-32 bg-slate-200 rounded"></div>
                    <div className="h-3 w-20 bg-slate-100 rounded"></div>
                  </div>
                </div>
                <div className="h-16 bg-slate-100 rounded-xl"></div>
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white border border-border-subtle shadow-sm">
            <EmptyState
              title={
                activeTab === "friends"
                  ? "Belum Ada Postingan dari Teman"
                  : activeTab === "prodi"
                  ? "Belum Ada Postingan di Program Studi Anda"
                  : activeTab === "recruiting"
                  ? "Belum Ada Lowongan Rekrutmen Tim"
                  : "Belum Ada Postingan di Kampus"
              }
              description={
                activeTab === "friends"
                  ? "Tambahkan teman baru untuk melihat aktivitas karya dan riset rekan mahasiswa di kampusmu."
                  : activeTab === "prodi"
                  ? "Mahasiswa dari program studi Anda belum membagikan postingan publik."
                  : activeTab === "recruiting"
                  ? "Jadilah yang pertama membuka kesempatan rekrutmen tim untuk proyek kolaborasimu!"
                  : "Bagikan progres proyek, ide inovasi, atau diskusikan riset pertamamu hari ini."
              }
              icon={FolderOpen}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                detailHref={`/posts/${post.id}#comments`}
                onLike={handleLike}
                onOpenLikes={(pid) => setLikersPostId(pid)}
                onMessageAuthor={(p) =>
                  setDmTarget({
                    userId: p.author_id,
                    nama: p.author_name,
                    jurusan: p.author_jurusan,
                    contextType: "post",
                    contextRefId: p.id,
                    contextTitle: p.konten.slice(0, 80),
                  })
                }
                onTakedown={handleTakedown}
                onReport={handleReport}
                onEdit={(p) => {
                  toast.info(`Membuka mode perbaikan postingan #${p.id}.`);
                }}
              />
            ))}

            {hasMore && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => fetchFeed(activeTab, nextCursor)}
                  disabled={isLoadingMore}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors shadow-sm flex items-center gap-2 disabled:opacity-50"
                >
                  {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                  <span>{isLoadingMore ? "Memuat postingan..." : "Muat Lebih Banyak"}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <HomeSidebar
        isStudent={isStudent}
        isStaff={isStaff}
        summary={summary}
        isSummaryLoading={isSummaryLoading}
        friendRequests={friendRequests}
        isLoadingRequests={isLoadingRequests}
        onAcceptFriend={handleAcceptFriend}
        onRejectFriend={handleRejectFriend}
      />

      <ReportPostModal
        isOpen={Boolean(reportModalPost)}
        postId={reportModalPost?.id ?? null}
        postAuthorName={reportModalPost?.authorName}
        onClose={() => setReportModalPost(null)}
        onSuccess={() => {
          if (reportModalPost) {
            setPosts((prev) =>
              prev.map((p) =>
                p.id === reportModalPost.id ? { ...p, can_report: false, reported_by_me: true } : p
              )
            );
          }
        }}
      />

      <TakedownPostModal
        isOpen={Boolean(takedownModalPost)}
        postId={takedownModalPost?.id ?? null}
        postAuthorName={takedownModalPost?.authorName}
        onClose={() => setTakedownModalPost(null)}
        onSuccess={(deletedId) => {
          setPosts((prev) => prev.filter((p) => p.id !== deletedId));
        }}
      />

      {likersPostId !== null && (
        <PostLikersModal
          isOpen={true}
          postId={likersPostId}
          onClose={() => setLikersPostId(null)}
        />
      )}

      {dmTarget && (
        <CollaborationDmModal
          isOpen={true}
          recipient={dmTarget}
          onClose={() => setDmTarget(null)}
        />
      )}
    </div>
  );
}
