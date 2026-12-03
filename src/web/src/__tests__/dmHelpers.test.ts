import { describe, it, expect } from "vitest";
import {
  LocalChatMessage,
  patchConversationInListResponse,
  upsertChatMessage,
} from "@/lib/dmHelpers";
import type { ConversationListResponse, ConversationSummaryResponse } from "@/types/api";

describe("dmHelpers optimistic reconciliation & list patching", () => {
  it("replaces optimistic sending/failed message in-place when server arrives with same client_message_id", () => {
    const localSending: LocalChatMessage = {
      message_id: -100,
      conversation_id: 5,
      sender_id: 101,
      client_message_id: "cm-uuid-1",
      isi: "Halo kolaborasi!",
      attachment: null,
      is_deleted: false,
      deleted_reason_label: null,
      is_mine: true,
      can_report: false,
      reported_by_me: false,
      created_at: "2026-12-03T10:00:00Z",
      localStatus: "sending",
    };

    const list1 = upsertChatMessage([], localSending);
    expect(list1).toHaveLength(1);
    expect(list1[0].localStatus).toBe("sending");

    // Failed retry updates status
    const failed = upsertChatMessage(list1, { ...localSending, localStatus: "failed" });
    expect(failed).toHaveLength(1);
    expect(failed[0].localStatus).toBe("failed");

    // Server REST or WS message.new arrives with identical client_message_id
    const serverConfirmed: LocalChatMessage = {
      ...localSending,
      message_id: 501,
      created_at: "2026-12-03T10:00:01Z",
      localStatus: "sent",
    };
    const reconciled = upsertChatMessage(failed, serverConfirmed);
    expect(reconciled).toHaveLength(1);
    expect(reconciled[0].message_id).toBe(501);
    expect(reconciled[0].localStatus).toBe("sent");
  });

  it("patches updated conversation summary without overwriting total_unread blindly", () => {
    const baseConv = (id: number, snippet: string, ts: string): ConversationSummaryResponse => ({
      conversation_id: id,
      status: "aktif",
      is_initiator: true,
      participant: {
        user_id: id + 10,
        nama: `Mhs ${id}`,
        friendship_status: "friends",
        role: "mahasiswa",
      },
      last_message_snippet: snippet,
      last_message_at: ts,
      unread_count: 1,
      is_read_only: false,
      can_send: true,
      can_accept_request: false,
      can_decline_request: false,
      can_block: true,
      can_report_conversation: true,
      updated_at: ts,
    });

    const list: ConversationListResponse = {
      items: [baseConv(1, "Lama", "2026-12-03T09:00:00Z"), baseConv(2, "Dua", "2026-12-03T08:00:00Z")],
      total_unread: 2,
      pending_requests_count: 0,
      has_more: false,
    };

    const patched = patchConversationInListResponse(
      list,
      baseConv(2, "Baru sekali", "2026-12-03T10:05:00Z")
    );

    expect(patched?.items?.[0].conversation_id).toBe(2);
    expect(patched?.items?.[0].last_message_snippet).toBe("Baru sekali");
    expect(patched?.total_unread).toBe(2);
  });
});
