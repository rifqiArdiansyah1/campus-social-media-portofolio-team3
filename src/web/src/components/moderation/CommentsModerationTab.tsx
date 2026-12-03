"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Flag,
  Loader2,
  MessageSquareText,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import type { StaffModerationAction } from "@/components/features/StaffDecisionModal";
import type { CommentModerationQueueItemResponse } from "@/types/api";

export interface CommentsModerationTabProps {
  comments: CommentModerationQueueItemResponse[];
  isLoading: boolean;
  onOpenDecision: (
    comment: CommentModerationQueueItemResponse,
    action: StaffModerationAction
  ) => void;
}

export function CommentsModerationTab({
  comments,
  isLoading,
  onOpenDecision,
}: CommentsModerationTabProps) {
  if (isLoading) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
        <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500">Memuat antrean moderasi komentar AI-2...</p>
      </div>
    );
  }

  if (comments.length === 0) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900 font-heading">
          Antrean Komentar Bersih
        </h3>
        <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
          Tidak ada komentar yang ditandai oleh AI-2 atau laporan berulang saat ini.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {comments.map((item) => {
        const isReadOnlyCrossProdi = item.can_decide === false;
        const confidencePct =
          typeof item.confidence === "number"
            ? `${Math.round(item.confidence * 100)}%`
            : null;

        return (
          <article
            key={item.comment_id}
            className={`p-5 rounded-2xl bg-white border shadow-xs space-y-3.5 transition-colors ${
              isReadOnlyCrossProdi
                ? "border-amber-200 bg-amber-50/15"
                : "border-border-subtle hover:border-slate-300"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="p-1.5 rounded-lg bg-indigo-50 text-primary">
                  <MessageSquareText className="w-4 h-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900 font-heading">
                      Komentar #{item.comment_id}
                    </span>
                    <span className="text-xs text-slate-500">
                      • Post #{item.post_id}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      {item.author_name}
                    </span>
                    {item.author_jurusan && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {item.author_jurusan}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {new Date(item.created_at).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {isReadOnlyCrossProdi && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                    <Eye className="w-3 h-3" />
                    <span>Read-Only Lintas Prodi</span>
                  </span>
                )}
                <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 capitalize">
                  {item.status.replace(/_/g, " ")}
                </span>
              </div>
            </div>

            {isReadOnlyCrossProdi && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Komentar ini ditulis oleh mahasiswa program studi berbeda dan diteruskan untuk keputusan oleh{" "}
                  <strong>
                    {item.forwarded_to_department
                      ? `Kaprodi ${item.forwarded_to_department}`
                      : "Kaprodi/Admin berwenang"}
                  </strong>
                  . Anda dapat memantau antrean ini secara read-only karena berada di atas postingan prodi Anda.
                </p>
              </div>
            )}

            {(item.label_ai || item.penjelasan_ai || item.jumlah_laporan_aktif > 0) && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-bold text-indigo-800">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span>Hasil Deteksi AI-2</span>
                  </span>
                  {item.label_ai && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-900 font-semibold text-[11px]">
                      {item.label_ai}
                      {confidencePct ? ` (${confidencePct})` : ""}
                    </span>
                  )}
                  {item.kategori_ai && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 font-medium text-[11px]">
                      {item.kategori_ai}
                    </span>
                  )}
                  {item.jumlah_laporan_aktif > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[11px]">
                      <Flag className="w-3 h-3" />
                      <span>{item.jumlah_laporan_aktif} Laporan Aktif</span>
                    </span>
                  )}
                </div>
                {item.penjelasan_ai && (
                  <p className="text-slate-600 leading-relaxed">{item.penjelasan_ai}</p>
                )}
              </div>
            )}

            <div className="space-y-2">
              {item.post_excerpt && (
                <p className="text-[11px] text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
                  <span className="font-semibold text-slate-700">Postingan Induk:</span>{" "}
                  {item.post_excerpt}
                </p>
              )}
              {item.parent_comment_excerpt && (
                <p className="text-[11px] text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
                  <span className="font-semibold text-slate-700">Membalas Komentar:</span>{" "}
                  {item.parent_comment_excerpt}
                </p>
              )}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                {item.isi}
              </div>
            </div>

            {!isReadOnlyCrossProdi && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onOpenDecision(item, "setujui")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Setujui Komentar</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDecision(item, "minta_revisi")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-colors"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Minta Revisi</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDecision(item, "tolak")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-300 text-rose-700 hover:bg-rose-50 transition-colors"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Tolak</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDecision(item, "hapus_konten")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Komentar</span>
                </button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
