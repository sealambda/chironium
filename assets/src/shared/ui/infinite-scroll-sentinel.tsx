import { useEffect, useRef } from "react";

interface InfiniteScrollSentinelProps {
  hasMore: boolean;
  onLoadMore: () => void;
}

/** Invisible marker at the end of a list that calls `onLoadMore` as it scrolls into view. */
export function InfiniteScrollSentinel({
  hasMore,
  onLoadMore,
}: Readonly<InfiniteScrollSentinelProps>) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: "200px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, onLoadMore]);

  if (!hasMore) {
    return null;
  }

  return <div ref={sentinelRef} className="h-px" aria-hidden />;
}
