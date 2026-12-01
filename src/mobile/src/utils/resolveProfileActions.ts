export interface ProfileActionResolutionInput {
  isOwnProfile: boolean;
  canFriendship: boolean;
  canFriend?: boolean;
  canBlock?: boolean;
  canUnblock?: boolean;
  blockedByMe?: boolean;
  isMutualBlocked?: boolean;
  canBookmark?: boolean;
  canMessage?: boolean;
  canViewSkpiTranscript?: boolean;
}

export interface ProfileActionResolution {
  showUnblockBanner: boolean;
  showAddFriendButton: boolean;
  showBlockButton: boolean;
  showBookmarkButton: boolean;
  showMessageButton: boolean;
  showSkpiTranscriptButton: boolean;
  showNeutralUnavailable: boolean;
}

export function resolveProfileActions(input: ProfileActionResolutionInput): ProfileActionResolution {
  if (input.isMutualBlocked) {
    return {
      showUnblockBanner: false,
      showAddFriendButton: false,
      showBlockButton: false,
      showBookmarkButton: false,
      showMessageButton: false,
      showSkpiTranscriptButton: false,
      showNeutralUnavailable: true,
    };
  }

  if (input.isOwnProfile) {
    return {
      showUnblockBanner: false,
      showAddFriendButton: false,
      showBlockButton: false,
      showBookmarkButton: false,
      showMessageButton: false,
      showSkpiTranscriptButton: Boolean(input.canViewSkpiTranscript),
      showNeutralUnavailable: false,
    };
  }

  if (input.canUnblock || input.blockedByMe) {
    return {
      showUnblockBanner: true,
      showAddFriendButton: false,
      showBlockButton: false,
      showBookmarkButton: false,
      showMessageButton: false,
      showSkpiTranscriptButton: false,
      showNeutralUnavailable: false,
    };
  }

  return {
    showUnblockBanner: false,
    showAddFriendButton: Boolean(input.canFriendship && input.canFriend),
    showBlockButton: Boolean(input.canFriendship && input.canBlock),
    showBookmarkButton: Boolean(input.canBookmark),
    showMessageButton: Boolean(input.canMessage),
    showSkpiTranscriptButton: Boolean(input.canViewSkpiTranscript),
    showNeutralUnavailable: false,
  };
}
