import type { ArchiveItem } from '@nestmark/core';

export type SortMode = 'relevance' | 'newest' | 'oldest';

export interface SearchQuery {
  query: string;
  folder: string | null;
  source: string | null;
  mediaOnly: boolean;
  sort: SortMode;
  offset: number;
  limit: number;
}

export interface LibraryStats {
  total: number;
  withMedia: number;
  folders: Record<string, number>;
  sources: Record<string, number>;
  authors: number;
}

export interface SearchResult {
  total: number;
  ids: string[];
  offset: number;
  tookMs: number;
}

export type WorkerRequest =
  | { type: 'rebuild'; requestId: number }
  | { type: 'upsert'; requestId: number; items: ArchiveItem[] }
  | { type: 'remove'; requestId: number; id: string }
  | ({ type: 'search'; requestId: number } & SearchQuery);

export type WorkerResponse =
  | { type: 'progress'; indexed: number; total: number }
  | { type: 'ready'; requestId: number; total: number; stats: LibraryStats }
  | { type: 'stats'; requestId: number; stats: LibraryStats }
  | { type: 'result'; requestId: number; total: number; ids: string[]; offset: number; tookMs: number }
  | { type: 'error'; requestId?: number; message: string };
