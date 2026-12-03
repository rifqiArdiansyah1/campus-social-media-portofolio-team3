"use client";

import React from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  History,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { PortfolioStatusBadge } from "@/components/common/PortfolioStatusBadge";

export interface PortfolioQueueItem {
  portfolio_id: number;
  user_id: number;
  judul: string;
  deskripsi?: string | null;
  kategori: string;
  nomor_dokumen?: string | null;
  penerbit?: string | null;
  tanggal_terbit?: string | null;
  file_url?: string | null;
  has_file: boolean;
  status_verifikasi: "draft" | "menunggu_review" | "terverifikasi" | "ditolak";
  catatan_verifikasi?: string | null;
  submitted_at?: string | null;
  verified_at?: string | null;
  created_at: string;
  author_nama: string;
  author_nim?: string | null;
  author_jurusan?: string | null;
  author_avatar_url?: string | null;
  is_duplicate_dokumen: boolean;
  skills: Array<{ skill_id: number; nama: string; kategori: string }>;
}

export interface DuplicateMatchItem {
  portfolio_id: number;
  judul: string;
  nomor_dokumen?: string | null;
  penerbit?: string | null;
  kategori: string;
  status_verifikasi: string;
  tanggal_terbit?: string | null;
  created_at: string;
  author_nama: string;
  author_nim?: string | null;
  author_jurusan?: string | null;
}

export interface DuplicateCheckResult {
  is_duplicate: boolean;
  duplicate_count: number;
  matches_same_department: DuplicateMatchItem[];
  has_cross_department_matches: boolean;
  cross_department_count: number;
  cross_department_message?: string | null;
  is_coauthor_doi: boolean;
  notice?: string | null;
}

export interface SkpiReviewTabProps {
  portfolioTab: "antrean" | "riwayat";
  onPortfolioTabChange: (tab: "antrean" | "riwayat") => void;
  portfolioList: PortfolioQueueItem[];
  isLoading: boolean;
  targetJurusan: string | null;
  onExportCsv: () => void;
  onSelectPortfolioItem: (item: PortfolioQueueItem) => void;
  onOpenStudentSkpiPdf?: (userId: number, authorNama: string) => void;
  // Modal state & handlers
  selectedPortfolio: PortfolioQueueItem | null;
  portfolioFileUrl: string | null;
  isLoadingDoc: boolean;
  duplicateCheck: DuplicateCheckResult | null;
  isLoadingDupCheck: boolean;
  portfolioActionType: "terverifikasi" | "ditolak" | "revoke" | null;
  verificationNote: string;
  isSubmittingReview: boolean;
  reviewError: string | null;
  onCloseSelectedPortfolio: () => void;
  onSetPortfolioActionType: (action: "terverifikasi" | "ditolak" | "revoke" | null) => void;
  onSetVerificationNote: (note: string) => void;
  onSubmitPortfolioReview: (e: React.FormEvent) => void;
}

export function SkpiReviewTab({
  portfolioTab,
  onPortfolioTabChange,
  portfolioList,
  isLoading,
  targetJurusan,
  onExportCsv,
  onSelectPortfolioItem,
  onOpenStudentSkpiPdf,
  selectedPortfolio,
  portfolioFileUrl,
  isLoadingDoc,
  duplicateCheck,
  isLoadingDupCheck,
  portfolioActionType,
  verificationNote,
  isSubmittingReview,
  reviewError,
  onCloseSelectedPortfolio,
  onSetPortfolioActionType,
  onSetVerificationNote,
  onSubmitPortfolioReview,
}: SkpiReviewTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white rounded-2xl border border-border-subtle shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPortfolioTabChange("antrean")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 ${
              portfolioTab === "antrean"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Antrean Verifikasi</span>
          </button>

          <button
            type="button"
            onClick={() => onPortfolioTabChange("riwayat")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 ${
              portfolioTab === "riwayat"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat Putusan</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {targetJurusan && (
            <span className="text-xs px-2.5 py-1 rounded-lg bg-indigo-50 text-primary font-semibold border border-indigo-100">
              Prodi: {targetJurusan}
            </span>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors shadow-xs"
            title="Unduh Rekapitulasi CSV (Formula-Injection Safe)"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Ekspor CSV</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
          <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500">Memuat berkas portofolio SKPI...</p>
        </div>
      ) : portfolioList.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-border-subtle shadow-xs">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-900 font-heading">
            {portfolioTab === "antrean" ? "Antrean Tinjauan Kosong" : "Belum Ada Riwayat"}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            {portfolioTab === "antrean"
              ? "Seluruh berkas capaian SKPI mahasiswa program studi ini telah diverifikasi."
              : "Belum ada berkas portofolio yang diproses pada kategori riwayat ini."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {portfolioList.map((item) => (
            <div
              key={item.portfolio_id}
              className="p-5 rounded-2xl bg-white border border-border-subtle shadow-xs space-y-3.5 hover:border-slate-300 transition-colors flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center font-bold text-xs text-slate-700">
                      {item.author_nama.slice(0, 2)}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 font-heading">
                        {item.author_nama}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.author_nim || "NIM Tidak Tercatat"} •{" "}
                        {item.author_jurusan || targetJurusan || "Program Studi"}
                      </p>
                    </div>
                  </div>

                  <PortfolioStatusBadge status={item.status_verifikasi} />
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-primary border border-indigo-100">
                      {item.kategori.replace(/_/g, " ")}
                    </span>
                    {item.nomor_dokumen && (
                      <span className="text-[11px] font-mono text-slate-500">
                        No: {item.nomor_dokumen}
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 font-heading line-clamp-2">
                    {item.judul}
                  </h4>
                  {item.deskripsi && (
                    <p className="text-xs text-slate-600 line-clamp-2 mt-1">{item.deskripsi}</p>
                  )}
                </div>

                <div className="text-[11px] text-slate-500 space-y-0.5 pt-1">
                  {item.penerbit && (
                    <p>
                      Penerbit: <span className="text-slate-700 font-medium">{item.penerbit}</span>
                    </p>
                  )}
                  {item.tanggal_terbit && (
                    <p>
                      Tanggal Rilis:{" "}
                      {new Date(item.tanggal_terbit).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  Diajukan:{" "}
                  {new Date(item.submitted_at || item.created_at).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>

                <button
                  type="button"
                  onClick={() => onSelectPortfolioItem(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary/90 shadow-xs transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Periksa Dokumen</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedPortfolio && (
        <Dialog
          open={!!selectedPortfolio}
          onClose={() => !isSubmittingReview && onCloseSelectedPortfolio()}
          className="relative z-50"
        >
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" />
          <div className="fixed inset-0 z-10 w-screen overflow-y-auto p-4 sm:p-6 flex items-center justify-center">
            <DialogPanel className="w-full max-w-4xl rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
              <div className="flex items-start justify-between pb-4 border-b border-slate-100 flex-shrink-0">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-primary border border-indigo-100">
                      {selectedPortfolio.kategori.replace(/_/g, " ")}
                    </span>
                    <PortfolioStatusBadge status={selectedPortfolio.status_verifikasi} />
                  </div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 font-heading">
                    {selectedPortfolio.judul}
                  </DialogTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pengunggah:{" "}
                    <span className="font-semibold text-slate-700">
                      {selectedPortfolio.author_nama}
                    </span>{" "}
                    (NIM: {selectedPortfolio.author_nim || "-"}) •{" "}
                    {selectedPortfolio.author_jurusan || "Program Studi"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onCloseSelectedPortfolio}
                  disabled={isSubmittingReview}
                  aria-label="Tutup modal dokumen"
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-4 py-4 pr-1 flex-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Nomor Dokumen</span>
                    <span className="font-semibold text-slate-800 font-mono">
                      {selectedPortfolio.nomor_dokumen || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Institusi Penerbit</span>
                    <span className="font-semibold text-slate-800">
                      {selectedPortfolio.penerbit || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Tanggal Terbit</span>
                    <span className="font-semibold text-slate-800">
                      {selectedPortfolio.tanggal_terbit || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Pengajuan</span>
                    <span className="font-semibold text-slate-800">
                      {new Date(
                        selectedPortfolio.submitted_at || selectedPortfolio.created_at
                      ).toLocaleDateString("id-ID")}
                    </span>
                  </div>
                </div>

                {isLoadingDupCheck ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    <span>
                      Memeriksa kemiripan dan integritas berkas di pangkalan data universitas...
                    </span>
                  </div>
                ) : duplicateCheck && duplicateCheck.is_duplicate ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-2">
                    <div className="flex items-center gap-2 font-bold text-amber-950">
                      <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                      <span>Peringatan Orisinalitas Dokumen: Terdeteksi Kemiripan Berkas</span>
                    </div>

                    {duplicateCheck.matches_same_department.length > 0 && (
                      <div className="space-y-1 pl-6">
                        <p className="font-semibold">Kecocokan pada program studi Anda:</p>
                        <ul className="list-disc space-y-1">
                          {duplicateCheck.matches_same_department.map((m) => (
                            <li key={m.portfolio_id} className="text-[11px]">
                              <span className="font-semibold">{m.judul}</span> oleh {m.author_nama}{" "}
                              (NIM: {m.author_nim}) — Status: {m.status_verifikasi}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {duplicateCheck.has_cross_department_matches && (
                      <p className="pl-6 text-[11px] leading-relaxed italic text-amber-900">
                        {duplicateCheck.cross_department_message}
                      </p>
                    )}

                    {duplicateCheck.is_coauthor_doi && (
                      <p className="pl-6 text-[11px] leading-relaxed text-indigo-900 bg-indigo-50/50 p-2 rounded-lg border border-indigo-200">
                        ℹ️ {duplicateCheck.notice}
                      </p>
                    )}
                  </div>
                ) : null}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <FileCheck className="w-4 h-4 text-primary" />
                      <span>Pratinjau Berkas Bukti Resmi</span>
                    </span>

                    {portfolioFileUrl && (
                      <a
                        href={portfolioFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <span>Buka di Tab Baru</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  <div className="w-full h-80 sm:h-96 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center relative">
                    {isLoadingDoc ? (
                      <div className="text-center text-xs text-slate-500">
                        <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-2" />
                        <span>Mengambil berkas bukti terenkripsi...</span>
                      </div>
                    ) : portfolioFileUrl ? (
                      portfolioFileUrl.includes(".pdf") ? (
                        <iframe
                          src={portfolioFileUrl}
                          className="w-full h-full"
                          title="Dokumen Bukti PDF"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={portfolioFileUrl}
                          alt="Dokumen Bukti"
                          className="max-h-full max-w-full object-contain mx-auto"
                        />
                      )
                    ) : (
                      <div className="text-center text-xs text-slate-400 p-4">
                        <FileText className="w-8 h-8 mx-auto mb-1 text-slate-300" />
                        <span>Mahasiswa belum mengunggah dokumen bukti terlampir.</span>
                      </div>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={onSubmitPortfolioReview}
                  className="space-y-3 pt-2 border-t border-slate-100"
                >
                  {reviewError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                      {reviewError}
                    </div>
                  )}

                  {portfolioActionType && (
                    <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <label
                        htmlFor="verification-note"
                        className="block text-xs font-bold text-slate-800"
                      >
                        Catatan Sidang / Alasan Keputusan ({portfolioActionType}){" "}
                        {(portfolioActionType === "ditolak" ||
                          portfolioActionType === "revoke") && (
                          <span className="text-rose-500">* (Min 5 Karakter)</span>
                        )}
                      </label>
                      <textarea
                        id="verification-note"
                        rows={2}
                        value={verificationNote}
                        onChange={(e) => onSetVerificationNote(e.target.value)}
                        placeholder={
                          portfolioActionType === "terverifikasi"
                            ? "Catatan opsional (e.g. Dokumen terverifikasi sesuai standar lomba nasional)."
                            : "Wajib: Jelaskan alasan penolakan atau pencabutan status SKPI..."
                        }
                        className="w-full text-xs p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary bg-white"
                      />

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onSetPortfolioActionType(null)}
                          disabled={isSubmittingReview}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200"
                        >
                          Batal Aksi
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingReview}
                          className={`px-4 py-1.5 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 shadow-xs ${
                            portfolioActionType === "terverifikasi"
                              ? "bg-emerald-600 hover:bg-emerald-700"
                              : "bg-rose-600 hover:bg-rose-700"
                          }`}
                        >
                          {isSubmittingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Konfirmasi Putusan</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {!portfolioActionType && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      {selectedPortfolio.status_verifikasi === "menunggu_review" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSetPortfolioActionType("terverifikasi");
                              onSetVerificationNote("Disetujui oleh verifikator prodi.");
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Verifikasi & Terbitkan SKPI</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onSetPortfolioActionType("ditolak");
                              onSetVerificationNote("");
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Tolak dengan Catatan</span>
                          </button>
                        </div>
                      )}

                      {selectedPortfolio.status_verifikasi === "terverifikasi" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSetPortfolioActionType("revoke");
                              onSetVerificationNote("");
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-rose-300 text-rose-700 hover:bg-rose-50 transition-colors shadow-xs"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>Koreksi Putusan / Revoke</span>
                          </button>
                        </div>
                      )}

                      {selectedPortfolio.status_verifikasi === "ditolak" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSetPortfolioActionType("terverifikasi");
                              onSetVerificationNote(
                                "Disetujui kembali setelah verifikasi berkas susulan."
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Setujui Ulang</span>
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2 ml-auto">
                        {onOpenStudentSkpiPdf && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenStudentSkpiPdf(
                                selectedPortfolio.user_id,
                                selectedPortfolio.author_nama
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-primary border border-indigo-200 transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Unduh PDF SKPI</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onCloseSelectedPortfolio}
                          className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Tutup
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              </div>
            </DialogPanel>
          </div>
        </Dialog>
      )}
    </div>
  );
}
