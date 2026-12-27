import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { Icon } from '../components/Icon';
import { Avatar, BookmarkCard, PostText } from './BookmarkCard';
import { formatNumber } from './format';
import { listPreview } from './reading';
import { Thumbnail } from './PostMedia';
import './reader.css';

const ROW = 124;
const BUFFER = 4;
const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

interface Props extends Omit<ComponentProps<typeof BookmarkCard>, 'item'> {
  ids: string[];
  total: number;
  items: Map<string, ArchiveItem>;
  heading: ReactNode;
  loadMore?: () => void;
  /** In the landing demo, null returns to the index and undefined hands control back. */
  demoRow?: number | null;
}

// Keep the virtual list mounted behind the narrow reader. Returning to the
// index restores the same row, including when using the browser Back button.
export function BookmarkFeed({ ids, total, items, heading, loadMore, demoRow, ...post }: Props) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(() => !post.sample && Boolean(history.state?.nestmarkReader));
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(600);
  const wasReading = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const index = Math.max(0, chosen ? ids.indexOf(chosen) : 0);
  const id = ids[index];
  const current = items.get(id);
  const first = Math.max(0, Math.floor(top / ROW) - BUFFER);
  const last = Math.min(ids.length, Math.ceil((top + height) / ROW) + BUFFER);

  // Demonstrate the real reader without sending clicks, moving focus or adding history.
  const demoId = demoRow == null ? null : ids[demoRow];
  useLayoutEffect(() => {
    if (!post.sample || demoRow === undefined) return;
    if (demoRow === null && list.current) {
      list.current.scrollTop = 0;
      setTop(0);
    }
    setChosen(demoId);
    setOpen(demoRow !== null);
  }, [demoId, demoRow, post.sample]);

  useLayoutEffect(() => {
    const node = list.current!;
    const observer = new ResizeObserver(() => setHeight(node.clientHeight));
    observer.observe(node);
    setHeight(node.clientHeight);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (Math.max(index, last) >= ids.length - 3 && ids.length < total) loadMore?.();
  }, [index, last, ids.length, total, loadMore]);

  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [id]);
  useEffect(() => {
    if (post.sample) return;
    const pop = () => setOpen(Boolean(history.state?.nestmarkReader));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [post.sample]);

  function select(i: number, focusRow = false) {
    if (!ids[i]) return;
    setChosen(ids[i]);
    const node = list.current!;
    if (i * ROW < node.scrollTop) node.scrollTop = i * ROW;
    else if ((i + 1) * ROW > node.scrollTop + node.clientHeight)
      node.scrollTop = (i + 1) * ROW - node.clientHeight;
    if (focusRow) {
      node.querySelector<HTMLButtonElement>(`[data-row="${i}"]`)?.focus({ preventScroll: true });
    } else if (back.current?.offsetWidth && !open) {
      if (!post.sample && !history.state?.nestmarkReader)
        history.pushState({ ...history.state, nestmarkReader: true }, '');
      setOpen(true);
      requestAnimationFrame(() => back.current?.focus({ preventScroll: true }));
    }
  }
  function close() {
    if (!post.sample && history.state?.nestmarkReader) history.back();
    else setOpen(false);
  }
  useEffect(() => {
    if (!open && wasReading.current && demoRow === undefined) {
      list.current
        ?.querySelector<HTMLButtonElement>('[aria-current="true"]')
        ?.focus({ preventScroll: true });
    }
    wasReading.current = open;
  }, [open, demoRow]);

  return (
    <div
      className="spread"
      data-reading={open}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open && !e.defaultPrevented) close();
      }}
    >
      <div className="index-pane">
        <div className="pane-bar">{heading}</div>
        <div
          className="post-index"
          role="region"
          aria-label="Bookmark results"
          ref={list}
          onScroll={(e) => setTop(e.currentTarget.scrollTop)}
        >
          <div style={{ height: ids.length * ROW }}>
            {ids.slice(first, last).map((key, n) => {
              const i = first + n;
              const item = items.get(key);
              if (!item)
                return (
                  <div key={key} className="post-row loading" style={{ top: i * ROW, height: ROW }}>
                    Reading…
                  </div>
                );
              const preview = listPreview(item, post.query);
              return (
                <button
                  type="button"
                  key={key}
                  data-row={i}
                  className="post-row"
                  style={{ top: i * ROW, height: ROW }}
                  aria-current={key === id}
                  onClick={() => select(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      select(i + (e.key === 'ArrowDown' ? 1 : -1), true);
                    }
                  }}
                >
                  <span className="post-meta">
                    <Avatar item={item} images={post.images} />
                    <strong>{item.author.name}</strong>
                    {item.media.length > 0 && !post.images && <Icon name="media" size={15} />}
                    {item.createdAt && Number.isFinite(Date.parse(item.createdAt)) && (
                      <time dateTime={item.createdAt}>
                        {shortDate.format(new Date(item.createdAt))}
                      </time>
                    )}
                  </span>
                  <span className="row-summary">
                    <span className="excerpt" dir="auto">
                      {preview.title && (
                        <strong>
                          <PostText text={preview.title} query={post.query} />
                        </strong>
                      )}
                      <span>
                        <PostText
                          text={preview.body || (preview.title ? '' : 'Media post')}
                          query={post.query}
                        />
                      </span>
                    </span>
                    {post.images && !post.sample && <Thumbnail media={item.media} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <section className="reader" aria-label="Reading pane">
        <div className="pane-bar">
          <button
            className="icon-button return"
            ref={back}
            aria-label="Back to bookmarks"
            onClick={close}
          >
            <Icon name="back" />
          </button>
          <span className="position">
            {formatNumber(index + 1)} of {formatNumber(total)}
          </span>
          <button
            className="icon-button"
            disabled={!index}
            onClick={() => select(index - 1)}
            aria-label="Previous bookmark"
          >
            <Icon name="up" />
          </button>
          <button
            className="icon-button"
            disabled={index + 1 >= ids.length}
            onClick={() => select(index + 1)}
            aria-label="Next bookmark"
          >
            <Icon name="down" />
          </button>
        </div>
        <div ref={page} className="reader-scroll" tabIndex={0} role="region" aria-label="Full post">
          {current && <BookmarkCard key={id} item={current} {...post} />}
        </div>
      </section>
    </div>
  );
}
