import type { ArchiveItem } from '@nestmark/core';
import type {
  LibraryStats,
  SearchQuery,
  SearchResult,
  WorkerRequest,
  WorkerResponse,
} from './search-types';

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

export class SearchClient {
  private readonly worker: Worker;
  private nextRequestId = 1;
  private readonly pending = new Map<number, Pending>();
  onProgress?: (indexed: number, total: number) => void;

  constructor() {
    this.worker = new Worker(new URL('./search.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      this.handleMessage(event.data);
    };
    this.worker.onerror = (event) => {
      const error = new Error(event.message || 'The search worker crashed.');
      for (const request of this.pending.values()) request.reject(error);
      this.pending.clear();
    };
  }

  private handleMessage(message: WorkerResponse): void {
    if (message.type === 'progress') {
      this.onProgress?.(message.indexed, message.total);
      return;
    }
    if (message.type === 'error') {
      if (message.requestId === undefined) return;
      const pending = this.pending.get(message.requestId);
      if (!pending) return;
      this.pending.delete(message.requestId);
      pending.reject(new Error(message.message));
      return;
    }

    const pending = this.pending.get(message.requestId);
    if (!pending) return;
    this.pending.delete(message.requestId);

    if (message.type === 'ready') {
      pending.resolve({ total: message.total, stats: message.stats });
    } else if (message.type === 'stats') {
      pending.resolve(message.stats);
    } else {
      pending.resolve({
        total: message.total,
        ids: message.ids,
        offset: message.offset,
        tookMs: message.tookMs,
      });
    }
  }

  private call<T>(message: WorkerRequest): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.pending.set(message.requestId, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.worker.postMessage(message);
    });
  }

  rebuild(): Promise<{ total: number; stats: LibraryStats }> {
    return this.call({ type: 'rebuild', requestId: this.nextRequestId++ });
  }

  upsert(items: ArchiveItem[]): Promise<LibraryStats> {
    return this.call({ type: 'upsert', requestId: this.nextRequestId++, items });
  }

  remove(id: string): Promise<LibraryStats> {
    return this.call({ type: 'remove', requestId: this.nextRequestId++, id });
  }

  search(query: SearchQuery): Promise<SearchResult> {
    return this.call({ type: 'search', requestId: this.nextRequestId++, ...query });
  }

  dispose(): void {
    this.worker.terminate();
    for (const request of this.pending.values()) {
      request.reject(new Error('Search client disposed.'));
    }
    this.pending.clear();
  }
}
