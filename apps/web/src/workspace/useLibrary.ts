import { embedded } from './environment';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useResults } from './useResults';
import { deleteItem, updateItemFolder, watchLibrary } from './db';
import { SearchClient } from './search-client';
import type { LibraryStats, SortMode } from './search-types';

export function useLibrary(showToast: (text: string) => void, onExternalChange: () => void) {
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [indexProgress, setIndexProgress] = useState<{ indexed: number; total: number } | null>(
    null,
  );

  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [mediaOnly, setMediaOnly] = useState(false);
  const [sort, setSort] = useState<SortMode>('relevance');
  const [dataVersion, setDataVersion] = useState(0);

  const [client, setClient] = useState<SearchClient | null>(null);
  const filters = useMemo(
    () => ({ query: debouncedQuery, folder, source, mediaOnly, sort }),
    [debouncedQuery, folder, source, mediaOnly, sort],
  );
  const {
    invalidate,
    collect: readSelection,
    ...results
  } = useResults(loading || error ? null : client, filters, dataVersion, showToast);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(queryInput), 160);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  // Boot the on-device search index once.
  useEffect(() => {
    const client = new SearchClient();
    setClient(client);
    client.onProgress = (indexed, total) => setIndexProgress({ indexed, total });
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        const { stats: initialStats } = await client.rebuild();
        if (cancelled) return;
        setStats(initialStats);
        setIndexProgress(null);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not open the local search index.');
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      client.dispose();
    };
  }, []);

  // Drop filters whose last matching record was removed.
  useEffect(() => {
    if (!stats) return;
    if (folder !== null && !Object.hasOwn(stats.folders, folder)) setFolder(null);
    if (source !== null && !Object.hasOwn(stats.sources, source)) setSource(null);
  }, [stats, folder, source]);

  const refreshAfterLibraryChange = useCallback(async () => {
    if (!client) return;
    setIndexProgress({ indexed: 0, total: 0 });
    try {
      const { stats: nextStats } = await client.rebuild();
      setStats(nextStats);
      setDataVersion((value) => value + 1);
    } finally {
      setIndexProgress(null);
    }
  }, [client]);

  useEffect(
    () =>
      watchLibrary(() => {
        invalidate();
        onExternalChange();
        void refreshAfterLibraryChange().catch(() =>
          setError('The library changed. Reload to refresh the search index.'),
        );
      }),
    [invalidate, refreshAfterLibraryChange, onExternalChange],
  );

  const handleFolderChange = useCallback(
    async (id: string, nextFolder: string | null) => {
      try {
        const updated = await updateItemFolder(id, nextFolder);
        if (!updated) return;
        if (client) {
          const nextStats = await client.upsert([updated]);
          setStats(nextStats);
        }
        setDataVersion((value) => value + 1);
      } catch (err) {
        showToast(`Could not update folder: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [client, showToast],
  );

  const handleRequestNewFolder = useCallback(
    (id: string) => {
      const raw = window.prompt('New folder name');
      const name = raw?.trim();
      if (!name) return;
      if (['unsorted', '__new__'].includes(name.toLowerCase())) {
        showToast('That name is reserved. Choose another folder name.');
        return;
      }
      if (name.length > 80) {
        showToast('Folder names are limited to 80 characters.');
        return;
      }
      void handleFolderChange(id, name);
    },
    [handleFolderChange, showToast],
  );

  const handleRemove = useCallback(
    async (id: string) => {
      try {
        if (
          !window.confirm(
            embedded
              ? 'Remove this bookmark and its media links from the extension? It stays on X and can return on the next sync.'
              : 'Remove this bookmark from the web workspace? The extension and X will keep their copies.',
          )
        )
          return;
        await deleteItem(id);
        if (client) {
          const nextStats = await client.remove(id);
          setStats(nextStats);
        }
        setDataVersion((value) => value + 1);
      } catch (err) {
        showToast(`Could not remove bookmark: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [client, showToast],
  );

  const clearFilters = useCallback(() => {
    setQueryInput('');
    setDebouncedQuery('');
    setFolder(null);
    setSource(null);
    setMediaOnly(false);
  }, []);

  const folderList = useMemo(() => {
    if (!stats) return [];
    const named = Object.keys(stats.folders)
      .filter((name) => name !== 'Unsorted')
      .sort((a, b) => a.localeCompare(b));
    if (stats.folders.Unsorted) named.push('Unsorted');
    return named;
  }, [stats]);

  const sourceList = useMemo(() => {
    if (!stats) return [];
    return Object.keys(stats.sources).sort((a, b) => a.localeCompare(b));
  }, [stats]);

  const foldersForSelect = useMemo(
    () => folderList.filter((name) => name !== 'Unsorted'),
    [folderList],
  );

  const hasQuery = debouncedQuery.trim().length > 0;
  const activeSort: SortMode = hasQuery ? sort : sort === 'oldest' ? 'oldest' : 'newest';
  const hasActiveFilters =
    queryInput.trim().length > 0 || folder !== null || source !== null || mediaOnly;

  function collect(all: boolean) {
    if (!all && queryInput !== debouncedQuery) throw new Error('Wait for search to finish.');
    return readSelection(all, all ? (stats?.total ?? 0) : results.resultTotal);
  }
  return {
    stats,
    loading,
    error,
    setError,
    indexProgress,
    queryInput,
    setQueryInput,
    debouncedQuery,
    folder,
    setFolder,
    source,
    setSource,
    mediaOnly,
    setMediaOnly,
    activeSort,
    setSort,
    hasQuery,
    hasActiveFilters,
    ...results,
    clearFilters,
    folderList,
    sourceList,
    foldersForSelect,
    refreshAfterLibraryChange,
    handleFolderChange,
    handleRequestNewFolder,
    handleRemove,
    collect,
  };
}

export type Library = ReturnType<typeof useLibrary>;
