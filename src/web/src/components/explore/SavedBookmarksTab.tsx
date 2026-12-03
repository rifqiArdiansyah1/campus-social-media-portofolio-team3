"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GraduationCap,
  Lock,
  MessageSquare,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import { deleteBookmark, fetchBookmarks } from "@/lib/bookmarkHelpers";
import { getApiErrorMessage, getInitials } from "@/lib/utils";
import { EmptyState } from "@/components/common/EmptyState";
import { BookmarkNoteModal } from "@/components/features/BookmarkNoteModal";
import { CollaborationDmModal } from "@/components/features/CollaborationDmModal";
import type {
  BookmarkItemResponse,
  CollaborationMessageMode,
} from "@/types/api";

interface DmTargetState {
  userId: number;
  nama: string;
  jurusan?: string | null;
  messageMode?: CollaborationMessageMode;
}

export interface SavedBookmarksTabProps {
  /** Opsional callback sinkronisasi balik ketika status bookmark berubah dari tab Profil Tersimpan */
  onBookmarkMutated?: (targetUserId: number, isBookmarked: boolean, catatan: string | null) => void;
}

const BOOKMARKS_PER_PAGE = 12;

export function SavedBookmarksTab({ onBookmarkMutated }: SavedBookmarksTabProps) {
  const toast = useToast();
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<BookmarkItemResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<BookmarkItemResponse | null>(null);
  const [dmTarget, setDmTarget] = useState<DmTargetState | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedQuery) return;
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedQuery(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedQuery]);

  const loadBookmarks = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchBookmarks({
        page,
        limit: BOOKMARKS_PER_PAGE,
        q: debouncedQuery,
      });
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
      setHasMore(Boolean(data.has_more));
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "Gagal memuat daftar Profil Tersimpan."));
    } finally {
      setIsLoading(false);
    }
  }, [page, debouncedQuery]);

  useEffect(() => {
    void loadBookmarks();
  }, [loadBookmarks]);

  const handleQuickRemove = async (item: BookmarkItemResponse) => {
    setDeletingId(item.target_user_id);
    try {
      await deleteBookmark(item.target_user_id);
      toast.success(`${item.nama} dihapus dari Profil Tersimpan.`);
      onBookmarkMutated?.(item.target_user_id, false, null);
      await loadBookmarks();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal menghapus bookmark."));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-border-subtle shadow-sm">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex-shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 font-heading">
              Profil Tersimpan ({total})
            </h2>
            <p className="text-xs text-slate-600 font-body">
              Daftar ini bersifat privat dan hanya dapat dilihat oleh Anda. Tidak ada notifikasi yang dikirim saat Anda menyimpan kandidat.
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-72 flex-shrink-0">
          <label htmlFor="saved-bookmarks-search" className="sr-only">
            Cari kandidat tersimpan atau catatan pribadi
          </label>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="saved-bookmarks-search"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari nama, keahlian, atau catatan..."
            className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Hapus kata kunci tersimpan"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 rounded-2xl bg-white border border-border-subtle p-5 animate-pulse space-y-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-200" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-28 bg-slate-200 rounded" />
                  <div className="h-3 w-36 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="h-10 bg-slate-100 rounded-xl" />
              <div className="h-8 bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      ) : errorMsg ? (
        <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-3">
          <p className="text-sm font-medium text-rose-800">{errorMsg}</p>
          <button
            type="button"
            onClick={() => void loadBookmarks()}
            className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-xl transition-colors"
          >
            Coba Lagi
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title={
            debouncedQuery
              ? "Tidak Ada Profil Tersimpan yang Cocok"
              : "Belum Ada Profil Tersimpan"
          }
          description={
            debouncedQuery
              ? `Tidak ditemukan profil tersimpan atau catatan yang memuat "${debouncedQuery}".`
              : "Simpan profil mahasiswa potensial dari tab Mahasiswa, rekomendasi AI, atau halaman profil untuk dibandingkan secara privat."
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => {
              const skills = item.skills ?? [];
              const canOpenDm =
                item.can_message &&
                item.message_mode !== "unavailable" &&
                item.message_mode !== "forbidden";

              return (
                <article
                  key={item.target_user_id}
                  className="bg-white rounded-2xl border border-border-subtle p-5 shadow-sm flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-200 text-primary font-bold text-sm flex items-center justify-center flex-shrink-0">
                          {getInitials(item.nama)}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/profile/${item.target_user_id}`}
                            className="text-sm font-bold text-slate-900 hover:text-primary font-heading block truncate"
                          >
                            {item.nama}
                          </Link>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                            <GraduationCap className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                            <span className="truncate">
                              {item.jurusan || "Program Studi belum diisi"}
                              {item.angkatan ? ` · Angkatan ${item.angkatan}` : ""}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleQuickRemove(item)}
                        disabled={deletingId === item.target_user_id}
                        aria-label={`Hapus ${item.nama} dari tersimpan`}
                        title="Hapus dari Profil Tersimpan"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {item.bio && (
                      <p className="text-xs text-slate-600 font-body line-clamp-2 leading-relaxed">
                        {item.bio}
                      </p>
                    )}

                    {skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {skills.slice(0, 5).map((s) => (
                          <span
                            key={s.skill_id}
                            className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-100"
                          >
                            {s.nama}
                          </span>
                        ))}
                        {skills.length > 5 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                            +{skills.length - 5}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-slate-700">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-bold text-amber-800">
                          Catatan Pribadi
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingItem(item)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{item.catatan ? "Edit" : "Tambah"}</span>
                        </button>
                      </div>
                      {item.catatan ? (
                        <p className="text-slate-700 leading-relaxed break-words">
                          {item.catatan}
                        </p>
                      ) : (
                        <p className="text-slate-500 italic">
                          Belum ada catatan pribadi.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <Link
                      href={`/profile/${item.target_user_id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <span>Lihat Profil</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>

                    {canOpenDm ? (
                      <button
                        type="button"
                        onClick={() =>
                          setDmTarget({
                            userId: item.target_user_id,
                            nama: item.nama,
                            jurusan: item.jurusan,
                            messageMode: item.message_mode,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-primary hover:bg-primary-hover transition-colors shadow-sm"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Kirim Pesan</span>
                      </button>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                        {item.message_mode === "request_waiting"
                          ? "Menunggu respons pesan"
                          : "Pesan tidak tersedia"}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {(page > 1 || hasMore) && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Sebelumnya</span>
              </button>
              <span className="text-xs text-slate-600 font-medium">
                Halaman {page}
              </span>
              <button
                type="button"
                disabled={!hasMore}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </>
      )}

      {editingItem && (
        <BookmarkNoteModal
          isOpen={true}
          onClose={() => setEditingItem(null)}
          targetUserId={editingItem.target_user_id}
          targetNama={editingItem.nama}
          targetJurusan={editingItem.jurusan}
          initialBookmarked={true}
          initialNote={editingItem.catatan}
          onSaved={(status) => {
            onBookmarkMutated?.(
              status.target_user_id,
              status.is_bookmarked,
              status.catatan ?? null
            );
            void loadBookmarks();
          }}
        />
      )}

      {dmTarget && (
        <CollaborationDmModal
          isOpen={true}
          onClose={() => setDmTarget(null)}
          recipient={{
            userId: dmTarget.userId,
            nama: dmTarget.nama,
            jurusan: dmTarget.jurusan,
            messageMode: dmTarget.messageMode,
          }}
        />
      )}
    </div>
  );
}
