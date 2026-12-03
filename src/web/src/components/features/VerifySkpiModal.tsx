"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  SearchCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import { verifySkpiCode } from "@/lib/skpiTranscriptHelpers";
import { getApiErrorMessage } from "@/lib/utils";
import type { SkpiTranscriptVerifyResponse } from "@/types/api";

export interface VerifySkpiModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
}

export function VerifySkpiModal({
  isOpen,
  onClose,
  initialCode = "",
}: VerifySkpiModalProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<SkpiTranscriptVerifyResponse | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCodeInput(initialCode);
    setErrorMsg(null);
    setResult(null);
  }, [isOpen, initialCode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isVerifying) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isVerifying, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.trim();
    if (!cleaned) {
      setErrorMsg("Masukkan kode verifikasi transkrip SKPI terlebih dahulu.");
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const data = await verifySkpiCode(cleaned);
      setResult(data);
    } catch (err) {
      setErrorMsg(
        getApiErrorMessage(err, "Kode verifikasi tidak ditemukan atau tidak valid.")
      );
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      role="presentation"
      onClick={() => {
        if (!isVerifying) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="verify-skpi-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-2xl border border-border-subtle shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="px-6 py-4 border-b border-border-subtle flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-primary border border-indigo-200 flex items-center justify-center">
              <SearchCheck className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="verify-skpi-title"
                className="text-sm font-bold text-slate-900 font-heading"
              >
                Verifikasi Kode Transkrip SKPI
              </h2>
              <p className="text-xs text-slate-500">
                Periksa keaslian transkrip resmi pengguna CampusFolio yang sudah masuk.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isVerifying}
            aria-label="Tutup modal verifikasi SKPI"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="verify-skpi-code-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Kode Verifikasi Transkrip (Teks)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="verify-skpi-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Contoh: CF-SKPI-2026-000123"
                disabled={isVerifying}
                className="flex-1 px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
              <button
                type="submit"
                disabled={isVerifying}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl shadow-sm transition-colors disabled:opacity-50"
              >
                {isVerifying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>Verifikasi</span>
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Catatan privasi: NIM mahasiswa hanya ditampilkan bagi pemilik akun atau staf akademik terkait.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {result && (
            <div
              className={`p-4 rounded-xl border space-y-2.5 ${
                result.is_valid
                  ? "bg-emerald-50/70 border-emerald-200 text-slate-800"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              <div className="flex items-center gap-2">
                {result.is_valid ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-700 flex-shrink-0" />
                )}
                <div>
                  <p className="text-xs font-bold">
                    {result.is_valid
                      ? "Transkrip SKPI Sah & Terverifikasi"
                      : "Kode Transkrip Tidak Valid"}
                  </p>
                  <p className="text-[11px] font-mono text-slate-600">
                    {result.verification_code}
                  </p>
                </div>
              </div>

              {result.is_valid && (
                <div className="pt-2 border-t border-emerald-200/80 space-y-1 text-xs">
                  <p>
                    <span className="font-semibold">Nama Mahasiswa:</span> {result.student_nama}
                  </p>
                  <p>
                    <span className="font-semibold">Program Studi:</span>{" "}
                    {result.student_jurusan || "-"}
                    {result.student_angkatan ? ` · Angkatan ${result.student_angkatan}` : ""}
                  </p>
                  {result.student_nim ? (
                    <p className="font-mono">
                      <span className="font-semibold font-sans">NIM:</span> {result.student_nim}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-600 italic">
                      NIM disembunyikan untuk privasi (hanya terlihat oleh pemilik akun atau staf berwenang).
                    </p>
                  )}
                  <p>
                    <span className="font-semibold">Capaian Sah:</span> {result.total_poin} Poin SKPI (
                    {result.total_terverifikasi} dokumen terverifikasi)
                  </p>
                  {result.issuer_role_label && (
                    <p className="text-[11px] text-slate-600">
                      Diterbitkan melalui sistem CampusFolio ({result.issuer_role_label})
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
