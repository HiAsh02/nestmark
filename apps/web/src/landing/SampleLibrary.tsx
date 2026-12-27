import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createDemoArchive } from '@nestmark/core';
import { Icon } from '../components/Icon';
import { BookmarkFeed } from '../workspace/BookmarkFeed';

type Target = 'search' | number;
interface Step {
  ms: number;
  target: Target;
  query?: string;
  typing?: string;
  read?: number;
  click?: boolean;
}

// Wait until typing finishes to update the results so each search settles just once.
function typeQuery(text: string, delay: number, previous = ''): Step[] {
  const field = { target: 'search', query: previous, read: 1 } as const;
  return [
    { ...field, ms: 300, click: true, typing: '' },
    ...Array.from(text, (_, i) => ({ ...field, ms: delay, typing: text.slice(0, i + 1) })),
  ];
}

const steps: Step[] = [
  { ms: 1200, target: 0 },
  { ms: 800, target: 1 },
  { ms: 2400, target: 1, click: true, read: 1 },
  { ms: 800, target: 'search', read: 1 },
  ...typeQuery('search', 150),
  { ms: 1700, target: 'search', query: 'search' },
  { ms: 800, target: 1, query: 'search' },
  { ms: 2500, target: 1, query: 'search', click: true, read: 1 },
  { ms: 800, target: 'search', query: 'search', read: 1 },
  ...typeQuery('书签', 250, 'search'),
  { ms: 1000, target: 'search', query: '书签' },
  { ms: 800, target: 0, query: '书签' },
  { ms: 2800, target: 0, query: '书签', click: true, read: 0 },
  { ms: 800, target: 'search', query: '书签', read: 0 },
  { ms: 400, target: 'search', click: true, typing: '' },
];

function DemoPointer({ step }: { step: Step }) {
  const cursor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = cursor.current!;
    const panel = el.parentElement!;
    const selector =
      step.target === 'search' ? '.search-field' : '[data-row="' + step.target + '"]';
    const place = () => {
      const target = panel.querySelector(selector);
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const origin = panel.getBoundingClientRect();
      const x = rect.left - origin.left + rect.width * (step.target === 'search' ? 0.8 : 0.67);
      const y = rect.top - origin.top + rect.height * (step.target === 'search' ? 0.5 : 0.22);
      el.style.transitionProperty = el.style.transform ? '' : 'none';
      el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    };
    const resize = new ResizeObserver(place);
    resize.observe(panel);
    place();
    return () => resize.disconnect();
  }, [step]);

  return (
    <span className="demo-pointer" ref={cursor} aria-hidden="true" data-click={step.click}>
      {step.click && <span className="demo-pulse" />}
      <svg width="23" height="27" viewBox="0 0 23 27">
        <path
          d="M2 2 21 15 12.5 16.5 8 24Z"
          fill="#182e25"
          stroke="#fffef9"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default function SampleLibrary() {
  const [sample] = useState(() => createDemoArchive().items);
  const panel = useRef<HTMLElement>(null);
  const [playing, setPlaying] = useState(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const [manual, setManual] = useState<string | null>(null);
  const step = steps[index];
  const query = manual ?? step.query ?? '';
  const term = query.trim().toLowerCase();
  const matches = sample.filter((item) =>
    [item.text, item.author.name, '@' + item.author.handle, item.folder, ...(item.tags ?? [])].some(
      (value) => value?.toLowerCase().includes(term),
    ),
  );

  useEffect(() => {
    const section = panel.current!;
    if (location.hash === '#sample') section.scrollIntoView({ block: 'start' });
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.intersectionRatio >= 0.35;
        update();
      },
      { threshold: 0.35 },
    );
    observer.observe(section);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => {
      if (motion.matches) setPlaying(false);
    };
    motion.addEventListener('change', stop);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', stop);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % steps.length), step.ms);
    return () => window.clearTimeout(timer);
  }, [playing, visible, step]);

  function toggle() {
    if (manual !== null) {
      setManual(null);
      setIndex(0);
    }
    setPlaying(!playing);
  }

  function takeOver(value: string) {
    setPlaying(false);
    setManual(value);
  }

  return (
    <section
      ref={panel}
      className="sample"
      id="sample"
      aria-labelledby="sample-title"
      data-playing={playing && visible}
    >
      <header>
        <div>
          <Icon name="book" size={22} />
          <h2 id="sample-title">Sample library</h2>
          <button type="button" className="demo-toggle" onClick={toggle}>
            <Icon name={playing ? 'pause' : 'play'} size={15} />
            {playing ? 'Pause demo' : 'Play demo'}
          </button>
        </div>
        <label className="search-field" data-typing={playing && step.typing !== undefined}>
          <Icon name="search" />
          <input
            type="search"
            value={manual ?? step.typing ?? query}
            placeholder="Search sample bookmarks"
            aria-label="Search sample bookmarks"
            onFocus={() => takeOver(manual ?? '')}
            onChange={(e) => takeOver(e.target.value)}
          />
        </label>
      </header>
      <div
        className="sample-spread"
        onFocusCapture={() => takeOver(query)}
        onPointerDownCapture={() => takeOver(query)}
        onScrollCapture={(event) => {
          if (playing && (event.target as HTMLElement).scrollTop > 0) takeOver(query);
        }}
      >
        {matches.length ? (
          <BookmarkFeed
            key={query}
            sample
            demoRow={manual === null ? (step.read ?? null) : undefined}
            images={false}
            query={term}
            total={matches.length}
            ids={matches.map((item) => item.id)}
            items={new Map(matches.map((item) => [item.id, item]))}
            heading={
              <strong role={playing ? undefined : 'status'}>
                {matches.length} {matches.length === 1 ? 'bookmark' : 'bookmarks'}
              </strong>
            }
          />
        ) : (
          <div className="no-samples" role="status">
            No sample matches{' '}
            <button className="btn" onClick={() => takeOver('')}>
              Clear search
            </button>
          </div>
        )}
      </div>
      {playing && visible && <DemoPointer step={step} />}
    </section>
  );
}
