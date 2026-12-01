export interface HasMorePageResponse {
  page: number;
  has_more?: boolean;
}

export interface TotalPagesResponse {
  page: number;
  total_pages: number;
}

export interface CursorPageResponse {
  has_more?: boolean;
  next_cursor?: string | null;
}

/**
 * Computes next page number for page/limit endpoints using `has_more`
 * (e.g. PostLikerListResponse, BookmarkListResponse).
 */
export function getHasMoreNextPageParam(lastPage: HasMorePageResponse): number | undefined {
  return lastPage.has_more ? lastPage.page + 1 : undefined;
}

/**
 * Computes next page number for page/limit endpoints using `total_pages`
 * (e.g. FriendListResponse, FriendshipListResponse, BlockedListResponse).
 */
export function getTotalPagesNextParam(lastPage: TotalPagesResponse): number | undefined {
  return lastPage.page < lastPage.total_pages ? lastPage.page + 1 : undefined;
}

/**
 * Computes next cursor string for keyset cursor endpoints
 * (e.g. CommentThreadResponse, CommentRepliesResponse, ConversationListResponse, ConversationMessagesResponse).
 */
export function getCursorNextPageParam(lastPage: CursorPageResponse): string | undefined {
  return lastPage.has_more && lastPage.next_cursor ? lastPage.next_cursor : undefined;
}

/**
 * Computes next offset for offset-array endpoints (e.g. GET /notifications).
 */
export function getOffsetNextPageParam(
  lastPageCount: number,
  currentOffset: number,
  limit: number
): number | undefined {
  return lastPageCount >= limit ? currentOffset + lastPageCount : undefined;
}
