import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from 'react';
import { AppState } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, getWebSocketChatUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  ConversationListResponse,
  ConversationMessagesResponse,
  WsServerFrame,
} from '../api/types';
import { ChatConnectionStatus, ChatSocketClient } from '../utils/chatSocket';
import { insertIncomingWsMessageIntoFirstPage } from '../utils/dmHelpers';
import { SOCIAL_QUERY_KEYS } from '../utils/socialSync';

interface ChatContextValue {
  connectionStatus: ChatConnectionStatus;
  isPollingFallback: boolean;
  totalUnread: number;
  pendingRequestsCount: number;
  activeConversationId: number | null;
  setActiveConversationId: (conversationId: number | null) => void;
  sendReadFrame: (conversationId: number, lastReadMessageId: number) => void;
}

const ChatContext = createContext<ChatContextValue | undefined>(undefined);

export function ChatWebSocketProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, role, token, logout } = useAuth();
  const queryClient = useQueryClient();
  const isStudent = isAuthenticated && role === 'mahasiswa' && Boolean(token);

  const [connectionStatus, setConnectionStatus] =
    useState<ChatConnectionStatus>('disconnected');
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);

  const tokenRef = useRef<string | null>(token);
  const activeConversationIdRef = useRef<number | null>(activeConversationId);
  const socketRef = useRef<ChatSocketClient | null>(null);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  // Single authoritative server unread count via /conversations aggregate
  const { data: inboxAgg } = useQuery<ConversationListResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.CONVERSATIONS, 'aggregates'],
    queryFn: async () => {
      const res = await apiClient.get<ConversationListResponse>('/conversations', {
        params: { filter: 'semua', limit: 20 },
      });
      return res.data;
    },
    enabled: isStudent,
    staleTime: 25 * 1000,
    refetchInterval:
      isStudent && connectionStatus === 'polling_fallback' ? 30_000 : false,
  });

  const handleServerEvent = useCallback(
    (event: WsServerFrame) => {
      switch (event.type) {
        case 'message.new': {
          const convKey = SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(event.conversation_id);
          queryClient.setQueryData(convKey, (oldData: any) => {
            if (!oldData?.pages) return oldData;
            return {
              ...oldData,
              pages: insertIncomingWsMessageIntoFirstPage(oldData.pages, event.message),
            };
          });
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });

          // Auto mark-read ONLY when user is actively focused inside that room
          if (
            activeConversationIdRef.current === event.conversation_id &&
            !event.message.is_mine &&
            event.message.message_id > 0
          ) {
            socketRef.current?.sendFrame({
              type: 'read',
              conversation_id: event.conversation_id,
              last_read_message_id: event.message.message_id,
            });
          }
          break;
        }
        case 'conversation.updated': {
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
          break;
        }
        case 'conversation.read': {
          const convKey = SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(event.conversation_id);
          queryClient.setQueryData(convKey, (oldData: any) => {
            if (!oldData?.pages) return oldData;
            return {
              ...oldData,
              pages: oldData.pages.map((page: ConversationMessagesResponse) => ({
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
          });
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
          break;
        }
        case 'conversation.unavailable': {
          const convKey = SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(event.conversation_id);
          queryClient.setQueryData(convKey, (oldData: any) => {
            if (!oldData?.pages) return oldData;
            return {
              ...oldData,
              pages: oldData.pages.map((page: ConversationMessagesResponse) => ({
                ...page,
                conversation: {
                  ...page.conversation,
                  is_read_only: true,
                  can_send: false,
                  can_accept_request: false,
                  can_decline_request: false,
                  can_block: false,
                  read_only_message: event.reason_message,
                  participant: {
                    ...page.conversation.participant,
                    friendship_status: 'unavailable',
                    jurusan: null,
                    angkatan: null,
                  },
                },
              })),
            };
          });
          queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
          break;
        }
      }
    },
    [queryClient]
  );

  useEffect(() => {
    if (!isStudent) {
      socketRef.current?.stop();
      socketRef.current = null;
      setConnectionStatus('disconnected');
      return;
    }

    const client = new ChatSocketClient({
      getUrl: () => getWebSocketChatUrl(),
      getToken: () => tokenRef.current,
      verifySession: async () => {
        try {
          await apiClient.get('/auth/me');
          return true;
        } catch {
          return false;
        }
      },
      onSessionExpired: () => {
        void logout();
      },
      onEvent: handleServerEvent,
      onStatusChange: (st) => setConnectionStatus(st),
      onForegroundSync: () => {
        queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS });
        if (activeConversationIdRef.current) {
          queryClient.invalidateQueries({
            queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES(activeConversationIdRef.current),
          });
        }
      },
    });

    socketRef.current = client;
    client.start();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      client.handleAppStateChange(nextState);
    });

    return () => {
      appStateSub.remove();
      client.stop();
      socketRef.current = null;
    };
  }, [isStudent, logout, handleServerEvent, queryClient]);

  const sendReadFrame = useCallback((conversationId: number, lastReadMessageId: number) => {
    if (!socketRef.current) return;
    socketRef.current.sendFrame({
      type: 'read',
      conversation_id: conversationId,
      last_read_message_id: lastReadMessageId,
    });
  }, []);

  const value = useMemo<ChatContextValue>(
    () => ({
      connectionStatus,
      isPollingFallback: connectionStatus === 'polling_fallback',
      totalUnread: inboxAgg?.total_unread ?? 0,
      pendingRequestsCount: inboxAgg?.pending_requests_count ?? 0,
      activeConversationId,
      setActiveConversationId,
      sendReadFrame,
    }),
    [connectionStatus, inboxAgg, activeConversationId, sendReadFrame]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error('useChat must be used inside ChatWebSocketProvider');
  }
  return ctx;
}
