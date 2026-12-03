import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createPostLikeIntentTracker,
  executeOptimisticPostLike,
} from "@/lib/likeSync";
import { CommentThreadSection } from "@/components/feed/CommentThreadSection";
import { PostLikersModal } from "@/components/features/PostLikersModal";
import { apiClient } from "@/lib/api";
import { expectNoAxeViolations } from "./axeHelper";

const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
vi.mock("@/context/ToastContext", () => ({
  useToast: () => mockToast,
}));

vi.mock("@/lib/api", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
}

describe("Inkrement (d) Optimistic Rapid Like & Depth-1 Comments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces last-intent-wins when rapid PUT then DELETE arrive out of order", async () => {
    let resolvePut!: (v: unknown) => void;
    let resolveDelete!: (v: unknown) => void;

    (apiClient.put as any).mockReturnValueOnce(
      new Promise((res) => {
        resolvePut = res;
      })
    );
    (apiClient.delete as any).mockReturnValueOnce(
      new Promise((res) => {
        resolveDelete = res;
      })
    );

    const queryClient = new QueryClient();
    const tracker = createPostLikeIntentTracker();
    let currentLiked = false;
    let currentCount = 5;

    const patch = (_id: number, liked: boolean, count: number) => {
      currentLiked = liked;
      currentCount = count;
    };

    const p1 = executeOptimisticPostLike({
      postId: 10,
      nextLiked: true,
      previousLiked: false,
      previousCount: 5,
      tracker,
      queryClient,
      applyStatePatch: patch,
    });
    expect(currentLiked).toBe(true);
    expect(currentCount).toBe(6);

    const p2 = executeOptimisticPostLike({
      postId: 10,
      nextLiked: false,
      previousLiked: true,
      previousCount: 6,
      tracker,
      queryClient,
      applyStatePatch: patch,
    });
    expect(currentLiked).toBe(false);
    expect(currentCount).toBe(5);

    // Resolve DELETE (intent #2) FIRST, then stale PUT (intent #1) SECOND
    resolveDelete({ data: { post_id: 10, is_liked: false, likes_count: 5 } });
    await p2;
    resolvePut({ data: { post_id: 10, is_liked: true, likes_count: 6 } });
    await p1;

    // Stale PUT response MUST NOT overwrite last intent #2!
    expect(currentLiked).toBe(false);
    expect(currentCount).toBe(5);
  });

  it("renders depth-1 comments without comment likes or Terpopuler, handles focusCommentId scroll", async () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    (apiClient.get as any).mockResolvedValue({
      data: {
        post_id: 101,
        total: 2,
        has_more: false,
        next_cursor: null,
        items: [
          {
            comment_id: 1,
            post_id: 101,
            parent_comment_id: null,
            user_id: null,
            author: null,
            isi: "Komentar ini telah dihapus oleh moderator",
            status: null,
            is_deleted: true,
            deleted_by_role: "moderator",
            deleted_reason_label: "Komentar ini telah dihapus oleh moderator",
            created_at: "2026-12-03T08:00:00Z",
            is_owner: false,
            can_reply: false,
            can_edit: false,
            can_delete: false,
            can_report: false,
            can_takedown: false,
            reported_by_me: false,
            replies_count: 1,
            replies: [
              {
                comment_id: 2,
                post_id: 101,
                parent_comment_id: 1,
                user_id: 50,
                author: {
                  user_id: 50,
                  nama: "Dr. Budi",
                  role: "moderator",
                  jurusan: "Teknik Informatika",
                },
                isi: "Mari jaga etika diskusi akademis.",
                status: "tayang",
                is_deleted: false,
                created_at: "2026-12-03T08:05:00Z",
                is_owner: false,
                can_reply: false,
                can_edit: false,
                can_delete: false,
                can_report: false,
                can_takedown: false,
                reported_by_me: false,
                replies_count: 0,
                replies: [],
              },
            ],
          },
        ],
      },
    });

    const { container } = renderWithClient(
      <CommentThreadSection postId={101} canComment={true} focusCommentId={2} />
    );

    expect(await screen.findByText("Komentar ini telah dihapus oleh moderator")).toBeInTheDocument();
    expect(screen.getByText("Kaprodi Teknik Informatika")).toBeInTheDocument();
    expect(screen.getByText("Mari jaga etika diskusi akademis.")).toBeInTheDocument();

    // No comment likes and no Terpopuler sort per contract
    expect(screen.queryByText(/Terpopuler/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sukai komentar/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(scrollIntoViewMock).toHaveBeenCalled();
    });

    await expectNoAxeViolations(container);
  });

  it("renders PostLikersModal and passes vitest-axe accessibility check", async () => {
    (apiClient.get as any).mockResolvedValue({
      data: {
        post_id: 101,
        total: 1,
        page: 1,
        limit: 20,
        has_more: false,
        items: [
          {
            user_id: 202,
            nama: "Nadia Putri",
            jurusan: "Sistem Informasi",
            role: "mahasiswa",
            liked_at: "2026-12-03T09:00:00Z",
          },
        ],
      },
    });

    const { container } = renderWithClient(
      <PostLikersModal isOpen={true} postId={101} onClose={vi.fn()} />
    );

    expect(await screen.findByText("Nadia Putri")).toBeInTheDocument();
    expect(screen.getByText("Disukai Oleh (1)")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
