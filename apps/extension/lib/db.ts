import {
  mergeItems,
  mergeMediaLists,
  type ArchiveItem,
  type MediaItem,
} from '@nestmark/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface MediaCacheEntry {
  tweetId: string;
  media: MediaItem[];
  capturedAt: string;
  source: 'graphql' | 'syndication';
}

interface NestmarkExtensionDB extends DBSchema {
  items: {
    key: string;
    value: ArchiveItem;
    indexes: {
      'by-createdAt': string;
      'by-folder': string;
    };
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
  media: {
    key: string;
    value: MediaCacheEntry;
  };
}

const DB_NAME = 'nestmark-extension';
const DB_VERSION = 2;

export const LIBRARY_CHANNEL = 'nestmark-archive-changed';

// Workers cannot write localStorage. Signal only after the transaction commits.
export function notifyWorkspace(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(LIBRARY_CHANNEL);
    channel.postMessage('refresh');
    channel.close();
  } catch {
    // Reopening the library always reads directly from IndexedDB.
  }
}

let dbPromise: Promise<IDBPDatabase<NestmarkExtensionDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<NestmarkExtensionDB>> {
  if (!dbPromise) {
    dbPromise = openDB<NestmarkExtensionDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const items = db.createObjectStore('items', { keyPath: 'id' });
          items.createIndex('by-createdAt', 'createdAt');
          items.createIndex('by-folder', 'folder');
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (oldVersion < 2) {
          db.createObjectStore('media', { keyPath: 'tweetId' });
        }
      },
    });
  }
  return dbPromise;
}

export interface UpsertResult {
  added: number;
  updated: number;
  total: number;
}

/**
 * Upserts a batch in a single transaction. Existing folder/tags survive
 * re-syncs because merging happens inside the transaction before writing.
 */
export async function upsertItems(incoming: ArchiveItem[], runId?: string): Promise<UpsertResult> {
  if (incoming.length === 0) {
    const db = await getDb();
    return { added: 0, updated: 0, total: await db.count('items') };
  }

  const db = await getDb();
  const tx = db.transaction(['items', 'meta'], 'readwrite');
  const store = tx.objectStore('items');
  if (runId && (await tx.objectStore('meta').get('activeRun'))?.value !== runId) {
    throw new Error('The library was cleared or the sync expired.');
  }
  let added = 0;
  let updated = 0;

  for (const item of incoming) {
    const existing = await store.get(item.id);
    if (existing) {
      const result = mergeItems([existing], [item]);
      if (result.updated && result.items[0]) await store.put(result.items[0]);
      updated += result.updated;
    } else {
      await store.put(item);
      added += 1;
    }
  }

  await tx.done;
  return { added, updated, total: await db.count('items') };
}

export async function finishSync(
  runId: string,
  status: 'complete' | 'stopped' | 'error',
  summary: { at: string; captured: number; added: number; updated: number; scrolls: number; message: string },
): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction('meta', 'readwrite');
  if ((await tx.store.get('activeRun'))?.value !== runId) return false;
  await tx.store.delete('activeRun');
  await tx.store.put({ key: 'lastAttempt', value: { ...summary, status } });
  if (status === 'complete') await tx.store.put({ key: 'lastSync', value: summary });
  await tx.done;
  notifyWorkspace();
  return true;
}

export async function getAllItems(): Promise<ArchiveItem[]> {
  const db = await getDb();
  return db.getAll('items');
}

export async function getItem(id: string): Promise<ArchiveItem | undefined> {
  const db = await getDb();
  return db.get('items', id);
}

export async function countItems(): Promise<number> {
  const db = await getDb();
  return db.count('items');
}

export async function clearItems(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['items', 'meta', 'media'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('meta').clear();
  await tx.objectStore('media').clear();
  await tx.done;
  notifyWorkspace();
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getDb();
  const entry = await db.get('meta', key);
  return entry?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}

export async function getCachedMedia(tweetId: string): Promise<MediaCacheEntry | undefined> {
  const db = await getDb();
  return db.get('media', tweetId);
}

export async function putCachedMedia(entry: MediaCacheEntry): Promise<void> {
  const db = await getDb();
  await db.put('media', entry);
}

/**
 * Enriches an existing library item with resolved/captured media without
 * losing link cards or replacing richer media with a poster placeholder.
 */
export async function updateItemMedia(
  tweetId: string,
  media: MediaItem[],
  source: MediaCacheEntry['source'] = 'graphql',
): Promise<ArchiveItem | null> {
  if (media.length === 0) return null;
  const db = await getDb();
  const tx = db.transaction(['items', 'media'], 'readwrite');
  const items = tx.objectStore('items');
  const existing = await items.get(tweetId);
  if (!existing) return null;
  const updated: ArchiveItem = {
    ...existing,
    media: mergeMediaLists(existing.media, media),
  };
  await items.put(updated);
  await tx.objectStore('media').put({
    tweetId, source, capturedAt: new Date().toISOString(), media: updated.media,
  });
  await tx.done;
  return updated;
}
