import { useState } from 'react';
import {
  ArchiveFormatError,
  createDemoArchive,
  parseArchiveText,
  type Archive,
} from '@nestmark/core';
import { clearLibrary, importItems } from './db';
import type { BusyState, PendingImport } from './ArchiveDialogs';
import { formatNumber } from './format';
import type { Library } from './useLibrary';

export function useArchive(
  { refreshAfterLibraryChange, clearFilters, setSort, setError }: Library,
  showToast: (message: string) => void,
) {
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [busy, setBusy] = useState<BusyState | null>(null);
  async function processFile(file: File) {
    if (file.size > 250 * 1024 * 1024) {
      showToast('That file is larger than 250 MB. Split the archive and import it in parts.');
      return;
    }
    setBusy({ label: 'Reading archive…', processed: 0, total: 0 });
    try {
      const text = await file.text();
      const { archive, warnings } = parseArchiveText(text);
      if (archive.items.length === 0) {
        showToast(warnings[0] ?? 'No valid bookmarks were found in that file.');
        return;
      }
      setPendingImport({ archive, warnings, fileName: file.name });
    } catch (err) {
      showToast(
        err instanceof ArchiveFormatError
          ? err.message
          : 'Could not read that file. Choose a Nestmark JSON export.',
      );
    } finally {
      setBusy(null);
    }
  }

  async function runImport(archive: Archive, sample = false) {
    setPendingImport(null);
    setBusy({ label: 'Importing bookmarks…', processed: 0, total: archive.items.length });
    let committed = false;
    try {
      const result = await importItems(archive.items, (processed, total) => {
        setBusy({ label: 'Importing bookmarks…', processed, total });
      });
      committed = true;
      clearFilters();
      setBusy({ label: 'Indexing bookmarks on this device…', processed: 0, total: 0 });
      await refreshAfterLibraryChange();
      if (!sample)
        showToast(
          `${formatNumber(result.added)} new · ${formatNumber(result.updated)} updated · ${formatNumber(result.unchanged)} unchanged. ${formatNumber(result.total)} in your library.`,
        );
    } catch (err) {
      if (committed) setError('Import saved. Reload to rebuild the search index.');
      else showToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  }

  function loadDemo() {
    void runImport(createDemoArchive(), true);
  }

  async function clear() {
    const confirmed = window.confirm(
      'Clear this web workspace? Extension data and AI settings are separate. Export a backup first to keep these bookmarks.',
    );
    if (!confirmed) return;
    setBusy({ label: 'Clearing local library…', processed: 0, total: 0 });
    try {
      await clearLibrary();
      clearFilters();
      setSort('relevance');
      await refreshAfterLibraryChange();
      showToast('Local library cleared.');
    } catch (err) {
      showToast(`Could not clear the library: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  }

  return {
    busy,
    pendingImport,
    close: () => setPendingImport(null),
    processFile,
    runImport,
    loadDemo,
    clear,
  };
}
