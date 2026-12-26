import { getDb, LIBRARY_CHANNEL, upsertItems } from '../../../extension/lib/db';
import { embedded } from './environment';
import { createDemoArchive, mergeItems, type ArchiveItem } from '@nestmark/core';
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
const sampleIds = new Set(createDemoArchive().items.map((item) => item.id));
const isSample = (item: ArchiveItem) => item.source === 'demo' && sampleIds.has(item.id);

// Only signal a change, without including bookmark data in the notification.
const CHANGE_KEY = 'nestmark.library.revision';
function notifyChange(): void {
  try {
    localStorage.setItem(CHANGE_KEY, `${Date.now()}-${Math.random()}`);
  } catch {
    // Storage events may be unavailable in private browsing.
  }
}

export function watchLibrary(onChange: () => void): () => void {
  const storage = (event: StorageEvent) => {
    if (event.key === CHANGE_KEY || event.key === null) onChange();
  };
  window.addEventListener('storage', storage);
  const updates =
    embedded && typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(LIBRARY_CHANNEL)
      : null;
  if (updates) updates.onmessage = onChange;
  return () => {
    updates?.close();
    window.removeEventListener('storage', storage);
  };
}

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
  if (embedded) return (await getDb()).getAll('items');
  return (await openLibraryDb()).getAll('items');
}

/** Returns items in the exact order of the requested ids (missing ids are skipped). */
export async function getItems(ids: string[]): Promise<ArchiveItem[]> {
  if (ids.length === 0) return [];
  const tx = embedded
    ? (await getDb()).transaction('items', 'readonly')
    : (await openLibraryDb()).transaction('items', 'readonly');
  const rows = await Promise.all(ids.map((id) => tx.store.get(id)));
  await tx.done;
  return rows.filter((item): item is ArchiveItem => Boolean(item));
}

export async function countItems(): Promise<number> {
  if (embedded) return (await getDb()).count('items');
  return (await openLibraryDb()).count('items');
}

export interface ImportResult {
  added: number;
  updated: number;
  unchanged: number;
  total: number;
}

// Progress is provisional. All batches and the removal of built-in samples
// commit together, so a failure never exposes half an import to other tabs.
export async function importItems(
  incoming: ArchiveItem[],
  onProgress?: (processed: number, total: number) => void,
): Promise<ImportResult> {
  const real = incoming.filter((item) => !isSample(item));
  if (embedded) {
    if (!real.length) throw new Error('Choose a backup of your own bookmarks.');
    const result = await upsertItems(real);
    notifyChange();
    return { ...result, unchanged: real.length - result.added - result.updated };
  }
  const db = await openLibraryDb();
  const records = real.length ? real : incoming;
  const tx = db.transaction('items', 'readwrite');
  let added = 0;
  let updated = 0;
  let removed = 0;
  try {
    const demoKeys = await tx.store.index('by-source').getAllKeys('demo');
    const samples = demoKeys.filter((key) => sampleIds.has(key));
    if (real.length) {
      for (const key of samples) await tx.store.delete(key);
      removed = samples.length;
    } else if (records.length && (await tx.store.count()) > samples.length) {
      throw new Error('Sample bookmarks can only be loaded into an empty workspace.');
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i]!;
      const existing = await tx.store.get(item.id);
      if (existing) {
        const result = mergeItems([existing], [item]);
        if (result.updated && result.items[0]) await tx.store.put(result.items[0]);
        updated += result.updated;
      } else {
        await tx.store.put(item);
        added += 1;
      }
      if ((i + 1) % IMPORT_BATCH_SIZE === 0 || i + 1 === records.length) {
        onProgress?.(i + 1, records.length);
      }
    }
    const total = await tx.store.count();
    await tx.done;
    if (added || updated || removed) notifyChange();
    return { added, updated, unchanged: records.length - added - updated, total };
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* The database may already have aborted. */
    }
    await tx.done.catch(() => undefined);
    throw error;
  }
}

interface FolderChange {
  id: string;
  folder: string | null;
  expected?: ArchiveItem;
}

// Check reviewed assignments against the current rows in the write transaction.
export async function updateFolders(changes: FolderChange[]): Promise<ArchiveItem[]> {
  const tx = embedded
    ? (await getDb()).transaction('items', 'readwrite')
    : (await openLibraryDb()).transaction('items', 'readwrite');
  const rows: ArchiveItem[] = [];
  for (const { id, folder, expected } of changes) {
    const existing = await tx.store.get(id);
    if (
      !existing ||
      (expected &&
        (existing.folder !== expected.folder ||
          existing.folderCleared !== expected.folderCleared ||
          existing.text !== expected.text))
    )
      continue;
    const cleanFolder = folder?.trim();
    if (cleanFolder) {
      existing.folder = cleanFolder.slice(0, 80);
      delete existing.folderCleared;
    } else {
      delete existing.folder;
      existing.folderCleared = true;
    }
    await tx.store.put(existing);
    rows.push(existing);
  }
  await tx.done;
  if (rows.length) notifyChange();
  return rows;
}

export async function updateItemFolder(
  id: string,
  folder: string | null,
): Promise<ArchiveItem | null> {
  const rows = await updateFolders([{ id, folder }]);
  return rows[0] ?? null;
}

export async function deleteItem(id: string): Promise<void> {
  if (embedded) {
    const tx = (await getDb()).transaction(['items', 'media'], 'readwrite');
    await tx.objectStore('items').delete(id);
    await tx.objectStore('media').delete(id);
    await tx.done;
  } else {
    await (await openLibraryDb()).delete('items', id);
  }
  notifyChange();
}

export async function clearLibrary(): Promise<void> {
  if (embedded) throw new Error('Use the extension popup to clear its library.');
  const db = await openLibraryDb();
  await db.clear('items');
  notifyChange();
}
