"use client";

import React, { useEffect, useState } from "react";
import { Bookmark, Lock, Loader2, Trash2, X } from "lucide-react";
import { useToast } from "@/context/ToastContext";
import {
  deleteBookmark,
  MAX_BOOKMARK_NOTE_LENGTH,
  upsertBookmark,
  validateBookmarkNote,
} from "@/lib/bookmarkHelpers";
import { getApiErrorMessage } from "@/lib/utils";
import type { BookmarkStatusResponse } from "@/types/api";

export interface BookmarkNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUserId: number;
  targetNama: string;
  targetJurusan?: string | null;
  initialBookmarked: boolean;
  initialNote?: string | null;
  onSaved?: (status: BookmarkStatusResponse) => void;
}

export function BookmarkNoteModal({
  isOpen,
  onClose,
  targetUserId,
  targetNama,
  targetJurusan,
  initialBookmarked,
  initialNote,
  onSaved,
}: BookmarkNoteModalProps) {
  const toast = useToast();
  const [note, setNote] = useState(initialNote ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNote(initialNote ?? "");
    setErrorMsg(null);
  }, [isOpen, targetUserId, initialNote]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const trimmedLength = note.trim().length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateBookmarkNote(note);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const status = await upsertBookmark(targetUserId, note);
      toast.success(
        initialBookmarked
          ? "Catatan bookmark berhasil diperbarui."
          : `${targetNama} disimpan ke Profil Tersimpan.`
      );
      onSaved?.(status);
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(err, "Gagal menyimpan bookmark.");
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const status = await deleteBookmark(targetUserId);
      toast.success(`${targetNama} dihapus dari Profil Tersimpan.`);
      onSaved?.(status);
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(err, "Gagal menghapus bookmark.");
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      role="presentation"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bookmark-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-2xl border border-border-subtle shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center flex-shrink-0">
              <Bookmark className="w-4 h-4 fill-current" />
            </div>
            <div className="min-w-0">
              <h2
                id="bookmark-modal-title"
                className="text-sm font-bold text-slate-900 font-heading truncate"
              >
                {initialBookmarked ? "Edit Bookmark Kolaborator" : "Simpan Profil Kolaborator"}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {targetNama}
                {targetJurusan ? ` · ${targetJurusan}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup modal bookmark"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
            <Lock className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Bookmark dan catatan ini <strong>100% privat</strong>. Mahasiswa terkait tidak menerima notifikasi apa pun.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="bookmark-note-input"
                className="text-xs font-semibold text-slate-700"
              >
                Catatan Pribadi (Opsional)
              </label>
              <span
                className={`text-[11px] font-medium ${
                  trimmedLength >= MAX_BOOKMARK_NOTE_LENGTH
                    ? "text-rose-700"
                    : "text-slate-500"
                }`}
              >
                {trimmedLength}/{MAX_BOOKMARK_NOTE_LENGTH}
              </span>
            </div>
            <textarea
              id="bookmark-note-input"
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              maxLength={MAX_BOOKMARK_NOTE_LENGTH}
              rows={3}
              disabled={isSubmitting}
              placeholder="Contoh: Cocok untuk role backend AI di GEMASTIK..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-700 font-medium bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {initialBookmarked ? (
              <button
                type="button"
                onClick={handleRemove}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Bookmark</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors disabled:opacity-50"
              >
                Batal
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl shadow-sm transition-colors disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              <span>{initialBookmarked ? "Simpan Perubahan" : "Simpan Profil"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
