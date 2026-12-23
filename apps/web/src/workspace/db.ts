import {
  mergeItems,
  type ArchiveItem,
} from '@nestmark/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

interface LibraryDB extends DBSchema {
  items: {
    key: string;
    value: ArchiveItem;
    indexes: {
      'by-createdAt': string;
      'by-folder': string;
      'by-source': string;
    };
  };
}

const DB_NAME = 'nestmark-web';
const DB_VERSION = 1;
const IMPORT_BATCH_SIZE = 400;

let dbPromise: Promise<IDBPDatabase<LibraryDB>> | null = null;

export function openLibraryDb(): Promise<IDBPDatabase<LibraryDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LibraryDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore('items', { keyPath: 'id' });
        store.createIndex('by-createdAt', 'createdAt');
        store.createIndex('by-folder', 'folder');
        store.createIndex('by-source', 'source');
      },
    });
  }
  return dbPromise;
}

export async function getAllItems(): Promise<ArchiveItem[]> {
  const db = await openLibraryDb();
  return db.getAll('items');
}

/** Returns items in the exact order of the requested ids (missing ids are skipped). */
export async function getItems(ids: string[]): Promise<ArchiveItem[]> {
  if (ids.length === 0) return [];
  const db = await openLibraryDb();
  const tx = db.transaction('items', 'readonly');
  const rows = await Promise.all(ids.map((id) => tx.store.get(id)));
  await tx.done;
  return rows.filter((item): item is ArchiveItem => Boolean(item));
}

export async function countItems(): Promise<number> {
  const db = await openLibraryDb();
  return db.count('items');
}

export interface ImportResult {
  added: number;
  updated: number;
  total: number;
}

/**
 * Merges items into the local library in batches. Re-importing the same archive
 * preserves folders and tags that were added locally.
 */
export async function importItems(
  incoming: ArchiveItem[],
  onProgress?: (processed: number, total: number) => void,
): Promise<ImportResult> {
  const db = await openLibraryDb();
  const totalIncoming = incoming.length;
  let added = 0;
  let updated = 0;

  for (let start = 0; start < totalIncoming; start += IMPORT_BATCH_SIZE) {
    const batch = incoming.slice(start, start + IMPORT_BATCH_SIZE);
    const tx = db.transaction('items', 'readwrite');
    for (const item of batch) {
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
    onProgress?.(Math.min(totalIncoming, start + batch.length), totalIncoming);
  }

  return { added, updated, total: await db.count('items') };
}

export async function updateItemFolder(
  id: string,
  folder: string | null,
): Promise<ArchiveItem | null> {
  const db = await openLibraryDb();
  const existing = await db.get('items', id);
  if (!existing) return null;
  const updated: ArchiveItem = { ...existing };
  const cleanFolder = folder?.trim();
  if (cleanFolder) updated.folder = cleanFolder.slice(0, 80);
  else delete updated.folder;
  await db.put('items', updated);
  return updated;
}

export async function deleteItem(id: string): Promise<void> {
  const db = await openLibraryDb();
  await db.delete('items', id);
}

export async function clearLibrary(): Promise<void> {
  const db = await openLibraryDb();
  await db.clear('items');
}
