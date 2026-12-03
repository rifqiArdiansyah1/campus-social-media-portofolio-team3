"use client";

import React, { useEffect, useState } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { AlertOctagon, CheckCircle2, Loader2, ShieldAlert, X } from "lucide-react";
import { getApiErrorMessage } from "@/lib/utils";

export type StaffModerationAction =
  | "setujui"
  | "tolak"
  | "minta_revisi"
  | "hapus_konten";

export interface StaffDecisionModalProps {
  isOpen: boolean;
  action: StaffModerationAction | null;
  title?: string;
  targetLabel?: string;
  targetExcerpt?: string | null;
  defaultNote?: string;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (note: string) => Promise<void>;
}

const DEFAULT_APPROVAL_NOTE =
  "Konten telah ditinjau dan dinyatakan memenuhi pedoman komunitas kampus.";

export function StaffDecisionModal({
  isOpen,
  action,
  title,
  targetLabel,
  targetExcerpt,
  defaultNote,
  submitLabel = "Simpan Keputusan",
  onClose,
  onSubmit,
}: StaffDecisionModalProps) {
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && action) {
      setNote(
        defaultNote !== undefined
          ? defaultNote
          : action === "setujui"
          ? DEFAULT_APPROVAL_NOTE
          : ""
      );
      setError(null);
    }
  }, [isOpen, action, defaultNote]);

  if (!action) return null;

  const isApprove = action === "setujui";
  const resolvedTitle = title || `Konfirmasi Keputusan: ${action}`;

  const handleClose = () => {
    if (!isSubmitting) {
      setError(null);
      onClose();
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!isApprove && trimmed.length < 5) {
      setError("Catatan pertimbangan minimal 5 karakter untuk keputusan ini.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      await onSubmit(trimmed);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Gagal menyimpan keputusan moderasi."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={handleClose} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" aria-hidden="true" />
      <div className="fixed inset-0 z-10 w-screen overflow-y-auto p-4 sm:p-6 flex items-center justify-center">
        <DialogPanel className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-200">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              {isApprove ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              ) : action === "hapus_konten" ? (
                <ShieldAlert className="w-5 h-5 text-rose-600 flex-shrink-0" />
              ) : (
                <AlertOctagon className="w-5 h-5 text-amber-600 flex-shrink-0" />
              )}
              <DialogTitle className="text-base font-bold text-slate-900 font-heading">
                {resolvedTitle}
              </DialogTitle>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              aria-label="Tutup dialog keputusan"
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {(targetLabel || targetExcerpt) && (
            <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1 text-xs">
              {targetLabel && <p className="font-semibold text-slate-800">{targetLabel}</p>}
              {targetExcerpt && (
                <p className="text-slate-600 line-clamp-3 leading-relaxed">{targetExcerpt}</p>
              )}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="decision-note" className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Pertimbangan{" "}
                {!isApprove && <span className="text-rose-600">* (Min 5 Karakter)</span>}
              </label>
              <textarea
                id="decision-note"
                rows={3}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setError(null);
                }}
                placeholder="Tuliskan catatan akademik atau alasan tindakan..."
                className="w-full text-xs p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary/90 flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{submitLabel}</span>
              </button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
