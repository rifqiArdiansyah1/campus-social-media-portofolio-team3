/**
 * Helper `getNextPageParam` eksplisit per pola paginasi OpenAPI CampusFolio v2.0.0.
 */

export interface CursorPagedSlice {
  has_more?: boolean;
  next_cursor?: string | null;
}

export interface PageHasMoreSlice {
  page: number;
  has_more?: boolean;
}

export interface TotalPagesSlice {
  page: number;
  total_pages: number;
}

/**
 * Untuk endpoint keyset cursor: komentar, balasan, percakapan, dan pesan DM.
 */
export function getCursorNextPageParam(lastPage: CursorPagedSlice): string | undefined {
  if (!lastPage?.has_more || !lastPage.next_cursor) {
    return undefined;
  }
  return lastPage.next_cursor;
}

/**
 * Untuk PostLikerListResponse & BookmarkListResponse (`page`, `limit`, `has_more`).
 */
export function getPageHasMoreNextParam(lastPage: PageHasMoreSlice): number | undefined {
  if (!lastPage?.has_more) {
    return undefined;
  }
  return (lastPage.page || 1) + 1;
}

/**
 * Untuk BlockedListResponse, `/friends`, & `/friendships` (`page`, `total_pages`).
 */
export function getTotalPagesNextParam(lastPage: TotalPagesSlice): number | undefined {
  if (!lastPage || lastPage.page >= lastPage.total_pages) {
    return undefined;
  }
  return lastPage.page + 1;
}

/**
 * Untuk endpoint offset/limit: `/notifications` & `/reports`.
 */
export function getOffsetNextPageParam(
  itemsLength: number,
  currentOffset: number,
  limit: number
): number | undefined {
  if (limit <= 0 || itemsLength < limit) {
    return undefined;
  }
  return currentOffset + itemsLength;
}
