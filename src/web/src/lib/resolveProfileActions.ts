import type { CollaborationMessageMode } from "@/types/api";

export interface ProfileActionVisibility {
  mode: "unavailable" | "blocked_restricted" | "owner" | "peer" | "staff_view_student" | "other";
  showOwnerEdit: boolean;
  showRestrictedBlockedBanner: boolean;
  canUnblock: boolean;
  showPeerFriendshipControls: boolean;
  showBlockButton: boolean;
  canBookmark: boolean;
  canMessage: boolean;
  messageMode: CollaborationMessageMode;
}

export interface ResolveProfileInput {
  isNotFound: boolean;
  isOwner: boolean;
  viewerRole?: string | null;
  profile?: {
    role: string;
    blocked_by_me?: boolean;
    can_unblock?: boolean;
    can_block?: boolean;
    can_bookmark?: boolean;
    can_message?: boolean;
    message_mode?: CollaborationMessageMode;
  } | null;
}

/**
 * Memetakan dua pola visibilitas profil asimetris (404 untuk pihak terblokir dan profil terbatas
 * untuk pemblokir) serta kelayakan aksi sosial/kolaborasi berdasarkan flag backend.
 */
export function resolveProfileActions(input: ResolveProfileInput): ProfileActionVisibility {
  if (input.isNotFound || !input.profile) {
    return {
      mode: "unavailable",
      showOwnerEdit: false,
      showRestrictedBlockedBanner: false,
      canUnblock: false,
      showPeerFriendshipControls: false,
      showBlockButton: false,
      canBookmark: false,
      canMessage: false,
      messageMode: "unavailable",
    };
  }

  const p = input.profile;
  const isBlockedRestricted = Boolean(p.blocked_by_me || p.can_unblock);

  if (isBlockedRestricted) {
    return {
      mode: "blocked_restricted",
      showOwnerEdit: false,
      showRestrictedBlockedBanner: true,
      canUnblock: Boolean(p.can_unblock ?? p.blocked_by_me),
      showPeerFriendshipControls: false,
      showBlockButton: false,
      canBookmark: false,
      canMessage: false,
      messageMode: "unavailable",
    };
  }

  if (input.isOwner) {
    return {
      mode: "owner",
      showOwnerEdit: true,
      showRestrictedBlockedBanner: false,
      canUnblock: false,
      showPeerFriendshipControls: false,
      showBlockButton: false,
      canBookmark: false,
      canMessage: false,
      messageMode: "forbidden",
    };
  }

  const isCurrentStudent = input.viewerRole === "mahasiswa";
  const isTargetStudent = p.role === "mahasiswa";
  const isStaffViewer = input.viewerRole === "moderator" || input.viewerRole === "admin";

  if (isCurrentStudent && isTargetStudent) {
    return {
      mode: "peer",
      showOwnerEdit: false,
      showRestrictedBlockedBanner: false,
      canUnblock: false,
      showPeerFriendshipControls: true,
      showBlockButton: Boolean(p.can_block),
      canBookmark: Boolean(p.can_bookmark),
      canMessage: Boolean(p.can_message),
      messageMode: p.message_mode ?? "forbidden",
    };
  }

  if (isStaffViewer && isTargetStudent) {
    return {
      mode: "staff_view_student",
      showOwnerEdit: false,
      showRestrictedBlockedBanner: false,
      canUnblock: false,
      showPeerFriendshipControls: false,
      showBlockButton: false,
      canBookmark: false,
      canMessage: false,
      messageMode: "forbidden",
    };
  }

  return {
    mode: "other",
    showOwnerEdit: false,
    showRestrictedBlockedBanner: false,
    canUnblock: false,
    showPeerFriendshipControls: false,
    showBlockButton: false,
    canBookmark: false,
    canMessage: false,
    messageMode: "forbidden",
  };
}
