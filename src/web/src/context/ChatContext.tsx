"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { InfiniteData, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_BASE_URL, apiClient } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { buildWebSocketChatUrl } from "@/lib/wsUrl";
import { ChatSocketClient, ChatSocketState } from "@/lib/chatSocket";
import {
  LocalChatMessage,
  patchConversationInListResponse,
  upsertChatMessage,
} from "@/lib/dmHelpers";
import { SOCIAL_QUERY_KEYS } from "@/lib/socialSync";
import type {
  ConversationListResponse,
  ConversationMessagesResponse,
  WsServerFrame,
} from "@/types/api";

export interface ChatContextValue {
  wsStatus: ChatSocketState;
  realtimeUnavailableReason: string | null;
  totalUnread: number;
  pendingRequestsCount: number;
  activeConversationId: number | null;
  setActiveConversationId: (conversationId: number | null) => void;
  markConversationRead: (conversationId: number, lastReadMessageId: number) => Promise<void>;
  notifyConversationSync: (conversationId?: number) => void;
  reconnectRealtime: () => void;
}

const DEFAULT_CHAT_CONTEXT: ChatContextValue = {
  wsStatus: "idle",
  realtimeUnavailableReason: null,
  totalUnread: 0,
  pendingRequestsCount: 0,
  activeConversationId: null,
  setActiveConversationId: () => {},
  markConversationRead: async () => {},
  notifyConversationSync: () => {},
  reconnectRealtime: () => {},
};

const ChatContext = createContext<ChatContextValue | undefined>(undefined);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user, token, role, isAuthenticated, logout } = useAuth();
  const queryClient = useQueryClient();

  const isStudentAuthenticated =
    Boolean(isAuthenticated && token && user && role === "mahasiswa");

  const [wsStatus, setWsStatus] = useState<ChatSocketState>("idle");
  const [realtimeUnavailableReason, setRealtimeUnavailableReason] = useState<string | null>(
    null
  );
  const [activeConversationId, setActiveConversationIdState] = useState<number | null>(
    null
  );

  const activeConversationIdRef = useRef<number | null>(null);
  const socketClientRef = useRef<ChatSocketClient | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const lastReadSentRef = useRef<Record<number, number>>({});

  const setActiveConversationId = useCallback((conversationId: number | null) => {
    activeConversationIdRef.current = conversationId;
    setActiveConversationIdState(conversationId);
  }, []);

  const notifyConversationSync = useCallback((conversationId?: number) => {
    if (channelRef.current) {
      try {
        channelRef.current.postMessage({ type: "sync", conversationId });
      } catch {
        // Ignore broadcast error
      }
    }
  }, []);

  const conversationsSummaryQuery = useQuery<ConversationListResponse>({
    queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS,
    queryFn: async () => {
      const res = await apiClient.get<ConversationListResponse>("/conversations", {
        params: { filter: "semua", limit: 20 },
      });
      return res.data;
    },
    enabled: isStudentAuthenticated,
    staleTime: 15_000,
    refetchInterval: wsStatus === "polling_fallback" ? 30_000 : false,
  });

  const markConversationRead = useCallback(
    async (conversationId: number, lastReadMessageId: number) => {
      if (!isStudentAuthenticated) return;
      if (!Number.isFinite(conversationId) || !Number.isFinite(lastReadMessageId) || lastReadMessageId < 1) {
        return;
      }

      const canAutoMark =
        typeof document === "undefined" ||
        (document.visibilityState === "visible" && document.hasFocus());
      if (!canAutoMark) {
        return;
      }

      const prevMarked = lastReadSentRef.current[conversationId] ?? 0;
      if (lastReadMessageId <= prevMarked) {
        return;
      }
      lastReadSentRef.current[conversationId] = lastReadMessageId;

      const sentViaWs =
        socketClientRef.current?.sendRead(conversationId, lastReadMessageId) ?? false;

      if (!sentViaWs) {
        try {
          await apiClient.post(`/conversations/${conversationId}/read`, {
            last_read_message_id: lastReadMessageId,
          });
        } catch {
          // Reset marker so next focus/message can retry
          lastReadSentRef.current[conversationId] = prevMarked;
          return;
        }
      }

      void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      notifyConversationSync(conversationId);
    },
    [isStudentAuthenticated, notifyConversationSync, queryClient]
  );

  // Multi-tab BroadcastChannel listener
  useEffect(() => {
    if (!isStudentAuthenticated || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("campusfolio_dm_sync");
    channelRef.current = ch;
    ch.onmessage = (event) => {
      const data = event.data as { type?: string; conversationId?: number } | undefined;
      if (data?.type === "sync") {
        void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
        if (typeof data.conversationId === "number") {
          void queryClient.invalidateQueries({
            queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(data.conversationId),
          });
        }
      }
    };
    return () => {
      channelRef.current = null;
      ch.close();
    };
  }, [isStudentAuthenticated, queryClient]);

  // WebSocket lifecycle synced strictly with auth state & HTTPS/WSS validation
  useEffect(() => {
    if (!isStudentAuthenticated || !token) {
      socketClientRef.current?.disconnect();
      socketClientRef.current = null;
      setWsStatus("idle");
      setRealtimeUnavailableReason(null);
      lastReadSentRef.current = {};
      return;
    }

    const resolution = buildWebSocketChatUrl(API_BASE_URL);
    if (!resolution.url) {
      setRealtimeUnavailableReason(resolution.unavailableReason);
      setWsStatus("polling_fallback");
      return;
    }

    setRealtimeUnavailableReason(null);

    const handleWsEvent = (event: WsServerFrame) => {
      if (event.type === "message.new") {
        const convId = event.conversation_id;
        const incoming: LocalChatMessage = {
          ...event.message,
          localStatus: "sent",
        };

        queryClient.setQueryData<InfiniteData<ConversationMessagesResponse>>(
          SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(convId),
          (oldData) => {
            if (!oldData || oldData.pages.length === 0) return oldData;
            const nextPages = oldData.pages.map((page, index) => {
              if (index !== 0) return page;
              const merged = upsertChatMessage(
                (page.items ?? []) as LocalChatMessage[],
                incoming
              );
              return {
                ...page,
                items: merged,
              };
            });
            return { ...oldData, pages: nextPages };
          }
        );

        void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });

        const isViewingConversation = activeConversationIdRef.current === convId;
        const tabFocused =
          typeof document !== "undefined" &&
          document.visibilityState === "visible" &&
          document.hasFocus();
        if (isViewingConversation && tabFocused && !incoming.is_mine && incoming.message_id > 0) {
          void markConversationRead(convId, incoming.message_id);
        }
      } else if (event.type === "conversation.updated") {
        queryClient.setQueriesData<InfiniteData<ConversationListResponse>>(
          { queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS },
          (oldData) => {
            if (!oldData || oldData.pages.length === 0) return oldData;
            const nextPages = oldData.pages.map((page, idx) =>
              idx === 0
                ? patchConversationInListResponse(page, event.conversation) ?? page
                : page
            );
            return { ...oldData, pages: nextPages };
          }
        );
        // Authoritative refresh for `total_unread` from server
        void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      } else if (event.type === "conversation.read") {
        queryClient.setQueryData<InfiniteData<ConversationMessagesResponse>>(
          SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(event.conversation_id),
          (oldData) => {
            if (!oldData || oldData.pages.length === 0) return oldData;
            return {
              ...oldData,
              pages: oldData.pages.map((page) => ({
                ...page,
                conversation: {
                  ...page.conversation,
                  partner_last_read_message_id: Math.max(
                    page.conversation.partner_last_read_message_id ?? 0,
                    event.last_read_message_id
                  ),
                },
              })),
            };
          }
        );
      } else if (event.type === "conversation.unavailable") {
        queryClient.setQueryData<InfiniteData<ConversationMessagesResponse>>(
          SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(event.conversation_id),
          (oldData) => {
            if (!oldData || oldData.pages.length === 0) return oldData;
            return {
              ...oldData,
              pages: oldData.pages.map((page) => ({
                ...page,
                conversation: {
                  ...page.conversation,
                  is_read_only: true,
                  can_send: false,
                  read_only_message: event.reason_message,
                },
              })),
            };
          }
        );
        void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
        void queryClient.invalidateQueries({
          queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(event.conversation_id),
        });
      }
    };

    const verifyAuthSession = async () => {
      try {
        await apiClient.get("/auth/me");
      } catch {
        // 401 interceptor clears session and invokes logout; fallback if unexpected error
        logout();
      }
    };

    const client = new ChatSocketClient({
      wsUrl: resolution.url,
      onStateChange: setWsStatus,
      onEvent: handleWsEvent,
      onVerifyAuthFailure: verifyAuthSession,
      onSessionExpiring: verifyAuthSession,
    });

    socketClientRef.current = client;
    client.connect(token);

    const handleVisibilityOrOnline = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        client.reconnectNow();
        void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrOnline);
    window.addEventListener("online", handleVisibilityOrOnline);
    window.addEventListener("focus", handleVisibilityOrOnline);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrOnline);
      window.removeEventListener("online", handleVisibilityOrOnline);
      window.removeEventListener("focus", handleVisibilityOrOnline);
      client.disconnect();
      if (socketClientRef.current === client) {
        socketClientRef.current = null;
      }
    };
  }, [isStudentAuthenticated, logout, markConversationRead, queryClient, token]);

  const reconnectRealtime = useCallback(() => {
    socketClientRef.current?.reconnectNow();
    void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
  }, [queryClient]);

  const value = useMemo<ChatContextValue>(
    () => ({
      wsStatus,
      realtimeUnavailableReason,
      totalUnread: isStudentAuthenticated
        ? conversationsSummaryQuery.data?.total_unread ?? 0
        : 0,
      pendingRequestsCount: isStudentAuthenticated
        ? conversationsSummaryQuery.data?.pending_requests_count ?? 0
        : 0,
      activeConversationId,
      setActiveConversationId,
      markConversationRead,
      notifyConversationSync,
      reconnectRealtime,
    }),
    [
      activeConversationId,
      conversationsSummaryQuery.data?.pending_requests_count,
      conversationsSummaryQuery.data?.total_unread,
      isStudentAuthenticated,
      markConversationRead,
      notifyConversationSync,
      realtimeUnavailableReason,
      reconnectRealtime,
      setActiveConversationId,
      wsStatus,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error("useChat must be used within ChatProvider");
  }
  return ctx;
}

export function useChatOptional(): ChatContextValue {
  return useContext(ChatContext) ?? DEFAULT_CHAT_CONTEXT;
}
