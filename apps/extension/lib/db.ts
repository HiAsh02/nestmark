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
export async function upsertItems(incoming: ArchiveItem[]): Promise<UpsertResult> {
  if (incoming.length === 0) {
    const db = await getDb();
    return { added: 0, updated: 0, total: await db.count('items') };
  }

  const db = await getDb();
  const tx = db.transaction('items', 'readwrite');
  let added = 0;
  let updated = 0;

  for (const item of incoming) {
    const existing = await tx.store.get(item.id);
    if (existing) {
      const merged = mergeItems([existing], [item]).items[0];
      if (merged) await tx.store.put(merged);
      updated += 1;
    } else {
      await tx.store.put(item);
      added += 1;
    }
  }

  await tx.done;
  return { added, updated, total: await db.count('items') };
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
): Promise<ArchiveItem | null> {
  if (media.length === 0) return null;
  const db = await getDb();
  const existing = await db.get('items', tweetId);
  if (!existing) return null;
  const updated: ArchiveItem = {
    ...existing,
    media: mergeMediaLists(existing.media, media),
  };
  await db.put('items', updated);
  return updated;
}
