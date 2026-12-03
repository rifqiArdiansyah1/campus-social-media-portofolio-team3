import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api";
import { SOCIAL_QUERY_KEYS } from "@/lib/socialSync";
import type { PostLikeStatusResponse } from "@/types/api";

export interface OptimisticLikeTarget {
  id: number;
  is_liked?: boolean;
  likes_count?: number;
}

export interface PostLikeIntentTracker {
  nextIntentSeq: (postId: number) => number;
  isLatestIntent: (postId: number, seq: number) => boolean;
}

/**
 * Menjamin "niat terakhir menang" saat tombol like ditekan berulang kali dengan cepat
 * sebelum respons PUT / DELETE sebelumnya selesai.
 */
export function createPostLikeIntentTracker(): PostLikeIntentTracker {
  const latestSeqByPost = new Map<number, number>();
  return {
    nextIntentSeq(postId: number) {
      const next = (latestSeqByPost.get(postId) ?? 0) + 1;
      latestSeqByPost.set(postId, next);
      return next;
    },
    isLatestIntent(postId: number, seq: number) {
      return latestSeqByPost.get(postId) === seq;
    },
  };
}

export interface ExecuteOptimisticLikeParams {
  postId: number;
  nextLiked: boolean;
  previousLiked: boolean;
  previousCount: number;
  tracker: PostLikeIntentTracker;
  queryClient: QueryClient;
  applyStatePatch: (postId: number, liked: boolean, count: number) => void;
}

/**
 * Menjalankan like/unlike idempoten dengan `cancelQueries`, patch optimistis seragam di
 * feed/detail/search, pencatatan niat terakhir, serta penimpaan nilai asli dari server.
 */
export async function executeOptimisticPostLike(
  params: ExecuteOptimisticLikeParams
): Promise<PostLikeStatusResponse | null> {
  const {
    postId,
    nextLiked,
    previousLiked,
    previousCount,
    tracker,
    queryClient,
    applyStatePatch,
  } = params;

  const seq = tracker.nextIntentSeq(postId);
  const optimisticCount = Math.max(0, previousCount + (nextLiked ? 1 : -1));

  applyStatePatch(postId, nextLiked, optimisticCount);

  void Promise.all([
    queryClient.cancelQueries({ queryKey: SOCIAL_QUERY_KEYS.POSTS }),
    queryClient.cancelQueries({ queryKey: ["post", postId] }),
    queryClient.cancelQueries({ queryKey: SOCIAL_QUERY_KEYS.SEARCH }),
  ]);

  try {
    const res = nextLiked
      ? await apiClient.put<PostLikeStatusResponse>(`/posts/${postId}/like`)
      : await apiClient.delete<PostLikeStatusResponse>(`/posts/${postId}/like`);

    if (!tracker.isLatestIntent(postId, seq)) {
      return null;
    }

    const serverLiked = Boolean(res.data?.is_liked ?? nextLiked);
    const serverCount = Number.isFinite(res.data?.likes_count)
      ? res.data.likes_count
      : optimisticCount;

    applyStatePatch(postId, serverLiked, serverCount);

    queryClient.setQueryData(["post", postId], (old: any) => {
      if (!old || typeof old !== "object") return old;
      return { ...old, is_liked: serverLiked, likes_count: serverCount };
    });

    void queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.LIKES(postId) });
    return res.data;
  } catch (err) {
    if (tracker.isLatestIntent(postId, seq)) {
      applyStatePatch(postId, previousLiked, previousCount);
    }
    throw err;
  }
}
