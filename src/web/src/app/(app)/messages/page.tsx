"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldAlert } from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { apiClient } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/utils";
import { getCursorNextPageParam } from "@/lib/pagination";
import { invalidateSocialGraph, SOCIAL_QUERY_KEYS } from "@/lib/socialSync";
import { LocalChatMessage, upsertChatMessage } from "@/lib/dmHelpers";
import { useChat } from "@/context/ChatContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import {
  ConversationListPane,
  InboxFilterTab,
} from "@/components/messages/ConversationListPane";
import { ChatRoomPane } from "@/components/messages/ChatRoomPane";
import type {
  ConversationListResponse,
  ConversationMessagesResponse,
  MessageDetailResponse,
} from "@/types/api";

function MessagesSplitViewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const {
    wsStatus,
    realtimeUnavailableReason,
    pendingRequestsCount,
    activeConversationId,
    setActiveConversationId,
    markConversationRead,
    notifyConversationSync,
    reconnectRealtime,
  } = useChat();

  const urlConvIdParam = searchParams?.get("conversationId");
  const parsedUrlConvId = urlConvIdParam ? Number(urlConvIdParam) : null;
  const initialSelectedId =
    parsedUrlConvId && Number.isFinite(parsedUrlConvId) && parsedUrlConvId > 0
      ? parsedUrlConvId
      : null;

  const [activeFilter, setActiveFilter] = useState<InboxFilterTab>("semua");
  const [selectedId, setSelectedId] = useState<number | null>(initialSelectedId);
  const [localOutbox, setLocalOutbox] = useState<Record<number, LocalChatMessage[]>>({});
  const [isAcceptingOrDeclining, setIsAcceptingOrDeclining] = useState(false);

  // Sync URL query param -> selected conversation (hanya saat param URL berubah, bukan state)
  useEffect(() => {
    setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  // Sync activeConversationId with ChatContext while mounted on /messages
  useEffect(() => {
    setActiveConversationId(selectedId);
    return () => setActiveConversationId(null);
  }, [selectedId, setActiveConversationId]);

  const conversationsQuery = useInfiniteQuery<ConversationListResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.CONVERSATIONS, activeFilter],
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<ConversationListResponse>("/conversations", {
        params: {
          filter: activeFilter,
          limit: 20,
          ...(pageParam ? { cursor: String(pageParam) } : {}),
        },
      });
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => getCursorNextPageParam(lastPage),
  });

  const conversations = useMemo(() => {
    return conversationsQuery.data?.pages.flatMap((p) => p.items ?? []) ?? [];
  }, [conversationsQuery.data]);

  const messagesQuery = useInfiniteQuery<ConversationMessagesResponse>({
    queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(selectedId ?? undefined),
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.get<ConversationMessagesResponse>(
        `/conversations/${selectedId}/messages`,
        {
          params: {
            limit: 30,
            ...(pageParam ? { cursor: String(pageParam) } : {}),
          },
        }
      );
      return res.data;
    },
    enabled: Boolean(selectedId),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => getCursorNextPageParam(lastPage),
    refetchInterval: wsStatus === "polling_fallback" && selectedId ? 30_000 : false,
  });

  const selectedConversation = useMemo(() => {
    return (
      messagesQuery.data?.pages?.[0]?.conversation ??
      conversations.find((c) => c.conversation_id === selectedId) ??
      null
    );
  }, [conversations, messagesQuery.data, selectedId]);

  const mergedMessages = useMemo<LocalChatMessage[]>(() => {
    const serverItems =
      messagesQuery.data?.pages.flatMap((p) => p.items ?? []) ?? [];
    const pendingForConv = selectedId ? localOutbox[selectedId] ?? [] : [];

    let merged: LocalChatMessage[] = serverItems.map((m) => ({
      ...m,
      localStatus: "sent",
    }));
    for (const localMsg of pendingForConv) {
      merged = upsertChatMessage(merged, localMsg);
    }
    return merged;
  }, [localOutbox, messagesQuery.data, selectedId]);

  // Mark read on room load or new incoming visible messages
  useEffect(() => {
    if (!selectedId || activeConversationId !== selectedId) return;
    const latestServerMsg = [...mergedMessages]
      .reverse()
      .find((m) => m.message_id > 0 && !m.is_mine);
    if (latestServerMsg) {
      void markConversationRead(selectedId, latestServerMsg.message_id);
    }
  }, [activeConversationId, markConversationRead, mergedMessages, selectedId]);

  const handleSelectConversation = (convId: number) => {
    setSelectedId(convId);
    router.replace(`/messages?conversationId=${convId}`, { scroll: false });
  };

  const handleClearSelectionMobile = () => {
    setSelectedId(null);
    router.replace("/messages", { scroll: false });
  };

  const dispatchMessageSend = useCallback(
    async (convId: number, isi: string, clientMessageId: string) => {
      const optimisticMsg: LocalChatMessage = {
        message_id: -Date.now(),
        conversation_id: convId,
        sender_id: user?.user_id ?? 0,
        client_message_id: clientMessageId,
        isi,
        attachment: null,
        is_deleted: false,
        deleted_reason_label: null,
        is_mine: true,
        can_report: false,
        reported_by_me: false,
        created_at: new Date().toISOString(),
        localStatus: "sending",
        errorDetail: null,
      };

      setLocalOutbox((prev) => ({
        ...prev,
        [convId]: upsertChatMessage(prev[convId] ?? [], optimisticMsg),
      }));

      try {
        const res = await apiClient.post<MessageDetailResponse>(
          `/conversations/${convId}/messages`,
          {
            isi,
            client_message_id: clientMessageId,
          }
        );

        const serverMsg: LocalChatMessage = {
          ...res.data,
          localStatus: "sent",
        };

        // Remove temporary outbox entry & replace inside query cache cleanly via client_message_id
        setLocalOutbox((prev) => ({
          ...prev,
          [convId]: (prev[convId] ?? []).filter(
            (m) => m.client_message_id !== clientMessageId
          ),
        }));

        queryClient.setQueryData<InfiniteData<ConversationMessagesResponse>>(
          SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(convId),
          (oldData) => {
            if (!oldData || oldData.pages.length === 0) return oldData;
            return {
              ...oldData,
              pages: oldData.pages.map((page, index) =>
                index === 0
                  ? {
                      ...page,
                      items: upsertChatMessage(
                        (page.items ?? []) as LocalChatMessage[],
                        serverMsg
                      ),
                    }
                  : page
              ),
            };
          }
        );

        void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
        notifyConversationSync(convId);
      } catch (err) {
        const errText = getApiErrorMessage(err, "Gagal mengirim pesan.");
        setLocalOutbox((prev) => ({
          ...prev,
          [convId]: upsertChatMessage(prev[convId] ?? [], {
            ...optimisticMsg,
            localStatus: "failed",
            errorDetail: errText,
          }),
        }));
        toast.error(errText);
      }
    },
    [notifyConversationSync, queryClient, toast, user?.user_id]
  );

  const handleSendMessage = async (isi: string, clientMessageId: string) => {
    if (!selectedId) return;
    await dispatchMessageSend(selectedId, isi, clientMessageId);
  };

  const handleRetryMessage = async (msg: LocalChatMessage) => {
    if (!selectedId) return;
    await dispatchMessageSend(selectedId, msg.isi, msg.client_message_id);
  };

  const handleAcceptRequest = async () => {
    if (!selectedId) return;
    try {
      setIsAcceptingOrDeclining(true);
      await apiClient.post(`/conversations/${selectedId}/accept`);
      toast.success("Permintaan kolaborasi diterima!");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS }),
        queryClient.invalidateQueries({
          queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(selectedId),
        }),
      ]);
      notifyConversationSync(selectedId);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal menerima permintaan kolaborasi."));
    } finally {
      setIsAcceptingOrDeclining(false);
    }
  };

  const handleDeclineRequest = async () => {
    if (!selectedId) return;
    try {
      setIsAcceptingOrDeclining(true);
      await apiClient.post(`/conversations/${selectedId}/decline`);
      toast.info("Permintaan kolaborasi ditolak dan diarsipkan.");
      setSelectedId(null);
      router.replace("/messages", { scroll: false });
      await queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      notifyConversationSync();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal menolak permintaan kolaborasi."));
    } finally {
      setIsAcceptingOrDeclining(false);
    }
  };

  const handleBlockPartner = async (partnerUserId: number) => {
    try {
      await apiClient.post("/blocks", { blocked_id: partnerUserId });
      toast.warning("Pengguna berhasil diblokir. Percakapan dinonaktifkan.");
      await invalidateSocialGraph(queryClient, { targetUserId: partnerUserId });
      notifyConversationSync(selectedId ?? undefined);
      setSelectedId(null);
      router.replace("/messages", { scroll: false });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Gagal memblokir pengguna."));
    }
  };

  return (
    <RoleGate
      allowedRoles={["mahasiswa"]}
      fallback={
        <div className="max-w-xl mx-auto mt-16 p-8 bg-white rounded-2xl border border-border-subtle shadow-sm text-center">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold font-heading text-slate-900 mb-2">
            Fitur Pesan Khusus Mahasiswa
          </h2>
          <p className="text-slate-600 text-sm">
            Ruang pesan kolaborasi hanya tersedia untuk akun mahasiswa. Tim staf dapat memeriksa
            laporan pesan yang masuk melalui halaman Moderasi.
          </p>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch min-h-[560px]">
        <div
          className={`lg:col-span-4 ${
            selectedId ? "hidden lg:block" : "block"
          }`}
        >
          <ConversationListPane
            conversations={conversations}
            selectedConversationId={selectedId}
            activeFilter={activeFilter}
            pendingRequestsCount={pendingRequestsCount}
            wsStatus={wsStatus}
            realtimeUnavailableReason={realtimeUnavailableReason}
            isLoading={conversationsQuery.isLoading}
            isFetchingNextPage={conversationsQuery.isFetchingNextPage}
            hasNextPage={Boolean(conversationsQuery.hasNextPage)}
            onSelectFilter={setActiveFilter}
            onSelectConversation={handleSelectConversation}
            onLoadMore={() => void conversationsQuery.fetchNextPage()}
            onReconnect={reconnectRealtime}
          />
        </div>

        <div
          className={`lg:col-span-8 ${
            selectedId ? "block" : "hidden lg:block"
          }`}
        >
          <ChatRoomPane
            conversation={selectedConversation}
            messages={mergedMessages}
            isLoading={Boolean(selectedId) && messagesQuery.isLoading}
            isFetchingOlder={messagesQuery.isFetchingNextPage}
            hasOlderMessages={Boolean(messagesQuery.hasNextPage)}
            isAcceptingOrDeclining={isAcceptingOrDeclining}
            onBackMobile={handleClearSelectionMobile}
            onLoadOlder={() => void messagesQuery.fetchNextPage()}
            onSendMessage={handleSendMessage}
            onRetryMessage={handleRetryMessage}
            onAcceptRequest={handleAcceptRequest}
            onDeclineRequest={handleDeclineRequest}
            onBlockPartner={handleBlockPartner}
          />
        </div>
      </div>
    </RoleGate>
  );
}

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500">Memuat ruang pesan kolaborasi...</p>
        </div>
      }
    >
      <MessagesSplitViewContent />
    </Suspense>
  );
}
