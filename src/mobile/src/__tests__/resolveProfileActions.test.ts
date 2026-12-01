import { describe, it, expect } from 'vitest';
import { resolveProfileActions } from '../utils/resolveProfileActions';

describe('resolveProfileActions Pure Function Tests', () => {
  it('renders unblock banner and hides social, bookmark, DM & SKPI actions when blocker views restricted profile', () => {
    const res = resolveProfileActions({
      isOwnProfile: false,
      canFriendship: true,
      canFriend: false,
      canBlock: false,
      canUnblock: true,
      blockedByMe: true,
      canBookmark: true,
      canMessage: true,
      canViewSkpiTranscript: true,
    });

    expect(res.showUnblockBanner).toBe(true);
    expect(res.showAddFriendButton).toBe(false);
    expect(res.showBlockButton).toBe(false);
    expect(res.showBookmarkButton).toBe(false);
    expect(res.showMessageButton).toBe(false);
    expect(res.showSkpiTranscriptButton).toBe(false);
    expect(res.showNeutralUnavailable).toBe(false);
  });

  it('renders Add Friend, Block, Bookmark, and Message buttons for normal unblocked peer student', () => {
    const res = resolveProfileActions({
      isOwnProfile: false,
      canFriendship: true,
      canFriend: true,
      canBlock: true,
      canUnblock: false,
      canBookmark: true,
      canMessage: true,
      canViewSkpiTranscript: false,
    });

    expect(res.showUnblockBanner).toBe(false);
    expect(res.showAddFriendButton).toBe(true);
    expect(res.showBlockButton).toBe(true);
    expect(res.showBookmarkButton).toBe(true);
    expect(res.showMessageButton).toBe(true);
    expect(res.showSkpiTranscriptButton).toBe(false);
    expect(res.showNeutralUnavailable).toBe(false);
  });

  it('hides Add Friend button when canFriend is false (e.g. cooldown active or pending)', () => {
    const res = resolveProfileActions({
      isOwnProfile: false,
      canFriendship: true,
      canFriend: false,
      canBlock: true,
      canUnblock: false,
    });

    expect(res.showUnblockBanner).toBe(false);
    expect(res.showAddFriendButton).toBe(false);
    expect(res.showBlockButton).toBe(true);
  });

  it('renders neutral unavailable view on mutual block (HTTP 404)', () => {
    const res = resolveProfileActions({
      isOwnProfile: false,
      canFriendship: true,
      isMutualBlocked: true,
      canBookmark: true,
      canMessage: true,
    });

    expect(res.showNeutralUnavailable).toBe(true);
    expect(res.showUnblockBanner).toBe(false);
    expect(res.showAddFriendButton).toBe(false);
    expect(res.showBlockButton).toBe(false);
    expect(res.showBookmarkButton).toBe(false);
    expect(res.showMessageButton).toBe(false);
  });

  it('allows own SKPI transcript and hides peer actions on own profile', () => {
    const res = resolveProfileActions({
      isOwnProfile: true,
      canFriendship: false,
      canViewSkpiTranscript: true,
    });

    expect(res.showUnblockBanner).toBe(false);
    expect(res.showAddFriendButton).toBe(false);
    expect(res.showBlockButton).toBe(false);
    expect(res.showSkpiTranscriptButton).toBe(true);
    expect(res.showNeutralUnavailable).toBe(false);
  });
});
