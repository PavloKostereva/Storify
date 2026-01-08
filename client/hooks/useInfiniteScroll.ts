import { useEffect, useRef, useCallback } from "react";

interface UseInfiniteScrollProps {
  loadingMore: boolean;
  data: unknown[] | null;
  count: number | null;
  offset: number;
  pageSize: number;
  onLoadMore: () => void;
}

export function useInfiniteScroll({
  loadingMore,
  data,
  count,
  offset,
  pageSize,
  onLoadMore,
}: UseInfiniteScrollProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    try {
      if (loadingMore) return;
      const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
      const total = count ?? Number.MAX_SAFE_INTEGER;
      const loaded = data?.length ?? 0;
      const mayHaveMore = loaded < total || loaded % pageSize === 0;
      if (nearBottom && mayHaveMore) {
        onLoadMore();
      }
    } catch {}
  }, [loadingMore, data, count, pageSize, onLoadMore]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    el.addEventListener("scroll", onScroll);
    return () => {
      el.removeEventListener("scroll", onScroll);
    };
  }, [onScroll]);

  return scrollRef;
}
