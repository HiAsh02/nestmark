import MiniSearch from 'minisearch';
import type { ArchiveItem } from '@nestmark/core';
import { getAllItems } from './db';
import { processTerm, tokenize } from './tokenize';
import type {
  LibraryStats,
  SearchQuery,
  SearchResult,
  WorkerRequest,
  WorkerResponse,
} from './search-types';

interface SearchDoc {
  id: string;
  text: string;
  authorName: string;
  authorHandle: string;
  folder: string;
  tags: string;
}

interface ItemMeta {
  id: string;
  createdAtMs: number;
  folder: string | null;
  source: string;
  hasMedia: boolean;
  authorHandle: string;
}

interface MiniHit {
  id: string;
  score: number;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const REBUILD_BATCH = 1200;
const EMPTY_STATS: LibraryStats = {
  total: 0,
  withMedia: 0,
  folders: {},
  sources: {},
  authors: 0,
};

function post(message: WorkerResponse): void {
  ctx.postMessage(message);
}

function createIndex(): MiniSearch<SearchDoc> {
  return new MiniSearch<SearchDoc>({
    idField: 'id',
    fields: ['text', 'authorName', 'authorHandle', 'folder', 'tags'],
    storeFields: [],
    tokenize: (text) => tokenize(text),
    processTerm: (term) => processTerm(term),
    searchOptions: {
      boost: { text: 2.4, authorHandle: 2.2, authorName: 1.6, folder: 1.4, tags: 1.2 },
      prefix: true,
      fuzzy: 0.2,
    },
  });
}

function toDoc(item: ArchiveItem): SearchDoc {
  return {
    id: item.id,
    text: item.text,
    authorName: item.author.name,
    authorHandle: item.author.handle,
    folder: item.folder ?? '',
    tags: (item.tags ?? []).join(' '),
  };
}

function toMeta(item: ArchiveItem): ItemMeta {
  const parsed = Date.parse(item.createdAt ?? item.capturedAt);
  return {
    id: item.id,
    createdAtMs: Number.isFinite(parsed) ? parsed : 0,
    folder: item.folder ?? null,
    source: item.source,
    hasMedia: item.media.length > 0,
    authorHandle: item.author.handle,
  };
}

let index = createIndex();
let metaById = new Map<string, ItemMeta>();
let stats: LibraryStats = EMPTY_STATS;
let sortedNewest: string[] | null = null;
let sortedOldest: string[] | null = null;
let cachedKey = '';
let cachedIds: string[] = [];
let cachedScores: Map<string, number> | null = null;

function invalidateDerived(): void {
  sortedNewest = null;
  sortedOldest = null;
  cachedKey = '';
  cachedIds = [];
  cachedScores = null;
}

function computeStats(): LibraryStats {
  const folders: Record<string, number> = Object.create(null);
  const sources: Record<string, number> = {};
  const authors = new Set<string>();
  let withMedia = 0;

  for (const meta of metaById.values()) {
    const folder = meta.folder ?? 'Unsorted';
    folders[folder] = (folders[folder] ?? 0) + 1;
    sources[meta.source] = (sources[meta.source] ?? 0) + 1;
    authors.add(meta.authorHandle);
    if (meta.hasMedia) withMedia += 1;
  }

  return { total: metaById.size, withMedia, folders, sources, authors: authors.size };
}

function ensureSorted(): void {
  if (sortedNewest) return;
  const ids = [...metaById.keys()];
  ids.sort((a, b) => {
    const metaA = metaById.get(a);
    const metaB = metaById.get(b);
    const delta = (metaB?.createdAtMs ?? 0) - (metaA?.createdAtMs ?? 0);
    if (delta !== 0) return delta;
    return b.localeCompare(a);
  });
  sortedNewest = ids;
  sortedOldest = [...ids].reverse();
}

function matchesFilters(meta: ItemMeta, query: SearchQuery): boolean {
  if (query.folder !== null && (meta.folder ?? 'Unsorted') !== query.folder) return false;
  if (query.source !== null && meta.source !== query.source) return false;
  if (query.mediaOnly && !meta.hasMedia) return false;
  return true;
}

function runSearch(query: SearchQuery): SearchResult {
  const startedAt = performance.now();
  const text = query.query.trim();
  const sort: SearchQuery['sort'] = text ? query.sort : query.sort === 'oldest' ? 'oldest' : 'newest';
  const cacheKey = JSON.stringify([
    text.toLowerCase(),
    query.folder,
    query.source,
    query.mediaOnly,
    sort,
  ]);

  if (cacheKey !== cachedKey) {
    if (!text) {
      ensureSorted();
      const ordered = sort === 'oldest' ? sortedOldest ?? [] : sortedNewest ?? [];
      cachedIds = ordered.filter((id) => {
        const meta = metaById.get(id);
        return Boolean(meta && matchesFilters(meta, query));
      });
      cachedScores = null;
    } else {
      const hits = index.search(text, {
        filter: (result) => {
          const meta = metaById.get(String(result.id));
          return Boolean(meta && matchesFilters(meta, query));
        },
      }) as unknown as MiniHit[];

      if (sort !== 'relevance') {
        hits.sort((a, b) => {
          const metaA = metaById.get(a.id);
          const metaB = metaById.get(b.id);
          const delta =
            sort === 'newest'
              ? (metaB?.createdAtMs ?? 0) - (metaA?.createdAtMs ?? 0)
              : (metaA?.createdAtMs ?? 0) - (metaB?.createdAtMs ?? 0);
          if (delta !== 0) return delta;
          return b.id.localeCompare(a.id);
        });
      }

      cachedIds = hits.map((hit) => hit.id);
      cachedScores = new Map(hits.map((hit) => [hit.id, hit.score]));
    }
    cachedKey = cacheKey;
  }

  const offset = Math.max(0, query.offset);
  const limit = Math.max(0, query.limit);
  const ids = cachedIds.slice(offset, offset + limit);

  return {
    total: cachedIds.length,
    ids,
    offset,
    tookMs: Math.round((performance.now() - startedAt) * 10) / 10,
  };
}

async function rebuild(requestId: number): Promise<void> {
  index = createIndex();
  metaById = new Map();
  invalidateDerived();

  const items = await getAllItems();
  const total = items.length;
  post({ type: 'progress', indexed: 0, total });

  for (let start = 0; start < total; start += REBUILD_BATCH) {
    const batch = items.slice(start, start + REBUILD_BATCH);
    for (const item of batch) {
      index.add(toDoc(item));
      metaById.set(item.id, toMeta(item));
    }
    post({ type: 'progress', indexed: Math.min(total, start + batch.length), total });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  stats = computeStats();
  post({ type: 'ready', requestId, total, stats });
}

function upsert(items: ArchiveItem[], requestId: number): void {
  for (const item of items) {
    if (index.has(item.id)) index.discard(item.id);
    index.add(toDoc(item));
    metaById.set(item.id, toMeta(item));
  }
  invalidateDerived();
  stats = computeStats();
  post({ type: 'stats', requestId, stats });
}

function remove(id: string, requestId: number): void {
  if (index.has(id)) index.discard(id);
  metaById.delete(id);
  invalidateDerived();
  stats = computeStats();
  post({ type: 'stats', requestId, stats });
}

async function handle(request: WorkerRequest): Promise<void> {
  switch (request.type) {
    case 'rebuild':
      await rebuild(request.requestId);
      return;
    case 'upsert':
      upsert(request.items, request.requestId);
      return;
    case 'remove':
      remove(request.id, request.requestId);
      return;
    case 'search': {
      const result = runSearch(request);
      post({ type: 'result', requestId: request.requestId, ...result });
      return;
    }
    default:
      post({ type: 'error', message: 'Unknown worker request.' });
  }
}

// Rebuild yields between batches. Queue later messages until its index is complete.
let pending: Promise<void> | undefined;
ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  const task = pending ? pending.then(() => handle(request)) : handle(request);
  const settled = task.catch((error: unknown) => {
    post({
      type: 'error',
      requestId: request.requestId,
      message: error instanceof Error ? error.message : String(error),
    });
  });
  if (pending || request.type === 'rebuild') {
    pending = settled;
    void settled.then(() => {
      if (pending === settled) pending = undefined;
    });
  }
};
