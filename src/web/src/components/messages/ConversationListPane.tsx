"use client";

import React from "react";
import {
  Inbox,
  Loader2,
  RefreshCw,
  WifiOff,
  Briefcase,
} from "lucide-react";
import { getInitials } from "@/lib/utils";
import type { ChatSocketState } from "@/lib/chatSocket";
import type { ConversationSummaryResponse } from "@/types/api";

export type InboxFilterTab = "semua" | "belum_dibaca" | "permintaan";

export interface ConversationListPaneProps {
  conversations: ConversationSummaryResponse[];
  selectedConversationId: number | null;
  activeFilter: InboxFilterTab;
  pendingRequestsCount: number;
  wsStatus: ChatSocketState;
  realtimeUnavailableReason: string | null;
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  onSelectFilter: (filter: InboxFilterTab) => void;
  onSelectConversation: (conversationId: number) => void;
  onLoadMore: () => void;
  onReconnect: () => void;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return "";
  try {
    const date = new Date(iso);
    const now = new Date();
    const isSameDay =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();
    if (isSameDay) {
      return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    }
    return date.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

export function ConversationListPane({
  conversations,
  selectedConversationId,
  activeFilter,
  pendingRequestsCount,
  wsStatus,
  realtimeUnavailableReason,
  isLoading,
  isFetchingNextPage,
  hasNextPage,
  onSelectFilter,
  onSelectConversation,
  onLoadMore,
  onReconnect,
}: ConversationListPaneProps) {
  return (
    <section
      aria-label="Daftar percakapan DM"
      className="flex flex-col h-full bg-white rounded-2xl border border-border-subtle shadow-sm overflow-hidden"
    >
      {/* Header & Filter Tabs */}
      <div className="p-4 border-b border-border-subtle space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-base font-extrabold text-slate-900 font-heading">
            Pesan Kolaborasi
          </h1>
          <span className="text-[11px] font-medium text-slate-500">
            {wsStatus === "connected" ? "Real-time aktif" : "Sinkronisasi berkala"}
          </span>
        </div>

        {(wsStatus === "polling_fallback" || realtimeUnavailableReason) && (
          <div
            role="status"
            className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <WifiOff className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" />
              <span className="truncate">
                {realtimeUnavailableReason ||
                  "Koneksi real-time terputus. Sinkronisasi polling 30 detik aktif."}
              </span>
            </div>
            {!realtimeUnavailableReason && (
              <button
                type="button"
                onClick={onReconnect}
                className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Coba Lagi</span>
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter kotak masuk">
          {[
            { id: "semua" as const, label: "Semua" },
            { id: "belum_dibaca" as const, label: "Belum Dibaca" },
            {
              id: "permintaan" as const,
              label:
                pendingRequestsCount > 0
                  ? `Permintaan (${pendingRequestsCount})`
                  : "Permintaan",
            },
          ].map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors whitespace-nowrap ${
                  active
                    ? "bg-primary text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
        {isLoading ? (
          <div className="p-8 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto" />
            <p className="text-xs text-slate-500">Memuat daftar percakapan...</p>
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Inbox className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-800">
              {activeFilter === "permintaan"
                ? "Tidak Ada Permintaan Baru"
                : activeFilter === "belum_dibaca"
                ? "Semua Pesan Sudah Dibaca"
                : "Kotak Masuk Masih Kosong"}
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Mulai kolaborasi melalui tombol Kirim Pesan pada profil rekan atau Jelajah.
            </p>
          </div>
        ) : (
          <>
            {conversations.map((conv) => {
              const isSelected = selectedConversationId === conv.conversation_id;
              const isUnavailable =
                conv.participant.friendship_status === "unavailable" || conv.is_read_only;
              const displayName = conv.participant.nama || "Pengguna CampusFolio";

              return (
                <button
                  key={conv.conversation_id}
                  type="button"
                  onClick={() => onSelectConversation(conv.conversation_id)}
                  aria-current={isSelected ? "true" : undefined}
                  className={`w-full text-left p-3.5 flex items-start gap-3 transition-colors ${
                    isSelected
                      ? "bg-indigo-50/70 border-l-4 border-l-primary"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                      isUnavailable
                        ? "bg-slate-100 text-slate-500"
                        : "bg-indigo-50 border border-indigo-200 text-primary"
                    }`}
                  >
                    {getInitials(displayName)}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate font-heading">
                        {displayName}
                      </span>
                      <span className="text-[10px] text-slate-400 flex-shrink-0">
                        {formatShortTime(conv.last_message_at || conv.updated_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {conv.status === "permintaan" && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                          Permintaan
                        </span>
                      )}
                      {isUnavailable && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                          Tidak Aktif
                        </span>
                      )}
                      {conv.context && !conv.context.is_unavailable && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-primary text-[10px] font-medium truncate max-w-[160px]">
                          <Briefcase className="w-2.5 h-2.5 flex-shrink-0" />
                          <span className="truncate">{conv.context.title}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-600 truncate">
                        {conv.last_message_snippet || "Belum ada pesan."}
                      </p>
                      {conv.unread_count > 0 && (
                        <span className="px-1.5 min-w-[18px] h-[18px] rounded-full bg-accent-coral-accessible text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                          {conv.unread_count > 99 ? "99+" : conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            {hasNextPage && (
              <div className="p-3 text-center">
                <button
                  type="button"
                  disabled={isFetchingNextPage}
                  onClick={onLoadMore}
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isFetchingNextPage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Muat percakapan lainnya</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
