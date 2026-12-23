import { createArchive, tweetUrl } from './archive';
import type { Archive, ArchiveItem, ArchiveSource, MediaItem, Metrics } from './types';

const AUTHORS = {
  maya: { handle: 'mayabuilds', name: 'Maya Chen' },
  jonas: { handle: 'jonaswrites', name: 'Jonas Weber' },
  priya: { handle: 'priyacodes', name: 'Priya Nair' },
  lin: { handle: 'lin_notes', name: 'Lin Tao' },
  tom: { handle: 'tommakes', name: 'Tom Alvarez' },
  amara: { handle: 'amara_ux', name: 'Amara Okafor' },
  devon: { handle: 'devon_ml', name: 'Devon Brooks' },
  sora: { handle: 'sora_design', name: 'Sora Kimura' },
} as const;

type AuthorKey = keyof typeof AUTHORS;

interface DemoSeed {
  id: string;
  author: AuthorKey;
  date: string;
  text: string;
  folder?: string;
  tags?: string[];
  metrics?: Metrics;
  media?: MediaItem[];
  source?: ArchiveSource;
}

const SEEDS: DemoSeed[] = [
  {
    id: '1900000000000000001',
    author: 'maya',
    date: '2026-12-18T09:20:00.000Z',
    text: 'The best bookmark system is not the one with the most folders. It is the one you actually reopen.\n\nMy rule: save less, tag by action, and review every Friday.',
    folder: 'Productivity',
    tags: ['bookmarks', 'review'],
    metrics: { likes: 842, reposts: 96, replies: 31, bookmarks: 214 },
  },
  {
    id: '1900000000000000002',
    author: 'priya',
    date: '2026-12-17T15:05:00.000Z',
    text: 'A reminder about browser extensions: ask for the smallest permission set you can ship. If your extension needs broad host access, explain exactly why in the listing and the UI.',
    folder: 'Engineering',
    tags: ['extensions', 'privacy'],
    metrics: { likes: 1204, reposts: 188, replies: 42, bookmarks: 360 },
  },
  {
    id: '1900000000000000003',
    author: 'jonas',
    date: '2026-12-16T11:40:00.000Z',
    text: 'Local-first software has a simple test: export everything, turn off the network, and open it again. If the data is still there and readable, you built the right thing.',
    folder: 'Engineering',
    tags: ['local-first', 'exports'],
    metrics: { likes: 2310, reposts: 401, replies: 67, bookmarks: 890 },
  },
  {
    id: '1900000000000000004',
    author: 'lin',
    date: '2026-12-15T08:10:00.000Z',
    text: '把 X 书签当知识库最大的误区，是只收藏不回顾。更好的做法：每周挑 10 条，删掉无用的，把真正有用的整理成一条自己的笔记。',
    folder: 'Productivity',
    tags: ['知识管理', '书签'],
    metrics: { likes: 512, reposts: 77, replies: 18, bookmarks: 203 },
  },
  {
    id: '1900000000000000005',
    author: 'devon',
    date: '2026-12-14T19:30:00.000Z',
    text: 'Prompt idea for classification: give the model a fixed taxonomy, ask for JSON only, and require a confidence score. Anything below 0.7 goes to an "Unsorted" queue for a human.',
    folder: 'AI',
    tags: ['llm', 'prompts', 'taxonomy'],
    metrics: { likes: 932, reposts: 140, replies: 25, bookmarks: 410 },
  },
  {
    id: '1900000000000000006',
    author: 'amara',
    date: '2026-12-13T13:00:00.000Z',
    text: 'Good archive UX is mostly good search UX. Three things matter most: instant results, forgiving matching, and showing enough context to decide whether to open the original.',
    folder: 'Design',
    tags: ['search', 'ux'],
    metrics: { likes: 688, reposts: 61, replies: 14, bookmarks: 177 },
  },
  {
    id: '1900000000000000007',
    author: 'sora',
    date: '2026-12-12T07:45:00.000Z',
    text: 'Type scale tip: pick one serif for editorial moments and one sans for dense metadata. Anything more and the page starts arguing with itself.',
    folder: 'Design',
    tags: ['typography', 'systems'],
    metrics: { likes: 1501, reposts: 210, replies: 22, bookmarks: 522 },
    media: [
      {
        type: 'image',
        url: 'https://picsum.photos/seed/nestmark-type/1200/675',
        thumbnailUrl: 'https://picsum.photos/seed/nestmark-type/480/270',
        downloadUrl: 'https://picsum.photos/seed/nestmark-type/1200/675',
        alt: 'A typography specimen layout',
      },
    ],
  },
  {
    id: '1900000000000000008',
    author: 'tom',
    date: '2026-12-11T17:25:00.000Z',
    text: 'Shipping a small tool? Charge nothing for the core, charge for the thing that costs you money to run. That keeps your incentives honest and your users awake at night less often.',
    folder: 'Startups',
    tags: ['pricing', 'open-source'],
    metrics: { likes: 1176, reposts: 167, replies: 55, bookmarks: 301 },
  },
  {
    id: '1900000000000000009',
    author: 'maya',
    date: '2026-12-10T10:15:00.000Z',
    text: 'I replaced my read-later app with a plain Markdown folder. Search is faster, exports are trivial, and nothing disappears when a startup pivots.',
    folder: 'Productivity',
    tags: ['markdown', 'ownership'],
    metrics: { likes: 401, reposts: 38, replies: 9, bookmarks: 112 },
  },
  {
    id: '1900000000000000010',
    author: 'priya',
    date: '2026-12-09T14:50:00.000Z',
    text: 'IndexedDB got a bad reputation because people put 50k documents in one object store and re-read everything on every keystroke. Put the search index in a Web Worker and keep the UI thread boring.',
    folder: 'Engineering',
    tags: ['indexeddb', 'workers', 'performance'],
    metrics: { likes: 764, reposts: 102, replies: 21, bookmarks: 288 },
  },
  {
    id: '1900000000000000011',
    author: 'lin',
    date: '2026-12-08T09:05:00.000Z',
    text: '中文全文搜索比英文多一步：分词。用 Intl.Segmenter 先把中文切成词再建索引，比直接按字符匹配的召回率和可读性都好得多。',
    folder: 'Engineering',
    tags: ['中文搜索', '分词'],
    metrics: { likes: 329, reposts: 45, replies: 12, bookmarks: 150 },
  },
  {
    id: '1900000000000000012',
    author: 'jonas',
    date: '2026-12-07T20:00:00.000Z',
    text: 'A bookmark you cannot find again is just a receipt for your optimism.',
    tags: ['bookmarks'],
    metrics: { likes: 3480, reposts: 812, replies: 94, bookmarks: 1290 },
  },
  {
    id: '1900000000000000013',
    author: 'devon',
    date: '2026-12-06T12:30:00.000Z',
    text: 'A practical AI feature for a bookmark manager: do not build a chatbot. Build a bulk action that assigns folders and writes a one-line summary, then let the user review the diff.',
    folder: 'AI',
    tags: ['agents', 'workflow'],
    metrics: { likes: 845, reposts: 121, replies: 33, bookmarks: 377 },
    media: [
      {
        type: 'video',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        thumbnailUrl: 'https://picsum.photos/seed/nestmark-video/480/270',
        downloadUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        variants: [
          {
            url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
            contentType: 'video/mp4',
            bitrate: 2000000,
          },
        ],
        durationMs: 30000,
        alt: 'Sample video clip',
      },
    ],
  },
  {
    id: '1900000000000000014',
    author: 'amara',
    date: '2026-12-05T16:10:00.000Z',
    text: 'Empty states should teach the next step. "No bookmarks yet" is a dead end. "Import an archive or capture from X to get started" is a product.',
    folder: 'Design',
    tags: ['empty-state', 'onboarding'],
    metrics: { likes: 298, reposts: 24, replies: 6, bookmarks: 88 },
  },
  {
    id: '1900000000000000015',
    author: 'tom',
    date: '2026-12-04T08:40:00.000Z',
    text: 'Distribution for open-source tools is not "post on GitHub and wait". It is docs, comparisons, small free utilities, and showing up where people already complain about the problem.',
    folder: 'Startups',
    tags: ['distribution', 'open-source'],
    metrics: { likes: 921, reposts: 133, replies: 29, bookmarks: 402 },
  },
  {
    id: '1900000000000000016',
    author: 'sora',
    date: '2026-12-03T18:20:00.000Z',
    text: 'Cream background + deep green ink + one warm accent. A small palette makes a utility feel like a desk object instead of a dashboard.',
    folder: 'Design',
    tags: ['color', 'brand'],
    metrics: { likes: 613, reposts: 71, replies: 11, bookmarks: 190 },
  },
  {
    id: '1900000000000000017',
    author: 'maya',
    date: '2026-12-02T11:00:00.000Z',
    text: 'Folder naming tip: name folders after what you will do with the link, not where it came from. "Read on weekend" beats "Twitter links".',
    folder: 'Productivity',
    tags: ['folders', 'habits'],
    metrics: { likes: 377, reposts: 41, replies: 8, bookmarks: 96 },
  },
  {
    id: '1900000000000000018',
    author: 'priya',
    date: '2026-12-01T15:45:00.000Z',
    text: 'When scraping a timeline from the DOM, treat every selector as a hint, not a contract. Keep a parser test with a real saved fixture and fail loudly when X changes its markup.',
    folder: 'Engineering',
    tags: ['testing', 'scraping'],
    metrics: { likes: 542, reposts: 64, replies: 17, bookmarks: 201 },
  },
  {
    id: '1900000000000000019',
    author: 'lin',
    date: '2026-11-30T07:30:00.000Z',
    text: '如果你的工具要处理几万条数据，先把「导入」「索引」「渲染」三件事拆开。导入只负责落盘，索引放到 Worker，列表只渲染屏幕附近的那几十条。',
    folder: 'Engineering',
    tags: ['性能', '架构'],
    metrics: { likes: 460, reposts: 58, replies: 10, bookmarks: 240 },
  },
  {
    id: '1900000000000000020',
    author: 'jonas',
    date: '2026-11-29T19:15:00.000Z',
    text: 'A good export format is a product feature, not a compliance checkbox. If users can take their data to another tool in one click, they trust you with more of it.',
    folder: 'Productivity',
    tags: ['exports', 'trust'],
    metrics: { likes: 1320, reposts: 190, replies: 27, bookmarks: 455 },
  },
  {
    id: '1900000000000000021',
    author: 'devon',
    date: '2026-11-28T13:05:00.000Z',
    text: 'A useful benchmark for local search: time to first result after typing, measured on a 5-year-old laptop with 50k rows. If it needs a loading spinner, it is not done.',
    folder: 'AI',
    tags: ['search', 'benchmarks'],
    metrics: { likes: 705, reposts: 83, replies: 19, bookmarks: 222 },
  },
  {
    id: '1900000000000000022',
    author: 'amara',
    date: '2026-11-27T10:50:00.000Z',
    text: 'Cards work for saved posts because each item is a small decision: open, file, or discard. Keep those three actions within one glance.',
    folder: 'Design',
    tags: ['cards', 'interaction'],
    metrics: { likes: 388, reposts: 36, replies: 7, bookmarks: 104 },
  },
  {
    id: '1900000000000000023',
    author: 'tom',
    date: '2026-11-26T09:25:00.000Z',
    text: 'Open-source note: MIT maximizes adoption and contributions. AGPL protects the hosted version. Pick the one that matches the moat you actually plan to defend.',
    folder: 'Startups',
    tags: ['licensing', 'open-source'],
    metrics: { likes: 812, reposts: 95, replies: 44, bookmarks: 315 },
  },
  {
    id: '1900000000000000024',
    author: 'sora',
    date: '2026-11-25T16:35:00.000Z',
    text: 'Whitespace is not empty space. On a reading-heavy screen it is the thing that tells the eye where one idea ends and the next begins.',
    folder: 'Design',
    tags: ['layout', 'whitespace'],
    metrics: { likes: 1102, reposts: 168, replies: 13, bookmarks: 390 },
  },
  {
    id: '1900000000000000025',
    author: 'maya',
    date: '2026-11-24T08:00:00.000Z',
    text: 'Weekly ritual: open your archive, search for a topic you are currently thinking about, and write three sentences connecting the best two links. That is the whole knowledge system.',
    folder: 'Productivity',
    tags: ['weekly-review', 'notes'],
    metrics: { likes: 456, reposts: 52, replies: 10, bookmarks: 138 },
  },
  {
    id: '1900000000000000026',
    author: 'priya',
    date: '2026-11-23T14:10:00.000Z',
    text: 'Do not run background sync loops in a browser extension. Trigger on an explicit user action, show progress, make it resumable, and never silently retry a request that already failed with a 429.',
    folder: 'Engineering',
    tags: ['extensions', 'rate-limits'],
    metrics: { likes: 689, reposts: 88, replies: 15, bookmarks: 264 },
  },
  {
    id: '1900000000000000027',
    author: 'lin',
    date: '2026-11-22T10:40:00.000Z',
    text: '开源项目的第一版不需要 13 种语言。先把一个语言的高意图页面做到能被人搜到、看懂、愿意安装，再谈规模化。',
    folder: 'Startups',
    tags: ['seo', '开源'],
    metrics: { likes: 275, reposts: 33, replies: 8, bookmarks: 121 },
  },
  {
    id: '1900000000000000028',
    author: 'jonas',
    date: '2026-11-21T18:55:00.000Z',
    text: 'The internet is full of things worth remembering and terrible at letting you find them again. Personal archives are an interface problem before they are a storage problem.',
    folder: 'Reading',
    tags: ['archives', 'information'],
    metrics: { likes: 943, reposts: 152, replies: 24, bookmarks: 368 },
  },
  {
    id: '1900000000000000029',
    author: 'devon',
    date: '2026-11-20T12:15:00.000Z',
    text: 'BYOK is underrated for small tools. The user pays the model provider directly, you never hold their key on a server, and the feature can stay free forever.',
    folder: 'AI',
    tags: ['byok', 'privacy'],
    metrics: { likes: 598, reposts: 74, replies: 16, bookmarks: 231 },
  },
  {
    id: '1900000000000000030',
    author: 'amara',
    date: '2026-11-19T09:30:00.000Z',
    text: 'Accessibility quick win: every icon-only button needs an aria-label and a visible focus ring. Saved-post tools are keyboard tools more often than people admit.',
    folder: 'Design',
    tags: ['accessibility', 'keyboard'],
    metrics: { likes: 411, reposts: 49, replies: 5, bookmarks: 151 },
  },
  {
    id: '1900000000000000031',
    author: 'tom',
    date: '2026-11-18T17:05:00.000Z',
    text: 'Do not ask for a credit card to validate an idea. Ask ten heavy users to export their archive and watch where they struggle. The workaround they already use is your roadmap.',
    folder: 'Startups',
    tags: ['validation', 'research'],
    metrics: { likes: 534, reposts: 60, replies: 20, bookmarks: 182 },
  },
  {
    id: '1900000000000000032',
    author: 'sora',
    date: '2026-11-17T11:20:00.000Z',
    text: 'A 2-column card grid should collapse to one column around 900px. Reading comfort beats density every time.',
    folder: 'Design',
    tags: ['responsive', 'grid'],
    metrics: { likes: 267, reposts: 21, replies: 4, bookmarks: 79 },
  },
  {
    id: '1900000000000000033',
    author: 'maya',
    date: '2026-11-16T08:45:00.000Z',
    text: 'I keep one folder called "Use this week". If a bookmark has not moved there within a month, I let it go. The archive stays useful because it stays small enough to revisit.',
    tags: ['archive', 'curation'],
    metrics: { likes: 356, reposts: 29, replies: 6, bookmarks: 91 },
  },
  {
    id: '1900000000000000034',
    author: 'priya',
    date: '2026-11-15T15:00:00.000Z',
    text: 'SQLite in the browser is ready for serious local apps, but start with the simplest storage that meets your latency target. IndexedDB plus a worker-side index is plenty for tens of thousands of bookmarks.',
    folder: 'Engineering',
    tags: ['sqlite', 'storage'],
    metrics: { likes: 874, reposts: 110, replies: 28, bookmarks: 336 },
  },
  {
    id: '1900000000000000035',
    author: 'lin',
    date: '2026-11-14T09:10:00.000Z',
    text: '把收藏导出成 Markdown 之后，我突然发现自己真正会重读的只有不到两成。导出不是为了搬家，是为了看清自己到底在存什么。',
    folder: 'Reading',
    tags: ['markdown', '复盘'],
    metrics: { likes: 389, reposts: 47, replies: 11, bookmarks: 143 },
  },
  {
    id: '1900000000000000036',
    author: 'jonas',
    date: '2026-11-13T19:40:00.000Z',
    text: 'Maintenance is a feature. A tool that still opens your archive in three years is worth more than one that saves you ten seconds today.',
    folder: 'Engineering',
    tags: ['maintenance', 'durability'],
    metrics: { likes: 1021, reposts: 137, replies: 18, bookmarks: 370 },
  },
];

export function createDemoArchive(now: Date = new Date()): Archive {
  const items: ArchiveItem[] = SEEDS.map((seed) => {
    const author = AUTHORS[seed.author];
    const item: ArchiveItem = {
      id: seed.id,
      url: tweetUrl(author.handle, seed.id),
      author: { ...author },
      text: seed.text,
      createdAt: seed.date,
      capturedAt: now.toISOString(),
      media: [],
      source: seed.source ?? 'demo',
    };
    if (seed.folder) item.folder = seed.folder;
    if (seed.tags) item.tags = seed.tags;
    if (seed.metrics) item.metrics = seed.metrics;
    if (seed.media) item.media = seed.media;
    return item;
  });

  return createArchive(items, {
    source: 'demo',
    generator: 'nestmark-demo/0.1.0',
    exportedAt: now.toISOString(),
    meta: { note: 'Sample archive generated locally by Nestmark.' },
  });
}

export const DEMO_ARCHIVE_COUNT = SEEDS.length;
