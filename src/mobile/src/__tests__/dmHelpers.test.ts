import { describe, it, expect } from 'vitest';
import {
  createPendingOutboxMessage,
  generateClientMessageId,
  getConversationActionSheetOptions,
  getMessageModeInfo,
  insertIncomingWsMessageIntoFirstPage,
  isMessageReadByPartner,
  mergeServerMessagesAndOutbox,
} from '../utils/dmHelpers';
import type { MessageDetailResponse } from '../api/types';

function makeServerMsg(overrides: Partial<MessageDetailResponse> = {}): MessageDetailResponse {
  return {
    message_id: 10,
    conversation_id: 1,
    sender_id: 2,
    client_message_id: 'cli-10',
    isi: 'Halo!',
    attachment: null,
    is_deleted: false,
    deleted_reason_label: null,
    is_mine: true,
    can_report: false,
    reported_by_me: false,
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('dmHelpers & Outbox Merge', () => {
  it('replaces local pending/failed message cleanly when server copy arrives via REST or WS', () => {
    const cid = generateClientMessageId();
    expect(cid.length).toBeGreaterThanOrEqual(8);

    const outbox = [
      {
        ...createPendingOutboxMessage({
          conversationId: 1,
          senderId: 2,
          clientMessageId: cid,
          isi: 'Retry payload',
        }),
        deliveryStatus: 'failed' as const,
      },
      createPendingOutboxMessage({
        conversationId: 1,
        senderId: 2,
        clientMessageId: 'pending-still-sending',
        isi: 'Masih mengirim...',
      }),
    ];

    const serverMsg = makeServerMsg({
      message_id: 55,
      client_message_id: cid,
      isi: 'Retry payload',
    });

    const pages = insertIncomingWsMessageIntoFirstPage([{ items: [] }], serverMsg);
    const merged = mergeServerMessagesAndOutbox(
      pages.map((p) => p.items ?? []),
      outbox
    );

    expect(merged.filter((m) => m.client_message_id === cid)).toHaveLength(1);
    expect(merged.find((m) => m.client_message_id === cid)?.deliveryStatus).toBe('sent');
    expect(merged[0].client_message_id).toBe('pending-still-sending');
    expect(merged[0].deliveryStatus).toBe('sending');
  });

  it('derives ActionSheet visibility strictly from server flags and hides block leakage', () => {
    expect(
      getConversationActionSheetOptions({
        can_report_conversation: true,
        can_block: true,
      })
    ).toEqual({
      showViewProfile: true,
      showReportConversation: true,
      showBlockUser: true,
    });

    expect(
      getConversationActionSheetOptions({
        can_report_conversation: true,
        can_block: false,
      })
    ).toEqual({
      showViewProfile: true,
      showReportConversation: true,
      showBlockUser: false,
    });

    const unavail = getMessageModeInfo('unavailable');
    expect(unavail.canOpenModal).toBe(false);
    expect(unavail.bannerText.toLowerCase()).not.toContain('blokir');
  });

  it('computes partner read double-check pointer accurately', () => {
    const m5 = makeServerMsg({ message_id: 5, is_mine: true });
    const m6 = makeServerMsg({ message_id: 6, is_mine: true });
    expect(isMessageReadByPartner(m5, 5)).toBe(true);
    expect(isMessageReadByPartner(m6, 5)).toBe(false);
  });
});
