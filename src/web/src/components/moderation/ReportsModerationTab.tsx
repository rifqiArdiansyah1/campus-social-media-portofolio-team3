"use client";

import React from "react";
import Image from "next/image";
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Filter,
  Flag,
  Loader2,
  Lock,
  MessageCircleWarning,
  MessageSquareText,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import type {
  ReportedCommentBrief,
  ReportedMessageBrief,
} from "@/types/api";

export interface ReportedPostAuthor {
  user_id: number;
  nama: string;
  nim?: string | null;
  jurusan?: string | null;
  avatar_url?: string | null;
}

export interface ReportedPostBrief {
  post_id: number;
  isi: string;
  gambar_url?: string | null;
  status: string;
  created_at: string;
  author: ReportedPostAuthor;
}

export type ReportResolutionAction =
  | "postingan_dihapus"
  | "komentar_dihapus"
  | "pesan_dihapus"
  | "sedang_investigasi"
  | "peringatan"
  | "laporan_ditolak";

export interface ReportItem {
  report_id: number;
  target_type?: "post" | "comment" | "message";
  post_id?: number | null;
  comment_id?: number | null;
  message_id?: number | null;
  pelapor_id: number;
  pelapor_nama?: string | null;
  post_isi_snippet?: string | null;
  content_snapshot?: string | null;
  alasan: string;
  kategori_laporan: string;
  status: string;
  ditinjau_oleh?: number | null;
  tindakan_diambil?: string | null;
  catatan_tinjauan?: string | null;
  forwarded_to_department?: string | null;
  forwarding_note?: string | null;
  created_at: string;
  resolved_at?: string | null;
  post?: ReportedPostBrief | null;
  reported_comment?: ReportedCommentBrief | null;
  reported_message?: ReportedMessageBrief | null;
}

const REPORT_FILTER_CATEGORIES = [
  { id: "all", label: "Semua Kategori" },
  { id: "konten_tidak_pantas", label: "Konten Tidak Pantas" },
  { id: "spam", label: "Spam & Penipuan" },
  { id: "pelecehan", label: "Pelecehan / Kebencian" },
  { id: "misinformasi", label: "Misinformasi" },
  { id: "plagiarisme", label: "Plagiarisme" },
  { id: "lainnya", label: "Lainnya" },
];

export interface ReportsModerationTabProps {
  reports: ReportItem[];
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  statusFilter: string;
  categoryFilter: string;
  onStatusFilterChange: (status: string) => void;
  onCategoryFilterChange: (category: string) => void;
  onOpenTakedown: (report: ReportItem) => void;
  onReportAction: (
    reportId: number,
    status: "diproses" | "selesai" | "diabaikan",
    tindakan: ReportResolutionAction
  ) => void;
  onLoadMore: () => void;
}

export function ReportsModerationTab({
  reports,
  isLoading,
  isLoadingMore,
  hasMore,
  statusFilter,
  categoryFilter,
  onStatusFilterChange,
  onCategoryFilterChange,
  onOpenTakedown,
  onReportAction,
  onLoadMore,
}: ReportsModerationTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white rounded-2xl border border-border-subtle shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" /> Status:
          </span>
          {["baru", "diproses", "selesai", "diabaikan"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onStatusFilterChange(st)}
              className={`px-3 py-1 rounded-lg text-xs font-bold capitalize transition-colors ${
                statusFilter === st
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="report-cat-select" className="text-xs font-medium text-slate-500">
            Kategori:
          </label>
          <select
            id="report-cat-select"
            value={categoryFilter}
            onChange={(e) => onCategoryFilterChange(e.target.value)}
            className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {REPORT_FILTER_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
          <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500">Memuat laporan sivitas...</p>
        </div>
      ) : reports.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-900 font-heading">Tidak Ada Laporan</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            Tidak ditemukan laporan dengan filter status & kategori saat ini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => {
            const targetType = report.target_type ?? "post";
            const isTakedown =
              report.post?.status === "dihapus" ||
              report.reported_comment?.status === "dihapus" ||
              report.tindakan_diambil === "postingan_dihapus" ||
              report.tindakan_diambil === "komentar_dihapus" ||
              report.tindakan_diambil === "pesan_dihapus";
            const targetHeaderLabel =
              targetType === "comment"
                ? `• Komentar #${report.comment_id ?? "-"}`
                : targetType === "message"
                ? `• Pesan DM #${report.message_id ?? "-"}`
                : `• Post #${report.post_id ?? "-"}`;

            return (
              <div
                key={report.report_id}
                className="p-5 rounded-2xl bg-white border border-border-subtle shadow-xs space-y-4 hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="p-1.5 rounded-lg bg-rose-50 text-rose-600">
                      {targetType === "message" ? (
                        <MessageCircleWarning className="w-4 h-4" />
                      ) : targetType === "comment" ? (
                        <MessageSquareText className="w-4 h-4" />
                      ) : (
                        <Flag className="w-4 h-4" />
                      )}
                    </span>
                    <div>
                      <span className="text-sm font-bold text-slate-900 font-heading">
                        Laporan #{report.report_id}
                      </span>
                      <span className="text-xs text-slate-500 ml-2">{targetHeaderLabel}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-800">
                      {targetType === "comment"
                        ? "Komentar"
                        : targetType === "message"
                        ? "Pesan DM"
                        : "Postingan"}
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 capitalize">
                      {report.kategori_laporan.replace(/_/g, " ")}
                    </span>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                        report.status === "baru"
                          ? "bg-rose-100 text-rose-800"
                          : report.status === "diproses"
                          ? "bg-amber-100 text-amber-800"
                          : report.status === "selesai"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {report.status}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 text-xs border border-slate-200/60 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-slate-700">
                      Pelapor: <span>{report.pelapor_nama || "Sivitas Terproteksi"}</span>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(report.created_at).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-slate-700 font-medium">Alasan Laporan:</p>
                  <p className="text-slate-600 text-xs leading-relaxed italic">
                    &quot;{report.alasan}&quot;
                  </p>
                  {report.forwarded_to_department && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 mt-1 inline-flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>
                        Terkait prodi berbeda · Diteruskan ke {report.forwarded_to_department}
                        {report.forwarding_note ? ` (${report.forwarding_note})` : ""}
                      </span>
                    </p>
                  )}
                </div>

                {targetType === "message" ? (
                  <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                        <Lock className="w-4 h-4 text-primary" />
                        <span>Privasi Audit DM (Konteks Laporan)</span>
                      </div>
                      {report.reported_message?.conversation_id && (
                        <span className="text-[11px] font-mono text-slate-600">
                          Percakapan #{report.reported_message.conversation_id}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-indigo-900 bg-white/80 border border-indigo-100 rounded-lg px-3 py-2 leading-relaxed">
                      {report.reported_message?.privacy_notice ||
                        "Saat melapor pesan DM, hingga 2 pesan di sekitarnya ikut dilampirkan ke staf kampus sebagai bukti audit."}
                    </p>

                    {report.reported_message?.context_messages &&
                    report.reported_message.context_messages.length > 0 ? (
                      <div className="space-y-2">
                        {report.reported_message.context_messages.slice(0, 3).map((ctx) => (
                          <div
                            key={ctx.message_id}
                            className={`p-3 rounded-xl border text-xs ${
                              ctx.is_reported_target
                                ? "bg-rose-50 border-rose-300 text-slate-900"
                                : "bg-white border-slate-200 text-slate-700"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-bold">
                                {ctx.sender_nama}
                                {ctx.is_reported_target && (
                                  <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">
                                    Pesan Dilaporkan
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(ctx.created_at).toLocaleTimeString("id-ID", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                            <p className="whitespace-pre-line leading-relaxed">{ctx.isi}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-800">
                        <p className="font-semibold mb-1">
                          {report.reported_message?.sender?.nama || "Pengirim Pesan"}:
                        </p>
                        <p className="whitespace-pre-line">
                          {report.reported_message?.isi ||
                            report.content_snapshot ||
                            "Cuplikan pesan tidak tersedia."}
                        </p>
                      </div>
                    )}
                  </div>
                ) : targetType === "comment" ? (
                  report.tindakan_diambil === "komentar_dihapus" ||
                  report.reported_comment?.status === "dihapus" ? (
                    <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/60 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-rose-800 font-bold text-xs">
                          <AlertOctagon className="w-4 h-4 text-rose-600" />
                          <span>Komentar Telah Dihapus oleh Staf</span>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                          Status: dihapus
                        </span>
                      </div>
                      {(report.reported_comment?.isi || report.content_snapshot) && (
                        <p className="text-xs text-slate-600 italic">
                          &quot;{report.reported_comment?.isi || report.content_snapshot}&quot;
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {report.reported_comment?.author?.nama || "Penulis Komentar"}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {report.reported_comment?.author?.jurusan || "Sivitas Kampus"}
                            {report.post_id ? ` · Pada Post #${report.post_id}` : ""}
                          </p>
                        </div>
                        {report.reported_comment?.status && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            Status Komentar: {report.reported_comment.status}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                        {report.reported_comment?.isi ||
                          report.content_snapshot ||
                          report.post_isi_snippet ||
                          "Konten komentar tidak tersedia."}
                      </p>
                    </div>
                  )
                ) : report.post?.status === "dihapus" ||
                  report.tindakan_diambil === "postingan_dihapus" ? (
                  <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/60 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-rose-800 font-bold text-xs">
                        <AlertOctagon className="w-4 h-4 text-rose-600 flex-shrink-0" />
                        <span>Konten Postingan Telah Di-takedown</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-100 text-rose-800 self-start sm:self-auto">
                        Status Post: dihapus
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      Konten postingan ini telah di-takedown oleh tim moderasi kampus dan disembunyikan secara permanen dari linimasa publik. Berkas media terkait telah dicabut dari penyimpanan.
                    </p>

                    {report.catatan_tinjauan && (
                      <div className="p-2.5 rounded-lg bg-white/80 border border-rose-100 text-xs text-slate-700">
                        <span className="font-semibold text-slate-800">Catatan Tindakan: </span>
                        <span className="italic">{report.catatan_tinjauan}</span>
                      </div>
                    )}

                    <details className="text-[11px] text-slate-500 cursor-pointer pt-1">
                      <summary className="hover:text-slate-800 font-medium select-none">
                        Lihat kutipan teks terarsip
                      </summary>
                      <div className="mt-2 p-2.5 rounded-lg bg-white border border-slate-200 text-slate-600 italic">
                        &quot;
                        {report.post?.isi || report.post_isi_snippet || "Kutipan tidak tersedia."}
                        &quot;
                      </div>
                    </details>
                  </div>
                ) : report.post ? (
                  <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-xs text-slate-700">
                          {report.post.author?.nama?.slice(0, 2) || "M"}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {report.post.author?.nama}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {report.post.author?.nim || "-"} •{" "}
                            {report.post.author?.jurusan || "Program Studi"}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                          report.post.status === "tayang"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        Status Post: {report.post.status}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                      {report.post.isi}
                    </p>

                    {report.post.gambar_url && (
                      <div className="relative w-full max-w-sm h-36 rounded-lg overflow-hidden border border-slate-100 bg-slate-50">
                        <Image
                          src={report.post.gambar_url}
                          alt="Foto lampiran postingan"
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  (report.post_isi_snippet || report.content_snapshot) && (
                    <div className="p-3 rounded-lg border border-slate-100 bg-slate-50 text-xs text-slate-600 italic">
                      Kutipan: &quot;{report.post_isi_snippet || report.content_snapshot}&quot;
                    </div>
                  )
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  {report.status !== "selesai" && !isTakedown && (
                    targetType === "post" ? (
                      <button
                        type="button"
                        onClick={() => onOpenTakedown(report)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors"
                      >
                        <AlertOctagon className="w-3.5 h-3.5" />
                        <span>Tinjau & Takedown</span>
                      </button>
                    ) : targetType === "comment" ? (
                      <button
                        type="button"
                        onClick={() =>
                          onReportAction(report.report_id, "selesai", "komentar_dihapus")
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Komentar Dilaporkan</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onReportAction(report.report_id, "selesai", "pesan_dihapus")
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Pesan DM</span>
                      </button>
                    )
                  )}

                  {isTakedown && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-rose-50 border border-rose-200 text-rose-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-rose-600" />
                      <span>
                        {targetType === "comment"
                          ? "Komentar Sudah Dihapus"
                          : targetType === "message"
                          ? "Pesan DM Sudah Dihapus"
                          : "Konten Sudah Di-takedown"}
                      </span>
                    </span>
                  )}

                  {report.status === "baru" && !isTakedown && (
                    <button
                      type="button"
                      onClick={() =>
                        onReportAction(report.report_id, "diproses", "sedang_investigasi")
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Tandai Diproses</span>
                    </button>
                  )}

                  {report.status !== "selesai" && !isTakedown && targetType !== "post" && (
                    <button
                      type="button"
                      onClick={() =>
                        onReportAction(report.report_id, "selesai", "peringatan")
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 text-amber-800 hover:bg-amber-50 transition-colors"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Beri Peringatan</span>
                    </button>
                  )}

                  {report.status !== "diabaikan" &&
                    report.status !== "selesai" &&
                    !isTakedown && (
                      <button
                        type="button"
                        onClick={() =>
                          onReportAction(report.report_id, "diabaikan", "laporan_ditolak")
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors ml-auto"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Abaikan Laporan</span>
                      </button>
                    )}
                </div>
              </div>
            );
          })}

          {hasMore && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore}
                className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-2 shadow-xs"
              >
                {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Muat Laporan Lainnya</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
