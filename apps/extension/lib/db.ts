import { mergeItems, type ArchiveItem } from '@nestmark/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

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
}

const DB_NAME = 'nestmark-extension';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<NestmarkExtensionDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<NestmarkExtensionDB>> {
  if (!dbPromise) {
    dbPromise = openDB<NestmarkExtensionDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const items = db.createObjectStore('items', { keyPath: 'id' });
        items.createIndex('by-createdAt', 'createdAt');
        items.createIndex('by-folder', 'folder');
        db.createObjectStore('meta', { keyPath: 'key' });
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

export async function countItems(): Promise<number> {
  const db = await getDb();
  return db.count('items');
}

export async function clearItems(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['items', 'meta'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('meta').delete('lastSync');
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
