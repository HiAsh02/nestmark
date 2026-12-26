import { useEffect, useRef, useState } from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { BookmarkCard } from './BookmarkCard';

const CARD_HEIGHT = 240;
const ROW_GAP = 16;
const ROW_HEIGHT = CARD_HEIGHT + ROW_GAP;
const OVERSCAN = 2;
const HORIZONTAL_PADDING = 56;

interface BookmarkFeedProps {
  ids: string[];
  total: number;
  itemsById: Map<string, ArchiveItem>;
  folders: string[];
  loadingMore: boolean;
  hasMore: boolean;
  resetKey: string;
  onLoadMore: () => void;
  onFolderChange: (id: string, folder: string | null) => void;
  onRequestNewFolder: (id: string) => void;
  showImages: boolean;
  onRemove: (id: string) => void;
}

function CardSkeleton() {
  return (
    <div className="bm-card bm-card--skeleton" aria-hidden="true">
      <div className="sk-row">
        <span className="sk sk-avatar" />
        <span className="sk sk-line sk-line--short" />
      </div>
      <span className="sk sk-line" />
      <span className="sk sk-line" />
      <span className="sk sk-line sk-line--medium" />
      <div className="sk-row sk-row--bottom">
        <span className="sk sk-pill" />
        <span className="sk sk-pill" />
      </div>
    </div>
  );
}

export function BookmarkFeed({
  ids,
  total,
  itemsById,
  folders,
  loadingMore,
  hasMore,
  resetKey,
  onLoadMore,
  onFolderChange,
  onRequestNewFolder,
  showImages,
  onRemove,
}: BookmarkFeedProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState({ height: 600, width: 1000 });

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    const update = () => {
      setViewport((previous) => {
        const next = { height: element.clientHeight, width: element.clientWidth };
        return previous.height === next.height && previous.width === next.width
          ? previous
          : next;
      });
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = 0;
    setScrollTop(0);
  }, [resetKey]);

  useEffect(
    () => () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const handleScroll = () => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      const element = scrollRef.current;
      if (element) setScrollTop(element.scrollTop);
    });
  };

  const innerWidth = Math.max(0, viewport.width - HORIZONTAL_PADDING);
  const columns = innerWidth >= 860 ? 2 : 1;
  const rowCount = Math.ceil(total / columns);
  const firstRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const lastRow = Math.min(
    Math.max(0, rowCount - 1),
    Math.ceil((scrollTop + viewport.height) / ROW_HEIGHT) + OVERSCAN,
  );

  useEffect(() => {
    if (!hasMore || loadingMore) return;
    const neededThrough = (Math.ceil((scrollTop + viewport.height) / ROW_HEIGHT) + OVERSCAN + 3) * columns;
    if (neededThrough >= ids.length - columns) onLoadMore();
  }, [scrollTop, viewport.height, columns, hasMore, loadingMore, ids.length, onLoadMore]);

  const rows = [];
  if (rowCount > 0) {
    for (let row = firstRow; row <= lastRow; row += 1) {
      const cells = [];
      for (let column = 0; column < columns; column += 1) {
        const index = row * columns + column;
        if (index >= total) {
          cells.push(<div key={`empty-${column}`} />);
          continue;
        }
        const id = ids[index];
        const item = id ? itemsById.get(id) : undefined;
        if (item) {
          cells.push(
            <BookmarkCard
              key={item.id}
              item={item}
              folders={folders}
              onFolderChange={onFolderChange}
              onRequestNewFolder={onRequestNewFolder}
              showImages={showImages}
              onRemove={onRemove}
            />,
          );
        } else {
          cells.push(<CardSkeleton key={id ? `pending-${id}` : `placeholder-${column}`} />);
        }
      }
      rows.push(
        <div
          key={row}
          className="bm-row"
          style={{
            top: row * ROW_HEIGHT,
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            columnGap: ROW_GAP,
          }}
        >
          {cells}
        </div>,
      );
    }
  }

  return (
    <div
      className="bm-feed"
      ref={scrollRef}
      onScroll={handleScroll}
      aria-label="Bookmarks"
      aria-busy={loadingMore}
    >
      <div className="bm-feed__inner" style={{ height: Math.max(0, rowCount * ROW_HEIGHT) }}>
        {rows}
      </div>
    </div>
  );
}
