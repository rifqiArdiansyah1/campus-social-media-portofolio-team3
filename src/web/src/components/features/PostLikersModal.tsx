"use client";

import React from "react";
import Link from "next/link";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Heart, Loader2, X } from "lucide-react";
import { apiClient } from "@/lib/api";
import { getInitials } from "@/lib/utils";
import { getPageHasMoreNextParam } from "@/lib/pagination";
import { SOCIAL_QUERY_KEYS } from "@/lib/socialSync";
import type { PostLikerListResponse } from "@/types/api";

export interface PostLikersModalProps {
  isOpen: boolean;
  postId: number | null;
  onClose: () => void;
}

export function PostLikersModal({ isOpen, postId, onClose }: PostLikersModalProps) {
  const likersQuery = useInfiniteQuery<PostLikerListResponse>({
    queryKey: SOCIAL_QUERY_KEYS.LIKES(postId ?? undefined),
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<PostLikerListResponse>(`/posts/${postId}/likes`, {
        params: { page: pageParam ?? 1, limit: 20 },
      });
      return res.data;
    },
    enabled: Boolean(isOpen && postId),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => getPageHasMoreNextParam(lastPage),
  });

  const items = likersQuery.data?.pages.flatMap((p) => p.items ?? []) ?? [];
  const totalLikes = likersQuery.data?.pages?.[0]?.total ?? items.length;

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" aria-hidden="true" />
      <div className="fixed inset-0 z-10 w-screen overflow-y-auto p-4 sm:p-6 flex items-center justify-center">
        <DialogPanel className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-accent-coral-accessible flex items-center justify-center">
                <Heart className="w-4 h-4 fill-current" />
              </div>
              <div>
                <DialogTitle className="text-sm font-bold text-slate-900 font-heading">
                  Disukai Oleh ({totalLikes})
                </DialogTitle>
                <p className="text-[11px] text-slate-500">Sivitas kampus yang memberi apresiasi</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup daftar penyuka"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {likersQuery.isLoading ? (
              <div className="py-8 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-2" />
                <p className="text-xs text-slate-500">Memuat daftar penyuka...</p>
              </div>
            ) : items.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Belum ada apresiasi pada postingan ini.
              </p>
            ) : (
              items.map((liker) => (
                <Link
                  key={liker.user_id}
                  href={`/profile/${liker.user_id}`}
                  onClick={onClose}
                  className="py-2.5 px-1 flex items-center justify-between gap-3 hover:bg-slate-50 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-primary font-bold text-xs flex items-center justify-center flex-shrink-0">
                      {getInitials(liker.nama)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate font-heading">
                        {liker.nama}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {liker.jurusan || (liker.role === "admin" ? "Administrator" : "Mahasiswa")}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 capitalize flex-shrink-0">
                    {liker.role}
                  </span>
                </Link>
              ))
            )}
          </div>

          {likersQuery.hasNextPage && (
            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                disabled={likersQuery.isFetchingNextPage}
                onClick={() => void likersQuery.fetchNextPage()}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1.5"
              >
                {likersQuery.isFetchingNextPage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Muat lainnya</span>
              </button>
            </div>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
}
