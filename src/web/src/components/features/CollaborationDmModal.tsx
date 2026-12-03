"use client";

import React, { useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { QueryClientContext } from "@tanstack/react-query";
import {
  AlertCircle,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/utils";
import { SOCIAL_QUERY_KEYS } from "@/lib/socialSync";
import { useToast } from "@/context/ToastContext";
import type {
  CollaborationMessageMode,
  ConversationDirectStartResponse,
} from "@/types/api";

export interface CollaborationDmTarget {
  userId: number;
  nama: string;
  jurusan?: string | null;
  messageMode?: CollaborationMessageMode;
  contextType?: "post" | "portfolio";
  contextRefId?: number;
  contextTitle?: string;
  initialDraft?: string;
}

export interface CollaborationDmModalProps {
  isOpen: boolean;
  recipient: CollaborationDmTarget | null;
  onClose: () => void;
  onSuccess?: (conversationId: number) => void;
}

const QUICK_PILLS = [
  "Halo, saya tertarik mengajak kolaborasi di proyek tim kami.",
  "Hai! Keahlian kita saling melengkapi — mau diskusi lebih lanjut?",
  "Apakah Anda sedang mencari rekan untuk lomba atau proyek kampus?",
];

export function CollaborationDmModal({
  isOpen,
  recipient,
  onClose,
  onSuccess,
}: CollaborationDmModalProps) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useContext(QueryClientContext);

  const [message, setMessage] = useState("");
  const [attachContext, setAttachContext] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && recipient) {
      setMessage(
        recipient.initialDraft ||
          `Halo ${recipient.nama}, saya melihat profil Anda di CampusFolio dan tertarik berdiskusi tentang peluang kolaborasi proyek.`
      );
      setAttachContext(Boolean(recipient.contextType && recipient.contextRefId));
      setErrorMsg(null);
    }
  }, [isOpen, recipient]);

  if (!recipient) return null;

  const trimmed = message.trim();
  const isOverLimit = message.length > 500;
  const isBlockedOrWaiting =
    recipient.messageMode === "unavailable" ||
    recipient.messageMode === "forbidden" ||
    recipient.messageMode === "request_waiting";

  const handleClose = () => {
    if (!isSubmitting) {
      onClose();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBlockedOrWaiting || !trimmed || isOverLimit || isSubmitting) return;

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      const payload: Record<string, unknown> = {
        recipient_id: recipient.userId,
        isi: trimmed,
      };
      if (attachContext && recipient.contextType && recipient.contextRefId) {
        payload.context_type = recipient.contextType;
        payload.context_ref_id = recipient.contextRefId;
      }

      const res = await apiClient.post<ConversationDirectStartResponse>(
        "/conversations/direct",
        payload
      );

      await queryClient?.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });

      const convId = res.data.conversation.conversation_id;
      toast.success(
        res.data.conversation.status === "permintaan"
          ? "Permintaan kolaborasi terkirim! Menunggu konfirmasi penerima."
          : "Pesan kolaborasi terkirim."
      );

      onClose();
      if (onSuccess) {
        onSuccess(convId);
      } else {
        router.push(`/messages?conversationId=${convId}`);
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "Gagal mengirim pesan kolaborasi."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={handleClose} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" aria-hidden="true" />
      <div className="fixed inset-0 z-10 w-screen overflow-y-auto p-4 sm:p-6 flex items-center justify-center">
        <DialogPanel className="w-full max-w-lg rounded-3xl bg-white p-6 border border-border-subtle shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="font-bold text-sm text-slate-900 font-heading">
                  Ajak Kolaborasi via Pesan
                </DialogTitle>
                <p className="text-[11px] text-slate-500">
                  Kirim pesan pembuka langsung ke ruang percakapan
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              aria-label="Tutup modal pesan kolaborasi"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200/70 rounded-2xl space-y-1">
            <p className="text-xs font-bold text-slate-900 font-heading">{recipient.nama}</p>
            <p className="text-[11px] text-slate-500 font-body">
              {recipient.jurusan || "Mahasiswa Kampus"}
            </p>
          </div>

          {recipient.contextType && recipient.contextRefId && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-indigo-100 bg-indigo-50/40 cursor-pointer">
              <input
                type="checkbox"
                checked={attachContext}
                onChange={(e) => setAttachContext(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-primary focus:ring-primary"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-800 block">
                  Sertakan konteks {recipient.contextType === "post" ? "postingan" : "portofolio"}
                </span>
                {recipient.contextTitle && (
                  <span className="text-[11px] text-slate-600 line-clamp-1">
                    {recipient.contextTitle}
                  </span>
                )}
              </div>
            </label>
          )}

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            <span>
              <strong>Aturan Hybrid DM:</strong> Bila belum berteman, Anda dapat mengirim 1 pesan
              pembuka hingga penerima menyetujui percakapan.
            </span>
          </div>

          {recipient.messageMode === "request_waiting" && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>
                Anda sudah mengirim permintaan kolaborasi yang sedang menunggu respons penerima.
              </span>
            </div>
          )}

          {recipient.messageMode === "unavailable" && (
            <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
              <span>Pengguna ini tidak dapat dikirimi pesan saat ini.</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PILLS.map((pill, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isBlockedOrWaiting || isSubmitting}
                  onClick={() => setMessage(pill)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-primary text-[11px] font-medium transition disabled:opacity-50"
                >
                  <Sparkles className="w-3 h-3" />
                  <span className="truncate max-w-[200px]">{pill}</span>
                </button>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="collab-dm-textarea" className="text-xs font-semibold text-slate-700">
                  Pesan Pembuka <span className="text-rose-500">*</span>
                </label>
                <span
                  className={`text-[10px] font-mono ${
                    isOverLimit ? "text-rose-600 font-bold" : "text-slate-400"
                  }`}
                >
                  {message.length}/500
                </span>
              </div>
              <textarea
                id="collab-dm-textarea"
                rows={4}
                value={message}
                disabled={isBlockedOrWaiting || isSubmitting}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Tuliskan ajakan kolaborasi yang spesifik..."
                className="w-full text-xs text-slate-800 bg-white border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary leading-relaxed disabled:bg-slate-50"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isBlockedOrWaiting || !trimmed || isOverLimit || isSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white font-semibold text-xs hover:bg-primary/90 transition shadow-xs disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Kirim Pesan Kolaborasi</span>
              </button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
