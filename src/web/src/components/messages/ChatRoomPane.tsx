"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import {
  ArrowLeft,
  Ban,
  Briefcase,
  Check,
  CheckCheck,
  ExternalLink,
  Flag,
  Loader2,
  MoreVertical,
  Paperclip,
  RotateCcw,
  Send,
  ShieldAlert,
  User as UserIcon,
} from "lucide-react";
import { getInitials } from "@/lib/utils";
import {
  generateClientMessageId,
  LocalChatMessage,
  sortMessagesChronological,
} from "@/lib/dmHelpers";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ReportPostModal } from "@/components/features/ReportPostModal";
import type { ConversationSummaryResponse } from "@/types/api";

export interface ChatRoomPaneProps {
  conversation: ConversationSummaryResponse | null;
  messages: LocalChatMessage[];
  isLoading: boolean;
  isFetchingOlder: boolean;
  hasOlderMessages: boolean;
  isAcceptingOrDeclining: boolean;
  onBackMobile?: () => void;
  onLoadOlder: () => void;
  onSendMessage: (isi: string, clientMessageId: string) => Promise<void>;
  onRetryMessage: (message: LocalChatMessage) => Promise<void>;
  onAcceptRequest: () => Promise<void>;
  onDeclineRequest: () => Promise<void>;
  onBlockPartner: (partnerUserId: number) => Promise<void>;
}

export function ChatRoomPane({
  conversation,
  messages,
  isLoading,
  isFetchingOlder,
  hasOlderMessages,
  isAcceptingOrDeclining,
  onBackMobile,
  onLoadOlder,
  onSendMessage,
  onRetryMessage,
  onAcceptRequest,
  onDeclineRequest,
  onBlockPartner,
}: ChatRoomPaneProps) {
  const [draft, setDraft] = useState("");
  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    messageId: number;
    authorName: string;
    snippet: string;
  } | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const prevConvIdRef = useRef<number | null>(null);
  const prevCountRef = useRef<number>(0);

  const orderedMessages = useMemo(() => sortMessagesChronological(messages), [messages]);

  // Kelola fokus tanpa menggulir window utama & scroll internal pada log pesan
  useEffect(() => {
    const convId = conversation?.conversation_id ?? null;
    if (convId && prevConvIdRef.current !== convId) {
      prevConvIdRef.current = convId;
      prevCountRef.current = 0;
      headingRef.current?.focus({ preventScroll: true });
    } else if (!convId) {
      prevConvIdRef.current = null;
      prevCountRef.current = 0;
    }
  }, [conversation?.conversation_id]);

  useEffect(() => {
    if (orderedMessages.length > prevCountRef.current && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
    prevCountRef.current = orderedMessages.length;
  }, [orderedMessages.length]);

  if (!conversation) {
    return (
      <section
        aria-label="Ruang percakapan"
        className="h-full min-h-[420px] bg-white rounded-2xl border border-border-subtle shadow-sm flex flex-col items-center justify-center p-8 text-center space-y-2"
      >
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-primary flex items-center justify-center font-bold">
          CF
        </div>
        <h2 className="text-sm font-bold text-slate-900 font-heading">
          Pilih Percakapan Kolaborasi
        </h2>
        <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
          Pilih salah satu obrolan di sebelah kiri untuk melihat riwayat pesan atau mengirim
          pesan kolaborasi.
        </p>
      </section>
    );
  }

  const latestPartnerReportable = [...orderedMessages]
    .reverse()
    .find((m) => !m.is_mine && m.can_report && !m.is_deleted && m.message_id > 0);

  const isPendingRecipientRequest =
    conversation.status === "permintaan" &&
    (conversation.can_accept_request || conversation.can_decline_request);

  const composerDisabled = !conversation.can_send || conversation.is_read_only;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || composerDisabled || trimmed.length > 2000) return;

    const clientId = generateClientMessageId();
    setDraft("");
    await onSendMessage(trimmed, clientId);
  };

  return (
    <section
      aria-label={`Ruang percakapan dengan ${conversation.participant.nama}`}
      className="flex flex-col h-full min-h-[540px] max-h-[78vh] bg-white rounded-2xl border border-border-subtle shadow-sm overflow-hidden"
    >
      {/* Room Header */}
      <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-3 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Kembali ke daftar percakapan"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-200 text-primary font-bold text-xs flex items-center justify-center flex-shrink-0">
            {getInitials(conversation.participant.nama)}
          </div>

          <div className="min-w-0">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-sm font-bold text-slate-900 font-heading truncate focus:outline-none"
            >
              {conversation.participant.nama}
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {conversation.participant.jurusan || "Mahasiswa CampusFolio"}
              {conversation.participant.angkatan
                ? ` • Angkatan '${String(conversation.participant.angkatan).slice(-2)}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {conversation.context && (
            conversation.context.is_unavailable ? (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[11px] font-medium">
                Konten rujukan tidak tersedia
              </span>
            ) : (
              <Link
                href={
                  conversation.context.context_type === "post"
                    ? `/posts/${conversation.context.context_ref_id}`
                    : "/portfolio"
                }
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-primary text-[11px] font-semibold hover:bg-indigo-100 max-w-[200px]"
              >
                <Briefcase className="w-3 h-3 flex-shrink-0" />
                <span className="truncate">{conversation.context.title}</span>
              </Link>
            )
          )}

          <Menu as="div" className="relative">
            <MenuButton
              aria-label="Opsi percakapan"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <MoreVertical className="w-4 h-4" />
            </MenuButton>
            <MenuItems
              transition
              className="absolute right-0 mt-1 w-52 rounded-xl bg-white shadow-lg border border-border-subtle py-1 z-20 text-xs font-medium focus:outline-none"
            >
              <MenuItem>
                {({ focus }) => (
                  <Link
                    href={`/profile/${conversation.participant.user_id}`}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-slate-700 ${
                      focus ? "bg-slate-50" : ""
                    }`}
                  >
                    <UserIcon className="w-4 h-4 text-slate-500" />
                    <span>Lihat Profil</span>
                  </Link>
                )}
              </MenuItem>

              {conversation.can_report_conversation && latestPartnerReportable && (
                <MenuItem>
                  {({ focus }) => (
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          messageId: latestPartnerReportable.message_id,
                          authorName: conversation.participant.nama,
                          snippet: latestPartnerReportable.isi,
                        })
                      }
                      className={`w-full flex items-center gap-2 px-3 py-2 text-slate-700 text-left ${
                        focus ? "bg-slate-50" : ""
                      }`}
                    >
                      <Flag className="w-4 h-4 text-rose-500" />
                      <span>Laporkan Percakapan</span>
                    </button>
                  )}
                </MenuItem>
              )}

              {conversation.can_block && (
                <MenuItem>
                  {({ focus }) => (
                    <button
                      type="button"
                      onClick={() => setBlockDialogOpen(true)}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-rose-700 text-left ${
                        focus ? "bg-rose-50" : ""
                      }`}
                    >
                      <Ban className="w-4 h-4 text-rose-600" />
                      <span>Blokir Pengguna</span>
                    </button>
                  )}
                </MenuItem>
              )}
            </MenuItems>
          </Menu>
        </div>
      </div>

      {/* Request Action Banner (Recipient View) */}
      {isPendingRecipientRequest && !conversation.is_read_only && (
        <div className="p-3.5 bg-indigo-50/70 border-b border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <p className="font-bold text-slate-900">Permintaan Kolaborasi Terbuka</p>
            <p className="text-[11px] text-slate-600">
              {conversation.participant.nama} ingin berdiskusi dengan Anda. Terima untuk mulai
              berbalas pesan.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {conversation.can_decline_request && (
              <button
                type="button"
                disabled={isAcceptingOrDeclining}
                onClick={() => void onDeclineRequest()}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
              >
                Tolak & Arsipkan
              </button>
            )}
            {conversation.can_accept_request && (
              <button
                type="button"
                disabled={isAcceptingOrDeclining}
                onClick={() => void onAcceptRequest()}
                className="px-3.5 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary/90 shadow-xs disabled:opacity-50"
              >
                Terima & Balas
              </button>
            )}
          </div>
        </div>
      )}

      {/* Read-Only Banner (ONLY rendered when server sets is_read_only === true) */}
      {conversation.is_read_only && (
        <div
          role="status"
          className="p-3 bg-slate-100 border-b border-slate-200 text-xs text-slate-700 flex items-center gap-2"
        >
          <ShieldAlert className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <span>
            {conversation.read_only_message ||
              "Percakapan ini berada dalam mode baca-saja."}
          </span>
        </div>
      )}

      {/* Messages Log Container */}
      <div
        ref={logContainerRef}
        role="log"
        aria-live="polite"
        aria-label="Riwayat pesan percakapan"
        className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface-canvas/40"
      >
        {hasOlderMessages && (
          <div className="text-center pb-2">
            <button
              type="button"
              disabled={isFetchingOlder}
              onClick={onLoadOlder}
              className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              {isFetchingOlder && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>Muat pesan lebih lama</span>
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="py-12 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-2" />
            <p className="text-xs text-slate-500">Memuat riwayat pesan...</p>
          </div>
        ) : orderedMessages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Belum ada pesan di ruang percakapan ini.
          </div>
        ) : (
          orderedMessages.map((msg) => {
            const isMine = msg.is_mine;
            const isReadByPartner =
              isMine &&
              msg.message_id > 0 &&
              (conversation.partner_last_read_message_id ?? 0) >= msg.message_id;

            return (
              <div
                key={msg.message_id > 0 ? `msg-${msg.message_id}` : `cm-${msg.client_message_id}`}
                className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
              >
                <div className="flex items-end gap-1.5 max-w-[82%]">
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.is_deleted
                        ? "bg-slate-100 text-slate-500 italic border border-slate-200"
                        : isMine
                        ? "bg-primary text-white rounded-br-sm"
                        : "bg-white text-slate-800 border border-border-subtle rounded-bl-sm shadow-xs"
                    }`}
                  >
                    <p>{msg.is_deleted ? msg.deleted_reason_label || msg.isi : msg.isi}</p>

                    {msg.attachment && !msg.is_deleted && (
                      <div className="mt-2 pt-2 border-t border-white/20 text-[11px]">
                        {msg.attachment.is_unavailable ? (
                          <span className="opacity-75 italic">Lampiran tidak tersedia</span>
                        ) : (
                          <Link
                            href={
                              msg.attachment.attachment_type === "post"
                                ? `/posts/${msg.attachment.attachment_id}`
                                : "/portfolio"
                            }
                            className={`inline-flex items-center gap-1 underline ${
                              isMine ? "text-indigo-100" : "text-primary"
                            }`}
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>{msg.attachment.title || "Lihat Lampiran"}</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  {!isMine && msg.can_report && !msg.is_deleted && msg.message_id > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          messageId: msg.message_id,
                          authorName: conversation.participant.nama,
                          snippet: msg.isi,
                        })
                      }
                      aria-label={`Laporkan pesan dari ${conversation.participant.nama}`}
                      title="Laporkan Pesan"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors flex-shrink-0"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Metadata & Delivery / Retry Controls */}
                <div className="flex items-center gap-1.5 mt-1 px-1 text-[10px] text-slate-400">
                  {msg.localStatus === "sending" ? (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      <span>Mengirim...</span>
                    </span>
                  ) : msg.localStatus === "failed" ? (
                    <button
                      type="button"
                      onClick={() => void onRetryMessage(msg)}
                      className="inline-flex items-center gap-1 text-rose-600 font-semibold hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Gagal dikirim • Klik untuk kirim ulang</span>
                    </button>
                  ) : (
                    <>
                      <span>
                        {new Date(msg.created_at).toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {isMine &&
                        (isReadByPartner ? (
                          <span className="inline-flex items-center gap-0.5 text-primary font-medium">
                            <CheckCheck className="w-3 h-3" />
                            <span>Dibaca</span>
                          </span>
                        ) : (
                          <Check className="w-3 h-3 text-slate-400" />
                        ))}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-border-subtle bg-white flex items-end gap-2"
      >
        <label htmlFor="chat-message-input" className="sr-only">
          Tulis pesan kolaborasi
        </label>
        <textarea
          id="chat-message-input"
          rows={1}
          value={draft}
          disabled={composerDisabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit(e);
            }
          }}
          placeholder={
            conversation.is_read_only
              ? "Percakapan mode baca-saja"
              : !conversation.can_send
              ? "Menunggu penerima menyetujui permintaan kolaborasi..."
              : "Tulis pesan kolaborasi (Enter untuk kirim)..."
          }
          className="flex-1 resize-none rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-slate-50 disabled:text-slate-400"
        />
        <button
          type="submit"
          disabled={composerDisabled || !draft.trim() || draft.length > 2000}
          aria-label="Kirim pesan"
          className="px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary/90 transition shadow-xs disabled:opacity-50 inline-flex items-center gap-1.5 flex-shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Kirim</span>
        </button>
      </form>

      {/* Modals */}
      <ConfirmDialog
        isOpen={blockDialogOpen}
        onClose={() => setBlockDialogOpen(false)}
        onConfirm={() => {
          setBlockDialogOpen(false);
          void onBlockPartner(conversation.participant.user_id);
        }}
        title={`Blokir ${conversation.participant.nama}?`}
        description="Setelah diblokir, Anda berdua tidak dapat mengirim pesan baru, dan interaksi sosial lain akan disembunyikan."
        confirmText="Blokir"
        variant="danger"
      />

      {reportTarget && (
        <ReportPostModal
          isOpen={true}
          targetType="message"
          targetId={reportTarget.messageId}
          targetAuthorName={reportTarget.authorName}
          targetSnippet={reportTarget.snippet}
          onClose={() => setReportTarget(null)}
        />
      )}
    </section>
  );
}
