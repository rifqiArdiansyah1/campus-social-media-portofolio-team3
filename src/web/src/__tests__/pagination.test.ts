import { describe, it, expect } from "vitest";
import {
  getCursorNextPageParam,
  getOffsetNextPageParam,
  getPageHasMoreNextParam,
  getTotalPagesNextParam,
} from "@/lib/pagination";

describe("v2 pagination helpers", () => {
  it("handles keyset cursor pagination for comments, conversations, and messages", () => {
    expect(getCursorNextPageParam({ has_more: true, next_cursor: "abc123" })).toBe("abc123");
    expect(getCursorNextPageParam({ has_more: true, next_cursor: null })).toBeUndefined();
    expect(getCursorNextPageParam({ has_more: false, next_cursor: "abc123" })).toBeUndefined();
  });

  it("handles page + has_more pagination for likes and bookmarks", () => {
    expect(getPageHasMoreNextParam({ page: 1, has_more: true })).toBe(2);
    expect(getPageHasMoreNextParam({ page: 3, has_more: false })).toBeUndefined();
  });

  it("handles page + total_pages pagination for blocks, friends, and friendships", () => {
    expect(getTotalPagesNextParam({ page: 1, total_pages: 4 })).toBe(2);
    expect(getTotalPagesNextParam({ page: 4, total_pages: 4 })).toBeUndefined();
  });

  it("handles offset + limit pagination for notifications and reports", () => {
    expect(getOffsetNextPageParam(20, 0, 20)).toBe(20);
    expect(getOffsetNextPageParam(20, 20, 20)).toBe(40);
    expect(getOffsetNextPageParam(7, 20, 20)).toBeUndefined();
    expect(getOffsetNextPageParam(0, 0, 20)).toBeUndefined();
  });
});
