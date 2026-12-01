import type {
  CollaborationMessageMode,
  ConversationSummaryResponse,
  MessageAttachmentBrief,
  MessageDetailResponse,
} from '../api/types';

export type OutboxDeliveryStatus = 'sending' | 'failed' | 'sent';

export interface DisplayChatMessage extends MessageDetailResponse {
  deliveryStatus?: OutboxDeliveryStatus;
  errorText?: string;
}

export function generateClientMessageId(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `mob-${ts}-${rand}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createPendingOutboxMessage(params: {
  conversationId: number;
  senderId: number;
  clientMessageId: string;
  isi: string;
  attachment?: MessageAttachmentBrief | null;
}): DisplayChatMessage {
  return {
    message_id: -Date.now(),
    conversation_id: params.conversationId,
    sender_id: params.senderId,
    client_message_id: params.clientMessageId,
    isi: params.isi,
    attachment: params.attachment ?? null,
    is_deleted: false,
    deleted_reason_label: null,
    is_mine: true,
    can_report: false,
    reported_by_me: false,
    created_at: new Date().toISOString(),
    deliveryStatus: 'sending',
  };
}

/**
 * Deduplicates server messages (by message_id or client_message_id) and merges
 * unresolved local outbox items newest-first (matching FlatList `inverted` order).
 * Server messages always replace local outbox items sharing the same `client_message_id`.
 */
export function mergeServerMessagesAndOutbox(
  serverPages: MessageDetailResponse[][],
  outboxItems: DisplayChatMessage[]
): DisplayChatMessage[] {
  const seenServerIds = new Set<number>();
  const seenClientIds = new Set<string>();
  const serverFlat: DisplayChatMessage[] = [];

  for (const page of serverPages) {
    for (const msg of page) {
      if (seenServerIds.has(msg.message_id)) continue;
      if (msg.client_message_id && seenClientIds.has(msg.client_message_id)) continue;
      seenServerIds.add(msg.message_id);
      if (msg.client_message_id) {
        seenClientIds.add(msg.client_message_id);
      }
      serverFlat.push({ ...msg, deliveryStatus: 'sent' });
    }
  }

  const remainingOutbox: DisplayChatMessage[] = [];
  const seenOutboxClientIds = new Set<string>();
  for (const item of outboxItems) {
    if (seenClientIds.has(item.client_message_id)) {
      continue; // Superseded by confirmed server message (REST or WS)
    }
    if (seenOutboxClientIds.has(item.client_message_id)) continue;
    seenOutboxClientIds.add(item.client_message_id);
    remainingOutbox.push(item);
  }

  // Remaining pending/failed local messages appear newest-first (bottom of inverted list)
  return [...remainingOutbox.reverse(), ...serverFlat];
}

export function insertIncomingWsMessageIntoFirstPage(
  pages: { items?: MessageDetailResponse[]; [key: string]: any }[],
  incoming: MessageDetailResponse
): { items?: MessageDetailResponse[]; [key: string]: any }[] {
  if (!pages.length) return pages;

  const alreadyExists = pages.some((p) =>
    (p.items ?? []).some(
      (m) =>
        m.message_id === incoming.message_id ||
        (Boolean(incoming.client_message_id) &&
          m.client_message_id === incoming.client_message_id)
    )
  );
  if (alreadyExists) {
    return pages.map((p) => ({
      ...p,
      items: (p.items ?? []).map((m) =>
        m.message_id === incoming.message_id ||
        (Boolean(incoming.client_message_id) &&
          m.client_message_id === incoming.client_message_id)
          ? incoming
          : m
      ),
    }));
  }

  const first = pages[0];
  return [
    {
      ...first,
      items: [incoming, ...(first.items ?? [])],
    },
    ...pages.slice(1),
  ];
}

export function getConversationActionSheetOptions(
  conversation: Pick<ConversationSummaryResponse, 'can_report_conversation' | 'can_block'>
): {
  showViewProfile: boolean;
  showReportConversation: boolean;
  showBlockUser: boolean;
} {
  return {
    showViewProfile: true,
    showReportConversation: Boolean(conversation.can_report_conversation),
    showBlockUser: Boolean(conversation.can_block),
  };
}

export function getMessageModeInfo(mode: CollaborationMessageMode): {
  canOpenModal: boolean;
  bannerText: string;
  ctaLabel: string;
} {
  switch (mode) {
    case 'direct':
      return {
        canOpenModal: true,
        bannerText: 'Anda sudah berteman. Pesan dapat bertukar secara bebas dua arah.',
        ctaLabel: 'Kirim Pesan',
      };
    case 'request':
      return {
        canOpenModal: true,
        bannerText:
          'Kebijakan Hybrid: Karena belum berteman, pesan pertama akan masuk sebagai Permintaan Kolaborasi hingga disetujui penerima.',
        ctaLabel: 'Kirim Pesan Pembuka',
      };
    case 'request_waiting':
      return {
        canOpenModal: false,
        bannerText: 'Permintaan pesan pembuka Anda masih menunggu persetujuan penerima.',
        ctaLabel: 'Menunggu Respons',
      };
    case 'request_incoming':
      return {
        canOpenModal: false,
        bannerText: 'Pengguna ini mengirim permintaan kolaborasi ke kotak masuk Anda.',
        ctaLabel: 'Buka Permintaan',
      };
    case 'unavailable':
    case 'forbidden':
    default:
      return {
        canOpenModal: false,
        bannerText: 'Percakapan tidak dapat dimulai dengan akun ini.',
        ctaLabel: 'Tidak Tersedia',
      };
  }
}

export function isMessageReadByPartner(
  message: MessageDetailResponse,
  partnerLastReadId?: number | null
): boolean {
  if (!message.is_mine || message.message_id <= 0 || !partnerLastReadId) return false;
  return message.message_id <= partnerLastReadId;
}
