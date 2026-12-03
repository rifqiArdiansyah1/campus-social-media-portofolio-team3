import type {
  ConversationListResponse,
  ConversationSummaryResponse,
  MessageDetailResponse,
} from "@/types/api";

export interface LocalChatMessage extends MessageDetailResponse {
  localStatus?: "sending" | "sent" | "failed";
  errorDetail?: string | null;
}

export function generateClientMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Menyatukan pesan server (REST / WS `message.new`) ke daftar lokal:
 * 1. Cocokkan via `client_message_id` terlebih dahulu agar pesan lokal optimistis
 *    ("sending" / "failed") langsung diganti dengan pesan server yang sah tanpa dobel.
 * 2. Fallback cocokkan via `message_id` (> 0).
 */
export function upsertChatMessage(
  existing: LocalChatMessage[],
  incoming: LocalChatMessage
): LocalChatMessage[] {
  const byClientIdIndex = incoming.client_message_id
    ? existing.findIndex(
        (m) =>
          m.client_message_id &&
          m.client_message_id === incoming.client_message_id
      )
    : -1;

  if (byClientIdIndex !== -1) {
    const next = [...existing];
    next[byClientIdIndex] = {
      ...incoming,
      localStatus: incoming.localStatus ?? "sent",
      errorDetail: incoming.errorDetail ?? null,
    };
    return sortMessagesChronological(next);
  }

  if (incoming.message_id > 0) {
    const byIdIndex = existing.findIndex((m) => m.message_id === incoming.message_id);
    if (byIdIndex !== -1) {
      const next = [...existing];
      next[byIdIndex] = {
        ...incoming,
        localStatus: incoming.localStatus ?? "sent",
        errorDetail: incoming.errorDetail ?? null,
      };
      return sortMessagesChronological(next);
    }
  }

  return sortMessagesChronological([
    ...existing,
    {
      ...incoming,
      localStatus: incoming.localStatus ?? "sent",
      errorDetail: incoming.errorDetail ?? null,
    },
  ]);
}

export function sortMessagesChronological(
  items: LocalChatMessage[]
): LocalChatMessage[] {
  return [...items].sort((a, b) => {
    const timeA = Date.parse(a.created_at) || 0;
    const timeB = Date.parse(b.created_at) || 0;
    if (timeA !== timeB) return timeA - timeB;
    return a.message_id - b.message_id;
  });
}

/**
 * Mem-patch ringkasan percakapan tunggal dari frame WS `conversation.updated`
 * ke halaman cache daftar percakapan jika sudah ada, tanpa menebak `total_unread`
 * secara liar (pemanggil tetap menginvalidasi query agar `total_unread` server akurat).
 */
export function patchConversationInListResponse(
  current: ConversationListResponse | undefined,
  updated: ConversationSummaryResponse
): ConversationListResponse | undefined {
  if (!current) return current;
  const items = current.items ?? [];
  const exists = items.some((c) => c.conversation_id === updated.conversation_id);
  const nextItems = exists
    ? items.map((c) => (c.conversation_id === updated.conversation_id ? updated : c))
    : [updated, ...items];

  nextItems.sort((a, b) => {
    const tA = Date.parse(a.last_message_at || a.updated_at) || 0;
    const tB = Date.parse(b.last_message_at || b.updated_at) || 0;
    return tB - tA;
  });

  return {
    ...current,
    items: nextItems,
  };
}
