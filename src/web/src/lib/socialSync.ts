import { QueryClient } from "@tanstack/react-query";

export const SOCIAL_QUERY_KEYS = {
  BLOCKS: ["blocks"] as const,
  POSTS: ["posts"] as const,
  SEARCH: ["search"] as const,
  RECOMMENDATIONS: ["recommendations"] as const,
  DASHBOARD: ["dashboard", "summary"] as const,
  FRIENDSHIPS: ["friendships"] as const,
  FRIENDS: ["friends"] as const,
  NOTIFICATIONS: ["notifications"] as const,
  NOTIFICATIONS_UNREAD: ["notifications", "unread-count"] as const,
  COMMENTS: ["comments"] as const,
  COMMENT_REPLIES: (commentId?: number) =>
    typeof commentId === "number" && Number.isFinite(commentId)
      ? (["comment-replies", commentId] as const)
      : (["comment-replies"] as const),
  LIKES: (postId?: number) =>
    typeof postId === "number" && Number.isFinite(postId)
      ? (["post-likes", postId] as const)
      : (["post-likes"] as const),
  BOOKMARKS: ["bookmarks"] as const,
  CONVERSATIONS: ["conversations"] as const,
  CONVERSATION_MESSAGES: (conversationId?: number) =>
    typeof conversationId === "number" && Number.isFinite(conversationId)
      ? (["conversation-messages", conversationId] as const)
      : (["conversation-messages"] as const),
  MODERATION_SUMMARY: ["moderation", "summary"] as const,
  MODERATION_COMMENTS: ["moderation", "comments"] as const,
  REPORTS: ["reports"] as const,
  SKPI_TRANSCRIPT: (userId?: number) =>
    typeof userId === "number" && Number.isFinite(userId)
      ? (["skpi-transcript", userId] as const)
      : (["skpi-transcript"] as const),
  USER_PROFILE: (userId?: number) =>
    typeof userId === "number" && Number.isFinite(userId)
      ? (["user", userId] as const)
      : (["user"] as const),
};

export async function invalidateSocialGraph(
  queryClient: QueryClient,
  options?: { targetUserId?: number }
): Promise<void> {
  const promises: Promise<void>[] = [
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.BLOCKS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.SEARCH }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.RECOMMENDATIONS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.DASHBOARD }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.FRIENDSHIPS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.FRIENDS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.NOTIFICATIONS_UNREAD }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.COMMENTS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.LIKES() }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.BOOKMARKS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATIONS }),
    queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.CONVERSATION_MESSAGES() }),
  ];

  if (options?.targetUserId && Number.isFinite(options.targetUserId)) {
    promises.push(
      queryClient.invalidateQueries({
        queryKey: SOCIAL_QUERY_KEYS.USER_PROFILE(options.targetUserId),
      })
    );
  }

  await Promise.all(promises);
}
