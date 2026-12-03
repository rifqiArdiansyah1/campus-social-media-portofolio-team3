import { describe, it, expect } from "vitest";
import { resolveProfileActions } from "@/lib/resolveProfileActions";

describe("resolveProfileActions", () => {
  it("handles 404 neutral unavailable state cleanly", () => {
    expect(
      resolveProfileActions({
        isNotFound: true,
        isOwner: false,
        viewerRole: "mahasiswa",
        profile: null,
      })
    ).toMatchObject({
      mode: "unavailable",
      showOwnerEdit: false,
      showRestrictedBlockedBanner: false,
      showPeerFriendshipControls: false,
      canBookmark: false,
      canMessage: false,
    });
  });

  it("handles blocker-restricted state symmetrically from server flags", () => {
    expect(
      resolveProfileActions({
        isNotFound: false,
        isOwner: false,
        viewerRole: "mahasiswa",
        profile: {
          role: "mahasiswa",
          blocked_by_me: true,
          can_unblock: true,
          can_block: false,
          can_bookmark: true,
          can_message: true,
          message_mode: "direct",
        },
      })
    ).toMatchObject({
      mode: "blocked_restricted",
      showRestrictedBlockedBanner: true,
      canUnblock: true,
      showPeerFriendshipControls: false,
      canBookmark: false,
      canMessage: false,
      messageMode: "unavailable",
    });
  });

  it("exposes bookmark and message capabilities for student peer view", () => {
    expect(
      resolveProfileActions({
        isNotFound: false,
        isOwner: false,
        viewerRole: "mahasiswa",
        profile: {
          role: "mahasiswa",
          blocked_by_me: false,
          can_block: true,
          can_bookmark: true,
          can_message: true,
          message_mode: "request",
        },
      })
    ).toMatchObject({
      mode: "peer",
      showPeerFriendshipControls: true,
      showBlockButton: true,
      canBookmark: true,
      canMessage: true,
      messageMode: "request",
    });
  });

  it("keeps staff view read-only without DM or bookmark buttons", () => {
    expect(
      resolveProfileActions({
        isNotFound: false,
        isOwner: false,
        viewerRole: "moderator",
        profile: {
          role: "mahasiswa",
          blocked_by_me: false,
          can_bookmark: true,
          can_message: true,
          message_mode: "direct",
        },
      })
    ).toMatchObject({
      mode: "staff_view_student",
      canBookmark: false,
      canMessage: false,
      messageMode: "forbidden",
    });
  });
});
