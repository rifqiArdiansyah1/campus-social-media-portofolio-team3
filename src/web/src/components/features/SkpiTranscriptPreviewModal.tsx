"use client";

import React, { useEffect, useState } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  AlertCircle,
  Award,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import {
  downloadSkpiTranscriptPdf,
  fetchSkpiTranscriptPreview,
} from "@/lib/skpiTranscriptHelpers";
import { getApiErrorMessage } from "@/lib/utils";
import type { SkpiTranscriptPreviewResponse } from "@/types/api";

export interface SkpiTranscriptPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: number;
  studentNamaHint?: string | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  skpi: "SKPI Resmi",
  sertifikat: "Sertifikat",
  artikel_ilmiah: "Artikel Ilmiah",
  proyek: "Proyek",
};

export function SkpiTranscriptPreviewModal({
  isOpen,
  onClose,
  userId,
  studentNamaHint,
}: SkpiTranscriptPreviewModalProps) {
  const toast = useToast();
  const [preview, setPreview] = useState<SkpiTranscriptPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setDownloadError(null);
    setCopiedCode(false);

    fetchSkpiTranscriptPreview(userId)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            getApiErrorMessage(err, "Gagal memuat pratinjau transkrip SKPI resmi.")
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, userId]);

  const handleCopyCode = async () => {
    const code = preview?.verification_code;
    if (!code) return;
    try {
      await navigator.clipboard?.writeText(code);
      setCopiedCode(true);
      toast.success("Kode verifikasi SKPI disalin.");
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error("Tidak dapat menyalin kode ke clipboard.");
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const filename = await downloadSkpiTranscriptPdf(userId);
      toast.success(`Transkrip SKPI diunduh (${filename}).`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal mengunduh dokumen PDF resmi.";
      setDownloadError(message);
      toast.error(message);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSafeClose = () => {
    if (!isDownloading) {
      onClose();
    }
  };

  const canDownload = Boolean(
    preview?.can_download_pdf && (preview?.total_terverifikasi ?? 0) > 0
  );

  return (
    <Dialog open={isOpen} onClose={handleSafeClose} className="relative z-[70]">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" aria-hidden="true" />
      <div className="fixed inset-0 z-10 w-screen overflow-y-auto flex items-center justify-center p-4">
        <DialogPanel className="w-full max-w-2xl bg-white rounded-2xl border border-border-subtle shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
          <div className="px-6 py-4 border-b border-border-subtle flex items-center justify-between bg-slate-50/80">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center flex-shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle
                  id="skpi-preview-title"
                  className="text-base font-bold text-slate-900 font-heading truncate"
                >
                  Pratinjau Transkrip SKPI Resmi
                </DialogTitle>
                <p className="text-xs text-slate-500 truncate">
                  {preview?.student?.nama || studentNamaHint || "Mahasiswa CampusFolio"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSafeClose}
              disabled={isDownloading}
              aria-label="Tutup pratinjau transkrip SKPI"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs font-medium">Memuat pratinjau transkrip resmi...</p>
            </div>
          ) : loadError || !preview ? (
            <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2 text-center">
              <AlertCircle className="w-6 h-6 mx-auto text-rose-600" />
              <p className="text-sm font-semibold">{loadError || "Pratinjau tidak tersedia."}</p>
            </div>
          ) : (
            <>
              {/* Identitas & Rekap Poin */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <p className="text-sm font-bold text-slate-900">{preview.student.nama}</p>
                  <p className="text-xs text-slate-600">
                    {preview.student.jurusan || "Program Studi belum tercatat"}
                    {preview.student.angkatan ? ` · Angkatan ${preview.student.angkatan}` : ""}
                  </p>
                  {preview.student.nim && (
                    <p className="text-[11px] font-mono text-slate-600">
                      NIM: {preview.student.nim}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col justify-center">
                  <span className="text-[11px] font-semibold text-emerald-800">
                    Total Poin SKPI Sah
                  </span>
                  <span className="text-2xl font-extrabold text-emerald-900 font-heading">
                    {preview.total_poin}
                  </span>
                  <span className="text-[11px] text-emerald-700">
                    {preview.total_terverifikasi} dokumen terverifikasi
                  </span>
                </div>
              </div>

              {/* Kode Verifikasi Teks (Tanpa QR) */}
              {preview.verification_code && (
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                      <ShieldCheck className="w-4 h-4 text-primary" />
                      <span>Kode Verifikasi Transkrip</span>
                    </div>
                    <p className="font-mono text-sm font-bold text-slate-900 break-all">
                      {preview.verification_code}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Bagikan kode teks ini kepada peninjau internal yang masuk ke CampusFolio untuk verifikasi keabsahan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-semibold text-primary hover:bg-indigo-50 transition-colors flex-shrink-0"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? "Tersalin" : "Salin Kode"}</span>
                  </button>
                </div>
              )}

              {/* Peringatan bila 0 dokumen terverifikasi / tidak dapat diunduh */}
              {(!canDownload || preview.disabled_reason) && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {preview.disabled_reason ||
                      "Belum ada dokumen portofolio terverifikasi sehingga transkrip PDF resmi belum dapat diterbitkan."}
                  </p>
                </div>
              )}

              {/* Daftar Dokumen Terverifikasi */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Daftar Capaian Terverifikasi ({preview.items?.length ?? 0})
                </h3>
                {(preview.items?.length ?? 0) === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4 text-center border border-dashed border-slate-200 rounded-xl">
                    Belum ada capaian berstatus Terverifikasi Resmi.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {(preview.items ?? []).map((item) => (
                      <div
                        key={item.portfolio_id}
                        className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {CATEGORY_LABELS[item.kategori] || item.kategori}
                            </span>
                            {item.nomor_dokumen_masked && (
                              <span className="text-[11px] font-mono text-slate-500">
                                {item.nomor_dokumen_masked}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.judul}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {item.penerbit || "Penerbit internal"}
                            {item.verifier_nama ? ` · Diverifikasi ${item.verifier_nama}` : ""}
                          </p>
                        </div>

                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex-shrink-0">
                          <Award className="w-3.5 h-3.5" />
                          <span>+{item.poin_skpi}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {downloadError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{downloadError}</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-border-subtle bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleSafeClose}
            disabled={isDownloading}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
          >
            Tutup
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={!canDownload || isLoading || isDownloading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl shadow-sm transition-colors disabled:opacity-50"
          >
            {isDownloading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{isDownloading ? "Mengunduh PDF..." : "Unduh Dokumen PDF Resmi"}</span>
          </button>
        </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
