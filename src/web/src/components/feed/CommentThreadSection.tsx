"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Loader2,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/utils";
import { getCursorNextPageParam } from "@/lib/pagination";
import { findFocusCommentStatus } from "@/lib/commentHelpers";
import { SOCIAL_QUERY_KEYS } from "@/lib/socialSync";
import { useToast } from "@/context/ToastContext";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { CommentItemRow } from "@/components/feed/CommentItemRow";
import { ReportPostModal } from "@/components/features/ReportPostModal";
import { StaffDecisionModal } from "@/components/features/StaffDecisionModal";
import type {
  CommentDetailResponse,
  CommentRepliesResponse,
  CommentThreadResponse,
} from "@/types/api";

export type CommentSortOption = "terbaru" | "terlama";

export interface CommentThreadSectionProps {
  postId: number;
  canComment: boolean;
  focusCommentId?: number | null;
  scrollToCommentsOnMount?: boolean;
  onCommentsCountDelta?: (delta: number) => void;
}

export function CommentThreadSection({
  postId,
  canComment,
  focusCommentId = null,
  scrollToCommentsOnMount = false,
  onCommentsCountDelta,
}: CommentThreadSectionProps) {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [sort, setSort] = useState<CommentSortOption>("terbaru");
  const [composerText, setComposerText] = useState("");
  const [replyingTo, setReplyingTo] = useState<CommentDetailResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [extraRepliesByParent, setExtraRepliesByParent] = useState<
    Record<number, CommentDetailResponse[]>
  >({});
  const [loadingRepliesFor, setLoadingRepliesFor] = useState<number | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CommentDetailResponse | null>(null);
  const [reportTarget, setReportTarget] = useState<CommentDetailResponse | null>(null);
  const [takedownTarget, setTakedownTarget] = useState<CommentDetailResponse | null>(null);

  const sectionRef = useRef<HTMLElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const scrolledFocusRef = useRef<string | null>(null);

  const commentsQuery = useInfiniteQuery<CommentThreadResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.COMMENTS, postId, sort],
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<CommentThreadResponse>(`/posts/${postId}/comments`, {
        params: {
          sort,
          limit: 20,
          ...(pageParam ? { cursor: String(pageParam) } : {}),
        },
      });
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => getCursorNextPageParam(lastPage),
  });

  const roots = useMemo(
    () => commentsQuery.data?.pages.flatMap((p) => p.items ?? []) ?? [],
    [commentsQuery.data]
  );
  const totalCount = commentsQuery.data?.pages?.[0]?.total ?? roots.length;

  const focusStatus = useMemo(
    () => findFocusCommentStatus(roots, focusCommentId, extraRepliesByParent),
    [extraRepliesByParent, focusCommentId, roots]
  );

  // Scroll asinkron setelah data thread komentar termuat
  useEffect(() => {
    if (commentsQuery.isLoading) return;

    if (focusCommentId && focusStatus.found) {
      const key = `focus-${focusCommentId}`;
      if (scrolledFocusRef.current !== key) {
        scrolledFocusRef.current = key;
        const targetEl = document.getElementById(`comment-${focusCommentId}`);
        targetEl?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      }
      return;
    }

    if (scrollToCommentsOnMount && !focusCommentId) {
      const key = `hash-comments-${postId}`;
      if (scrolledFocusRef.current !== key) {
        scrolledFocusRef.current = key;
        sectionRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      }
    }
  }, [
    commentsQuery.isLoading,
    focusCommentId,
    focusStatus.found,
    postId,
    scrollToCommentsOnMount,
  ]);

  const invalidateThread = async () => {
    await queryClient.invalidateQueries({ queryKey: [...SOCIAL_QUERY_KEYS.COMMENTS, postId] });
  };

  const handleLoadReplies = async (parentCommentId: number) => {
    try {
      setLoadingRepliesFor(parentCommentId);
      const res = await apiClient.get<CommentRepliesResponse>(
        `/comments/${parentCommentId}/replies`,
        { params: { limit: 50 } }
      );
      setExtraRepliesByParent((prev) => ({
        ...prev,
        [parentCommentId]: res.data.items ?? [],
      }));
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal memuat balasan komentar."));
    } finally {
      setLoadingRepliesFor(null);
    }
  };

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!canComment || !trimmed || trimmed.length > 1000 || isSubmitting) return;

    try {
      setIsSubmitting(true);
      const res = await apiClient.post<CommentDetailResponse>(`/posts/${postId}/comments`, {
        isi: trimmed,
        ...(replyingTo ? { parent_comment_id: replyingTo.comment_id } : {}),
      });

      setComposerText("");
      const parentId = replyingTo?.comment_id ?? null;
      setReplyingTo(null);

      if (res.data.status === "menunggu_review" || res.data.status === "direview") {
        toast.info("Komentar Anda dikirim dan menunggu tinjauan moderasi AI/Staf.");
      } else {
        toast.success(parentId ? "Balasan komentar ditambahkan." : "Komentar ditambahkan.");
        onCommentsCountDelta?.(1);
      }

      if (parentId && extraRepliesByParent[parentId]) {
        await handleLoadReplies(parentId);
      }
      await invalidateThread();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal mengirim komentar."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = async (commentId: number, nextIsi: string) => {
    try {
      setIsSavingEdit(true);
      const res = await apiClient.patch<CommentDetailResponse>(`/comments/${commentId}`, {
        isi: nextIsi,
      });
      if (res.data.status === "menunggu_review" || res.data.status === "direview") {
        toast.info("Perubahan komentar sedang ditinjau ulang oleh AI/Staf.");
      } else {
        toast.success("Komentar diperbarui.");
      }
      await invalidateThread();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal memperbarui komentar."));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.delete(`/comments/${deleteTarget.comment_id}`);
      toast.info("Komentar berhasil dihapus.");
      setDeleteTarget(null);
      onCommentsCountDelta?.(-1);
      await invalidateThread();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal menghapus komentar."));
    }
  };

  return (
    <section
      id="comments"
      ref={sectionRef}
      aria-label="Diskusi komentar postingan"
      className="space-y-4 pt-4 border-t border-border-subtle"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold text-slate-900 font-heading">
            Komentar ({totalCount})
          </h2>
        </div>

        {/* Kontrak v2: Hanya Terbaru & Terlama (tanpa Terpopuler) */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Urutkan komentar">
          {(["terbaru", "terlama"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setSort(opt)}
              aria-pressed={sort === opt}
              className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                sort === opt
                  ? "bg-primary text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {opt === "terbaru" ? "Terbaru" : "Terlama"}
            </button>
          ))}
        </div>
      </div>

      {/* Focus Comment Missing / Tombstone / Paged Notice */}
      {focusCommentId && !commentsQuery.isLoading && !focusStatus.found && (
        <div
          role="status"
          className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 flex-shrink-0" />
            <span>
              Komentar rujukan tidak lagi tersedia (mungkin telah dihapus/dibatasi) atau berada
              di halaman komentar berikutnya.
            </span>
          </div>
          {commentsQuery.hasNextPage && (
            <button
              type="button"
              onClick={() => void commentsQuery.fetchNextPage()}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 font-semibold hover:bg-amber-100 flex-shrink-0"
            >
              Muat halaman berikutnya
            </button>
          )}
        </div>
      )}

      {/* Composer */}
      {canComment ? (
        <form
          onSubmit={handleCreateComment}
          className="p-4 rounded-2xl bg-white border border-border-subtle shadow-xs space-y-2.5"
        >
          {replyingTo && (
            <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-primary flex items-center justify-between">
              <span>
                Membalas <strong>{replyingTo.author?.nama || "Komentator"}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                aria-label="Batalkan balasan"
                className="p-0.5 hover:bg-indigo-100 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <label htmlFor="post-comment-composer" className="sr-only">
            Tulis komentar atau balasan
          </label>
          <textarea
            id="post-comment-composer"
            ref={composerInputRef}
            rows={2}
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            placeholder={
              replyingTo
                ? `Balas komentar ${replyingTo.author?.nama || ""}...`
                : "Tulis komentar konstruktif atau pertanyaan proyek..."
            }
            className="w-full text-xs p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              <span>Komentar melewati pra-penyaringan etika AI-2 kampus.</span>
            </span>

            <button
              type="submit"
              disabled={isSubmitting || !composerText.trim() || composerText.length > 1000}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary/90 disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{replyingTo ? "Kirim Balasan" : "Kirim Komentar"}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
          Komentar dinonaktifkan atau belum tersedia pada status postingan ini.
        </div>
      )}

      {/* Comments List */}
      {commentsQuery.isLoading ? (
        <div className="py-6 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-2" />
          <p className="text-xs text-slate-500">Memuat diskusi komentar...</p>
        </div>
      ) : roots.length === 0 ? (
        <div className="p-6 rounded-2xl bg-white border border-border-subtle text-center text-xs text-slate-500">
          Belum ada komentar pada postingan ini. Jadilah yang pertama berdiskusi!
        </div>
      ) : (
        <div className="space-y-3">
          {roots.map((root) => {
            const loadedReplies = extraRepliesByParent[root.comment_id] ?? root.replies ?? [];
            const hasUnloadedReplies =
              root.replies_count > loadedReplies.length && !extraRepliesByParent[root.comment_id];

            return (
              <div key={root.comment_id} className="space-y-2">
                <CommentItemRow
                  comment={root}
                  isFocused={focusCommentId === root.comment_id}
                  isSavingEdit={isSavingEdit}
                  onReply={(target) => {
                    setReplyingTo(target);
                    composerInputRef.current?.focus();
                  }}
                  onSaveEdit={handleSaveEdit}
                  onRequestDelete={setDeleteTarget}
                  onReport={setReportTarget}
                  onStaffTakedown={setTakedownTarget}
                />

                {loadedReplies.map((reply) => (
                  <CommentItemRow
                    key={reply.comment_id}
                    comment={reply}
                    isReply={true}
                    isFocused={focusCommentId === reply.comment_id}
                    isSavingEdit={isSavingEdit}
                    onSaveEdit={handleSaveEdit}
                    onRequestDelete={setDeleteTarget}
                    onReport={setReportTarget}
                    onStaffTakedown={setTakedownTarget}
                  />
                ))}

                {hasUnloadedReplies && (
                  <div className="ml-7">
                    <button
                      type="button"
                      disabled={loadingRepliesFor === root.comment_id}
                      onClick={() => void handleLoadReplies(root.comment_id)}
                      className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1"
                    >
                      {loadingRepliesFor === root.comment_id && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>Lihat {root.replies_count - loadedReplies.length} balasan lainnya</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {commentsQuery.hasNextPage && (
            <div className="pt-2 text-center">
              <button
                type="button"
                disabled={commentsQuery.isFetchingNextPage}
                onClick={() => void commentsQuery.fetchNextPage()}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
              >
                {commentsQuery.isFetchingNextPage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Muat komentar lainnya</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Hapus Komentar?"
        description="Komentar yang sudah dihapus tidak dapat dikembalikan. Bila komentar ini memiliki balasan, teks akan diganti menjadi penanda terhapus."
        confirmText="Hapus"
        variant="danger"
      />

      {/* Polymorphic Comment Report Modal */}
      {reportTarget && (
        <ReportPostModal
          isOpen={true}
          targetType="comment"
          targetId={reportTarget.comment_id}
          targetAuthorName={reportTarget.author?.nama || "Pengguna"}
          targetSnippet={reportTarget.isi}
          onClose={() => setReportTarget(null)}
          onSuccess={() => {
            void invalidateThread();
          }}
        />
      )}

      {/* Staff Comment Takedown Modal */}
      <StaffDecisionModal
        isOpen={Boolean(takedownTarget)}
        action="hapus_konten"
        title="Takedown Komentar"
        targetLabel={
          takedownTarget
            ? `Komentar #${takedownTarget.comment_id} • ${takedownTarget.author?.nama || "Pengguna"}`
            : undefined
        }
        targetExcerpt={takedownTarget?.isi}
        onClose={() => setTakedownTarget(null)}
        onSubmit={async (note) => {
          if (!takedownTarget) return;
          await apiClient.post(`/comments/${takedownTarget.comment_id}/takedown`, {
            alasan_hapus: note,
          });
          toast.success("Komentar berhasil di-takedown.");
          await invalidateThread();
        }}
      />
    </section>
  );
}
