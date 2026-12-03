"use client";

import React from "react";
import Image from "next/image";
import {
  AlertOctagon,
  CheckCircle2,
  Flag,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";

export interface ModerationQueueItem {
  post_id: number;
  user_id: number;
  author_name: string;
  author_jurusan?: string | null;
  isi: string;
  gambar_url?: string | null;
  tipe: string;
  status: string;
  created_at: string;
  label_ai?: string | null;
  kategori_ai?: string | null;
  confidence?: number | null;
  penjelasan_ai?: string | null;
  jumlah_laporan_aktif: number;
  kategori_laporan: string[];
}

export interface PostsModerationTabProps {
  queue: ModerationQueueItem[];
  isLoading: boolean;
  onOpenDecision: (
    post: ModerationQueueItem,
    action: "setujui" | "tolak" | "minta_revisi" | "hapus_konten"
  ) => void;
}

export function PostsModerationTab({
  queue,
  isLoading,
  onOpenDecision,
}: PostsModerationTabProps) {
  if (isLoading) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
        <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500">Memuat antrean moderasi AI...</p>
      </div>
    );
  }

  if (queue.length === 0) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900 font-heading">Antrean Triage Bersih</h3>
        <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
          Seluruh postingan mahasiswa yang ditandai oleh AI telah ditinjau tuntas.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {queue.map((item) => (
        <div
          key={item.post_id}
          className="p-5 rounded-2xl bg-white border border-border-subtle shadow-xs space-y-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-xs uppercase">
                {item.author_name.slice(0, 2)}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900 font-heading">
                    {item.author_name}
                  </h4>
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                    Post #{item.post_id}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {item.author_jurusan || "Program Studi Mahasiswa"} •{" "}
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

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  Saran AI:{" "}
                  {item.label_ai === "berpotensi_melanggar"
                    ? "Berpotensi Melanggar"
                    : "Perlu Review"}{" "}
                  ({Math.round((item.confidence ?? 0.8) * 100)}%)
                </span>
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed font-body">
              {item.isi}
            </p>

            {item.gambar_url && (
              <div className="relative w-full max-w-md h-48 rounded-xl overflow-hidden border border-slate-100 bg-slate-50 mt-2">
                <Image
                  src={item.gambar_url}
                  alt="Lampiran postingan"
                  fill
                  className="object-cover"
                  unoptimized
                />
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs space-y-1">
            <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>Penjelasan Analisis Model AI:</span>
            </div>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              {item.penjelasan_ai ||
                "Konten terdeteksi memerlukan verifikasi manusia berdasarkan analisis etika kampus."}
            </p>
            {item.jumlah_laporan_aktif > 0 && (
              <div className="pt-1 flex items-center gap-1 text-rose-700 font-medium text-[11px]">
                <Flag className="w-3 h-3" />
                <span>{item.jumlah_laporan_aktif} Laporan Aktif</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onOpenDecision(item, "setujui")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Setujui Tayang</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDecision(item, "minta_revisi")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Minta Perbaikan</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDecision(item, "tolak")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Tolak</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDecision(item, "hapus_konten")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 text-rose-700 hover:bg-rose-50 transition-colors ml-auto"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>Takedown Postingan</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
