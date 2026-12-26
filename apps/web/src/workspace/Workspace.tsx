import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  ArchiveFormatError,
  createArchive,
  createDemoArchive,
  parseArchiveText,
  toCsv,
  toJson,
  toMarkdown,
  type Archive,
  type ArchiveItem,
} from '@nestmark/core';
import { Dropdown } from '../components/Dropdown';
import { Logo } from '../components/Logo';
import { Modal } from '../components/Modal';
import {
  classifyBookmarks,
  forgetAiSettings,
  loadAiSettings,
  saveAiSettings,
  type AiSettings,
} from './ai';
import { BookmarkFeed } from './BookmarkFeed';
import {
  clearLibrary,
  deleteItem,
  getAllItems,
  getItems,
  importItems,
  updateItemFolder,
  updateFolders,
  watchLibrary,
} from './db';
import { downloadText, fileStamp, formatNumber } from './format';
import { SearchClient } from './search-client';
import type { LibraryStats, SortMode } from './search-types';
import './workspace.css';

const GITHUB_URL = 'https://github.com/HiAsh02/nestmark';
const PAGE_SIZE = 60;

interface WorkspaceProps {
  onNavigateHome: () => void;
}

interface PendingImport {
  archive: Archive;
  warnings: string[];
  fileName: string;
}

interface BusyState {
  label: string;
  processed: number;
  total: number;
}

export default function Workspace({ onNavigateHome }: WorkspaceProps) {
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [indexProgress, setIndexProgress] = useState<{ indexed: number; total: number } | null>(null);

  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [showImages, setShowImages] = useState(() => {
    try { return localStorage.getItem('nestmark.remoteImages') === 'true'; }
    catch { return false; }
  });
  const [mediaOnly, setMediaOnly] = useState(false);
  const [sort, setSort] = useState<SortMode>('relevance');
  const [dataVersion, setDataVersion] = useState(0);

  const [resultIds, setResultIds] = useState<string[]>([]);
  const [resultTotal, setResultTotal] = useState(0);
  const [tookMs, setTookMs] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [itemsById, setItemsById] = useState<Map<string, ArchiveItem>>(new Map());

  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [busy, setBusy] = useState<BusyState | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportAll, setExportAll] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => ({ ...loadAiSettings(), apiKey: '' }));
  const [aiScope, setAiScope] = useState<'unsorted' | 'newest'>('unsorted');
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [shareFolderNames, setShareFolderNames] = useState(false);
  const [rememberKey, setRememberKey] = useState(false);
  const aiRequest = useRef<AbortController | null>(null);
  const [suggestions, setSuggestions] = useState<Array<{
    id: string; expected: ArchiveItem; folder: string;
  }>>([]);

  const clientRef = useRef<SearchClient | null>(null);
  const searchSeqRef = useRef(0);
  const itemsRef = useRef<Map<string, ArchiveItem>>(new Map());
  const inFlightIdsRef = useRef<Set<string>>(new Set());
  const cacheEpochRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(queryInput), 160);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const applyItems = useCallback((mutator: (next: Map<string, ArchiveItem>) => void) => {
    const next = new Map(itemsRef.current);
    mutator(next);
    itemsRef.current = next;
    setItemsById(next);
  }, []);

  const clearItemCache = useCallback(() => {
    cacheEpochRef.current += 1;
    itemsRef.current = new Map();
    inFlightIdsRef.current.clear();
    setItemsById(new Map());
  }, []);

  const ensureItems = useCallback(
    async (ids: string[]) => {
      const missing = ids.filter(
        (id) => !itemsRef.current.has(id) && !inFlightIdsRef.current.has(id),
      );
      if (missing.length === 0) return;
      const epoch = cacheEpochRef.current;
      for (const id of missing) inFlightIdsRef.current.add(id);
      try {
        const loaded = await getItems(missing);
        if (loaded.length > 0 && epoch === cacheEpochRef.current) {
          applyItems((next) => {
            for (const item of loaded) next.set(item.id, item);
          });
        }
      } catch (err) {
        if (epoch === cacheEpochRef.current) {
          showToast(`Could not read local bookmarks: ${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        if (epoch === cacheEpochRef.current) {
          for (const id of missing) inFlightIdsRef.current.delete(id);
        }
      }
    },
    [applyItems, showToast],
  );

  // Boot the on-device search index once.
  useEffect(() => {
    const client = new SearchClient();
    clientRef.current = client;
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
      clientRef.current = null;
    };
  }, []);

  // Run a fresh search whenever the query, filters or library version change.
  useEffect(() => {
    if (loading || error) return;
    setExportOpen(false);
    const client = clientRef.current;
    if (!client) return;

    const seq = (searchSeqRef.current += 1);
    setSearching(true);
    setLoadingMore(false);

    client
      .search({
        query: debouncedQuery,
        folder,
        source,
        mediaOnly,
        sort,
        offset: 0,
        limit: PAGE_SIZE,
      })
      .then((result) => {
        if (seq !== searchSeqRef.current) return;
        setResultIds(result.ids);
        setResultTotal(result.total);
        setTookMs(result.tookMs);
        setSearching(false);
        void ensureItems(result.ids);
      })
      .catch((err: unknown) => {
        if (seq !== searchSeqRef.current) return;
        setSearching(false);
        showToast(`Search failed: ${err instanceof Error ? err.message : String(err)}`);
      });
  }, [loading, error, debouncedQuery, folder, source, mediaOnly, sort, dataVersion, ensureItems, showToast]);

  // Drop a stale folder filter if that folder no longer exists in the library.
  useEffect(() => {
    if (!stats || folder === null) return;
    if (!Object.hasOwn(stats.folders, folder)) setFolder(null);
  }, [stats, folder]);

  useEffect(() => () => aiRequest.current?.abort(), []);

  useEffect(() => {
    if (!exportOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [exportOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      if (event.key === 'Escape') setExportOpen(false);
      const target = event.target as HTMLElement | null;
      const typing =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || searching) return;
    const client = clientRef.current;
    if (!client) return;
    if (resultIds.length >= resultTotal) return;

    const seq = searchSeqRef.current;
    setLoadingMore(true);
    client
      .search({
        query: debouncedQuery,
        folder,
        source,
        mediaOnly,
        sort,
        offset: resultIds.length,
        limit: PAGE_SIZE,
      })
      .then((result) => {
        if (seq !== searchSeqRef.current) return;
        setResultIds((previous) => {
          const seen = new Set(previous);
          const next = [...previous];
          for (const id of result.ids) {
            if (!seen.has(id)) {
              seen.add(id);
              next.push(id);
            }
          }
          return next;
        });
        setResultTotal(result.total);
        void ensureItems(result.ids);
      })
      .catch((err: unknown) => {
        if (seq === searchSeqRef.current) {
          showToast(`Could not load more: ${err instanceof Error ? err.message : String(err)}`);
        }
      })
      .finally(() => {
        if (seq === searchSeqRef.current) setLoadingMore(false);
      });
  }, [
    loading,
    loadingMore,
    searching,
    resultIds.length,
    resultTotal,
    debouncedQuery,
    folder,
    source,
    mediaOnly,
    sort,
    ensureItems,
    showToast,
  ]);

  const refreshAfterLibraryChange = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    setIndexProgress({ indexed: 0, total: 0 });
    try {
      const { stats: nextStats } = await client.rebuild();
      setStats(nextStats);
      clearItemCache();
      setDataVersion((value) => value + 1);
    } finally {
      setIndexProgress(null);
    }
  }, [clearItemCache]);

  useEffect(() => watchLibrary(() => {
    searchSeqRef.current += 1;
    clearItemCache();
    setResultIds([]);
    setExportOpen(false);
    setSuggestions([]);
    aiRequest.current?.abort();
    void refreshAfterLibraryChange().catch(() => setError('The library changed. Reload to refresh the search index.'));
  }), [clearItemCache, refreshAfterLibraryChange]);

  const processFile = useCallback(
    async (file: File) => {
      if (file.size > 250 * 1024 * 1024) {
        showToast('That file is larger than 250 MB. Split the archive and import it in parts.');
        return;
      }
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
      }
    },
    [showToast],
  );

  const runImport = useCallback(
    async (archive: Archive, successLabel?: string) => {
      setPendingImport(null);
      setBusy({ label: 'Importing bookmarks…', processed: 0, total: archive.items.length });
      let committed = false;
      try {
        const result = await importItems(archive.items, (processed, total) => {
          setBusy({ label: 'Importing bookmarks…', processed, total });
        });
        committed = true;
        if (archive.items.some(item => item.source !== 'demo')) setSource(null);
        setBusy({ label: 'Indexing bookmarks on this device…', processed: 0, total: 0 });
        await refreshAfterLibraryChange();
        showToast(
          successLabel ??
            `${formatNumber(result.added)} new · ${formatNumber(result.updated)} updated · ${formatNumber(result.unchanged)} unchanged. ${formatNumber(result.total)} in your library.`,
        );
      } catch (err) {
        if (committed) setError('Import saved. Reload to rebuild the search index.');
        else showToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(null);
      }
    },
    [refreshAfterLibraryChange, showToast],
  );

  const handleLoadDemo = useCallback(() => {
    void runImport(createDemoArchive(), 'Loaded 36 sample bookmarks. Try searching for “search” or “书签” or opening a folder.');
  }, [runImport]);

  const handleClearLibrary = useCallback(async () => {
    const confirmed = window.confirm(
      'Clear this web workspace? Extension data and AI settings are separate. Export a backup first to keep these bookmarks.',
    );
    if (!confirmed) return;
    setBusy({ label: 'Clearing local library…', processed: 0, total: 0 });
    try {
      await clearLibrary();
      setQueryInput('');
      setDebouncedQuery('');
      setFolder(null);
      setSource(null);
      setMediaOnly(false);
      setSort('relevance');
      setResultIds([]);
      setResultTotal(0);
      setTookMs(null);
      await refreshAfterLibraryChange();
      showToast('Local library cleared.');
    } catch (err) {
      showToast(`Could not clear the library: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  }, [refreshAfterLibraryChange, showToast]);

  const handleFolderChange = useCallback(
    async (id: string, nextFolder: string | null) => {
      try {
        const updated = await updateItemFolder(id, nextFolder);
        if (!updated) return;
        applyItems((next) => next.set(id, updated));
        const client = clientRef.current;
        if (client) {
          const nextStats = await client.upsert([updated]);
          setStats(nextStats);
        }
        setDataVersion((value) => value + 1);
      } catch (err) {
        showToast(`Could not update folder: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [applyItems, showToast],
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
        if (!window.confirm('Remove this bookmark from the web workspace? The extension and X will keep their copies.')) return;
        await deleteItem(id);
        applyItems((next) => next.delete(id));
        const client = clientRef.current;
        if (client) {
          const nextStats = await client.remove(id);
          setStats(nextStats);
        }
        setDataVersion((value) => value + 1);
      } catch (err) {
        showToast(`Could not remove bookmark: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [applyItems, showToast],
  );

  const closeAi = useCallback(() => {
    aiRequest.current?.abort();
    aiRequest.current = null;
    setAiRunning(false);
    setAiOpen(false);
    setAiSettings(current => ({ ...current, apiKey: '' }));
    setSuggestions([]);
  }, []);

  const openAiModal = useCallback(() => {
    const saved = loadAiSettings();
    setAiSettings(saved);
    setRememberKey(Boolean(saved.apiKey));
    setShareFolderNames(false);
    setAiError(null);
    setSuggestions([]);
    setAiScope((stats?.folders.Unsorted ?? 0) > 0 ? 'unsorted' : 'newest');
    setAiOpen(true);
  }, [stats]);

  const handleRunAi = async () => {
    if (aiRunning) return;
    const request = new AbortController();
    aiRequest.current = request;
    const timer = window.setTimeout(() => request.abort(), 60_000);
    setAiError(null);
    setAiRunning(true);
    try {
      const all = await getAllItems();
      if (request.signal.aborted) return;
      const timeOf = (item: ArchiveItem) => Date.parse(item.createdAt ?? item.capturedAt) || 0;
      const sorted = all.sort((a, b) => timeOf(b) - timeOf(a));
      const pool = aiScope === 'unsorted' ? sorted.filter(item => !item.folder) : sorted;
      const candidates = pool.slice(0, 30);
      if (!candidates.length) throw new Error('No bookmarks match that scope yet.');
      const existingFolders = Object.keys(stats?.folders ?? {})
        .filter(name => name !== 'Unsorted')
        .sort((a, b) => a.localeCompare(b));
      saveAiSettings(aiSettings, rememberKey);
      const assignments = await classifyBookmarks(
        candidates, shareFolderNames ? existingFolders : [], aiSettings, request.signal,
      );
      if (request.signal.aborted) return;
      const byId = new Map(candidates.map(item => [item.id, item]));
      const changes = assignments.flatMap(({ id, folder }) => {
        const expected = byId.get(id);
        return expected && expected.folder !== folder ? [{ id, folder, expected }] : [];
      });
      if (!changes.length) throw new Error('The model suggested no folder changes.');
      setSuggestions(changes);
    } catch (err) {
      if (aiRequest.current === request) {
        setAiError(request.signal.aborted ? 'Request interrupted or timed out. Try again.' : String(err));
      }
    } finally {
      window.clearTimeout(timer);
      if (aiRequest.current === request) {
        aiRequest.current = null;
        setAiRunning(false);
      }
    }
  };

  const applySuggestions = async () => {
    if (aiRunning) return;
    setAiRunning(true);
    try {
      const updated = await updateFolders(suggestions);
      closeAi();
      await refreshAfterLibraryChange();
      showToast(`Filed ${updated.length} bookmarks. ${suggestions.length - updated.length} changed elsewhere and were skipped.`);
    } catch (err) {
      showToast(`Could not finish organizing. Reload to check your library. ${String(err)}`);
    } finally {
      setAiRunning(false);
    }
  };

  const cardFolderChange = useCallback(
    (id: string, nextFolder: string | null) => {
      void handleFolderChange(id, nextFolder);
    },
    [handleFolderChange],
  );

  const cardRemove = useCallback(
    (id: string) => {
      void handleRemove(id);
    },
    [handleRemove],
  );

  const exportPending = loading || searching || Boolean(indexProgress || busy || error) || queryInput !== debouncedQuery;
  const exportCount = exportAll ? stats?.total ?? 0 : resultTotal;
  const handleExport = useCallback(
    async (format: 'json' | 'markdown' | 'csv') => {
      setExportOpen(false);
      const client = clientRef.current;
      if (!client || exporting || exportPending || !exportCount) return;
      const epoch = cacheEpochRef.current;
      const seq = searchSeqRef.current;
      setExporting(true);
      try {
        let items: ArchiveItem[];
        if (exportAll) {
          items = await getAllItems();
        } else {
          // Request every match, including pages not mounted in the virtual feed.
          const result = await client.search({
            query: debouncedQuery, folder, source, mediaOnly, sort, offset: 0, limit: exportCount,
          });
          if (result.total !== exportCount) throw new Error('Results changed. Please try again.');
          items = await getItems(result.ids);
        }
        if (items.length !== exportCount || epoch !== cacheEpochRef.current || seq !== searchSeqRef.current) {
          throw new Error('Library changed. Check the selection and try again.');
        }
        const archive = createArchive(items, {
          source: 'import',
          generator: 'nestmark-web/0.1.0',
        });
        const stamp = `${exportAll ? 'all' : 'results'}-${items.length}-${fileStamp()}`;
        if (format === 'json') {
          downloadText(`nestmark-archive-${stamp}.nestmark.json`, toJson(archive), 'application/json');
        } else if (format === 'markdown') {
          downloadText(`nestmark-archive-${stamp}.md`, toMarkdown(archive), 'text/markdown;charset=utf-8');
        } else {
          downloadText(`nestmark-archive-${stamp}.csv`, toCsv(archive), 'text/csv;charset=utf-8');
        }
        showToast(`Exported ${formatNumber(items.length)} bookmarks as ${format === 'markdown' ? 'Markdown' : format.toUpperCase()}.`);
      } catch (err) {
        showToast(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setExporting(false);
      }
    },
    [exporting, exportAll, exportCount, exportPending, debouncedQuery, folder, source, mediaOnly, sort, showToast],
  );

  const clearFilters = useCallback(() => {
    setQueryInput('');
    setDebouncedQuery('');
    setFolder(null);
    setSource(null);
    setMediaOnly(false);
  }, []);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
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

  const resetKey = `${debouncedQuery}|${folder ?? ''}|${source ?? ''}|${mediaOnly}|${sort}`;
  const hasQuery = debouncedQuery.trim().length > 0;
  const activeSort: SortMode = hasQuery ? sort : sort === 'oldest' ? 'oldest' : 'newest';
  const hasActiveFilters =
    queryInput.trim().length > 0 || folder !== null || source !== null || mediaOnly;

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragActive(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  return (
    <div
      className="ws-shell"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <header className="ws-header">
        <button className="ws-logo" type="button" onClick={onNavigateHome} aria-label="Back to Nestmark home">
          <Logo />
        </button>

        <div className="ws-search">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.2-3.2" />
          </svg>
          <input
            ref={searchInputRef}
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setQueryInput('');
                event.currentTarget.blur();
              }
            }}
            placeholder="Search bookmarks, @handles, folders, tags…"
            aria-label="Search bookmarks"
            spellCheck={false}
            autoComplete="off"
          />
          {queryInput ? (
            <button
              type="button"
              className="ws-search__clear"
              onClick={() => {
                setQueryInput('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              ×
            </button>
          ) : (
            <kbd className="ws-kbd">/</kbd>
          )}
        </div>

        <div className="ws-header__actions">
          <button className="ws-btn ws-btn--ghost" type="button" onClick={openFilePicker}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
            </svg>
            <span>Import</span>
          </button>

          <div className="ws-menu" ref={exportMenuRef}>
            <button
              className="ws-btn ws-btn--ghost"
              type="button"
              aria-expanded={exportOpen}
              disabled={!stats?.total || exporting || exportPending}
              onClick={() => {
                setExportAll(!debouncedQuery.trim() && !folder && !source && !mediaOnly);
                setExportOpen(value => !value);
              }}
            >
              <span>{exporting ? 'Exporting…' : 'Export'}</span>
              <span className="ws-caret" aria-hidden="true">▾</span>
            </button>
            {exportOpen && (
              <div className="ws-menu__pop" role="group" aria-label="Export bookmarks">
                <label className="ws-export-scope">
                  Export scope
                  <select value={exportAll ? 'all' : 'results'} onChange={e => setExportAll(e.target.value === 'all')}>
                    <option value="results">Current results ({formatNumber(resultTotal)})</option>
                    <option value="all">All bookmarks ({formatNumber(stats?.total ?? 0)})</option>
                  </select>
                </label>
                <button type="button" disabled={!exportCount || exportPending} onClick={() => void handleExport('json')}>
                  <strong>JSON archive</strong>
                  <span>Full fidelity · re-importable</span>
                </button>
                <button type="button" disabled={!exportCount || exportPending} onClick={() => void handleExport('markdown')}>
                  <strong>Markdown</strong>
                  <span>One file · Obsidian-friendly</span>
                </button>
                <button type="button" disabled={!exportCount || exportPending} onClick={() => void handleExport('csv')}>
                  <strong>CSV</strong>
                  <span>Spreadsheet columns</span>
                </button>
              </div>
            )}
          </div>

          <a
            className="ws-icon-link"
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Nestmark on GitHub"
            title="View source on GitHub"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 19c-4.3 1.3-4.3-2.2-6-2.7m12 5.2v-3.4c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.7 11.7 0 0 0-6.2 0C6.6 3.4 5.6 3.7 5.6 3.7a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4.2 10c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
            </svg>
          </a>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.ndjson,.txt,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void processFile(file);
        }}
      />

      <div className="ws-body">
        <aside className="ws-sidebar" aria-label="Library filters">
          <div className="ws-side-section">
            <div className="ws-side-label">Library</div>
            <button
              type="button"
              className={`ws-nav${folder === null && !mediaOnly && source === null ? ' is-active' : ''}`}
              onClick={() => {
                setFolder(null);
                setMediaOnly(false);
                setSource(null);
              }}
            >
              <span>All bookmarks</span>
              <span className="ws-count">{formatNumber(stats?.total ?? 0)}</span>
            </button>
            <button
              type="button"
              className={`ws-nav${mediaOnly && folder === null ? ' is-active' : ''}`}
              onClick={() => {
                setMediaOnly(true);
                setFolder(null);
                setSource(null);
              }}
            >
              <span>With media</span>
              <span className="ws-count">{formatNumber(stats?.withMedia ?? 0)}</span>
            </button>
          </div>

          {folderList.length > 0 && (
            <div className="ws-side-section">
              <div className="ws-side-label">Folders</div>
              {folderList.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`ws-nav ws-nav--folder${folder === name ? ' is-active' : ''}`}
                  onClick={() => {
                    setFolder(name);
                    setMediaOnly(false);
                  }}
                  title={name}
                >
                  <span className="ws-folder-name">{name}</span>
                  <span className="ws-count">{formatNumber(stats?.folders[name] ?? 0)}</span>
                </button>
              ))}
            </div>
          )}

          {sourceList.length > 1 && (
            <div className="ws-side-section">
              <div className="ws-side-label">Source</div>
              {sourceList.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`ws-nav ws-nav--folder${source === name ? ' is-active' : ''}`}
                  onClick={() => setSource(name)}
                >
                  <span className="ws-folder-name">{name}</span>
                  <span className="ws-count">{formatNumber(stats?.sources[name] ?? 0)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="ws-side-note">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <div>
              <strong>Browser storage</strong>
              <span>Remote images are optional. AI sends selected text to your provider.</span>
            </div>
          </div>

          <label className="ws-images">
            <input type="checkbox" checked={showImages} onChange={event => {
              const enabled = event.target.checked;
              setShowImages(enabled);
              try { localStorage.setItem('nestmark.remoteImages', String(enabled)); }
              catch { /* Keep the current preference for this tab. */ }
            }} /> Load remote images
          </label>
          {stats && stats.total > 0 && (
            <button type="button" className="ws-clear" onClick={() => void handleClearLibrary()}>
              Clear web workspace
            </button>
          )}
          <button type="button" className="ws-clear" onClick={() => {
            try {
              forgetAiSettings();
              closeAi();
              showToast('Saved AI settings and key removed.');
            } catch { showToast('Could not remove saved settings. Check browser permissions.'); }
          }}>
            Forget AI settings &amp; key
          </button>
        </aside>

        <main className="ws-main">
          {error ? (
            <div className="ws-state">
              <div className="ws-empty__card ws-empty__card--compact">
                <span className="ws-eyebrow">SOMETHING WENT WRONG</span>
                <h2>The local workspace could not start.</h2>
                <p>{error}</p>
                <button type="button" className="ws-btn ws-btn--primary" onClick={() => window.location.reload()}>
                  Reload workspace
                </button>
              </div>
            </div>
          ) : loading ? (
            <div className="ws-state">
              <div className="ws-loading">
                <span className="ws-spinner" aria-hidden="true" />
                <h2>Opening your local library…</h2>
                <p>
                  {indexProgress && indexProgress.total > 0
                    ? `Indexing ${formatNumber(indexProgress.indexed)} of ${formatNumber(indexProgress.total)} bookmarks`
                    : 'Preparing the on-device search index'}
                </p>
                {indexProgress && indexProgress.total > 0 && (
                  <div className="ws-progress">
                    <span style={{ width: `${Math.round((indexProgress.indexed / indexProgress.total) * 100)}%` }} />
                  </div>
                )}
              </div>
            </div>
          ) : !stats || stats.total === 0 ? (
            <div className="ws-state ws-empty">
              <div className="ws-empty__card">
                <span className="ws-eyebrow">START HERE</span>
                <h1>Your local library is empty.</h1>
                <p>
                  Import an archive exported from the Nestmark extension, or load the sample
                  archive to explore search, folders and exports right now.
                </p>
                <div className="ws-empty__actions">
                  <button type="button" className="ws-btn ws-btn--primary" onClick={openFilePicker}>
                    Import archive
                  </button>
                  <button type="button" className="ws-btn" onClick={handleLoadDemo}>
                    Load sample bookmarks
                  </button>
                </div>
                <ol className="ws-steps">
                  <li>
                    <span>1</span>
                    <div>
                      <strong>Install the extension</strong>
                      <p>Load the Chrome/Edge build from the repository. It reads your signed-in X bookmarks timeline.</p>
                    </div>
                  </li>
                  <li>
                    <span>2</span>
                    <div>
                      <strong>Sync, export or download media</strong>
                      <p>Click Sync in the extension popup. Export JSON for this workspace, or open Media library to save videos, GIFs and images.</p>
                    </div>
                  </li>
                  <li>
                    <span>3</span>
                    <div>
                      <strong>Import here</strong>
                      <p>Drop that file into this workspace to search, organize and export it again.</p>
                    </div>
                  </li>
                </ol>
                <a
                  className="ws-text-link"
                  href={`${GITHUB_URL}#readme`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Get the extension on GitHub ↗
                </a>
              </div>
            </div>
          ) : (
            <>
              {Boolean(stats?.sources.demo) && (
                <p className="ws-sample">Sample library · Importing your own bookmarks replaces the built-in samples.</p>
              )}
              <div className="ws-toolbar">
                <div className="ws-toolbar__left">
                  <span className="ws-result-count">
                    {searching ? (
                      'Searching…'
                    ) : (
                      <>
                        <strong>{formatNumber(resultTotal)}</strong>{' '}
                        {resultTotal === 1 ? 'bookmark' : 'bookmarks'}
                      </>
                    )}
                  </span>
                  {tookMs !== null && hasQuery && !searching && (
                    <span className="ws-took">{tookMs} ms</span>
                  )}
                  {folder && (
                    <button type="button" className="ws-chip" onClick={() => setFolder(null)}>
                      Folder: {folder} <span aria-hidden="true">×</span>
                    </button>
                  )}
                  {mediaOnly && (
                    <button type="button" className="ws-chip" onClick={() => setMediaOnly(false)}>
                      With media <span aria-hidden="true">×</span>
                    </button>
                  )}
                  {source && (
                    <button type="button" className="ws-chip" onClick={() => setSource(null)}>
                      Source: {source} <span aria-hidden="true">×</span>
                    </button>
                  )}
                </div>

                <div className="ws-toolbar__right">
                  <button type="button" className="ws-ai-btn" onClick={openAiModal}>
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.5l-1.8-5.9L4.5 10.8 10.2 9 12 3.5Z" />
                      <path d="M19 16.5v3M17.5 18h3" />
                    </svg>
                    Organize with AI
                  </button>
                  <div className="ws-sort">
                    <span className="ws-sort__label">Sort</span>
                    <Dropdown
                      className="ws-sort-trigger"
                      ariaLabel="Sort results"
                      value={activeSort}
                      options={[
                        ...(hasQuery ? [{ value: 'relevance', label: 'Relevance' }] : []),
                        { value: 'newest', label: 'Newest first' },
                        { value: 'oldest', label: 'Oldest first' },
                      ]}
                      menuLabel="Sort bookmarks"
                      align="end"
                      onChange={(value) => setSort(value as SortMode)}
                    />
                  </div>
                </div>
              </div>

              {resultTotal === 0 && !searching ? (
                <div className="ws-state ws-no-results">
                  <div className="ws-empty__card ws-empty__card--compact">
                    <span className="ws-eyebrow">NO MATCHES</span>
                    <h2>Nothing here matches those filters.</h2>
                    <p>Try a shorter search, a different folder, or clear the active filters.</p>
                    {hasActiveFilters && (
                      <button type="button" className="ws-btn ws-btn--primary" onClick={clearFilters}>
                        Clear search and filters
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <BookmarkFeed
                  ids={resultIds}
                  total={resultTotal}
                  itemsById={itemsById}
                  folders={foldersForSelect}
                  loadingMore={loadingMore}
                  hasMore={resultIds.length < resultTotal}
                  resetKey={resetKey}
                  onLoadMore={loadMore}
                  onFolderChange={cardFolderChange}
                  onRequestNewFolder={handleRequestNewFolder}
                  showImages={showImages}
                  onRemove={cardRemove}
                />
              )}
            </>
          )}
        </main>
      </div>

      {dragActive && (
        <div className="ws-drop" aria-hidden="true">
          <div className="ws-drop__card">
            <strong>Drop archive to import</strong>
            <span>Your file is parsed and stored only in this browser.</span>
          </div>
        </div>
      )}

      {pendingImport && (
        <Modal
          title="Import archive"
          subtitle={pendingImport.fileName}
          onClose={() => setPendingImport(null)}
          footer={
            <>
              <button type="button" className="ws-btn" onClick={() => setPendingImport(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="ws-btn ws-btn--primary"
                onClick={() => void runImport(pendingImport.archive)}
              >
                Import {formatNumber(pendingImport.archive.items.length)} bookmarks
              </button>
            </>
          }
        >
          <div className="import-summary">
            <div>
              <span>Valid bookmarks</span>
              <strong>{formatNumber(pendingImport.archive.items.length)}</strong>
            </div>
            <div>
              <span>Archive source</span>
              <strong>{pendingImport.archive.source}</strong>
            </div>
            <div>
              <span>Warnings</span>
              <strong>{formatNumber(pendingImport.warnings.length)}</strong>
            </div>
          </div>
          <p className="import-note">
            Bookmarks already in your library are merged. Existing folders and tags are kept.
            Built-in samples are excluded when importing real bookmarks. Remote previews may load after import.
          </p>
          {pendingImport.warnings.length > 0 && (
            <details className="import-warnings">
              <summary>Show skipped or adjusted entries</summary>
              <ul>
                {pendingImport.warnings.slice(0, 20).map((warning, index) => (
                  <li key={`${index}-${warning}`}>{warning}</li>
                ))}
              </ul>
              {pendingImport.warnings.length > 20 && (
                <p>…and {formatNumber(pendingImport.warnings.length - 20)} more.</p>
              )}
            </details>
          )}
        </Modal>
      )}

      {aiOpen && (
        <Modal
          title={suggestions.length ? 'Review folder changes' : 'Organize with AI'}
          subtitle={suggestions.length ? 'Only the listed changes will be applied.' : 'Bring your own key · OpenAI-compatible endpoint'}
          onClose={closeAi}
          footer={
            <>
              <button type="button" className="ws-btn" onClick={closeAi}>Cancel</button>
              <button
                type="button"
                className="ws-btn ws-btn--primary"
                disabled={aiRunning || !aiSettings.apiKey.trim() || !aiSettings.model.trim() || !aiSettings.baseUrl.trim()}
                onClick={() => suggestions.length ? void applySuggestions() : void handleRunAi()}
              >
                {suggestions.length ? `Apply ${suggestions.length} changes` : aiRunning ? 'Asking your provider…' : 'Suggest folders'}
              </button>
            </>
          }
        >
          {suggestions.length ? (
            <ul className="ai-result__list">
              {suggestions.map(({ id, expected, folder }) => (
                <li key={id}>
                  <span>{(expected.text || `Media post by @${expected.author.handle}`).slice(0, 96)}</span>
                  <strong>{expected.folder ?? 'Unsorted'} → {folder}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <div className="ai-form">
              <p className="ai-intro">
                Use your own OpenAI-compatible API key to suggest folders for up to 30 bookmarks
                per run. Bookmark text is sent directly from this browser tab to the provider you
                configure.
              </p>
              <div className="ai-grid">
                <label className="ai-field">
                  <span>API base URL</span>
                  <input
                    disabled={aiRunning}
                    value={aiSettings.baseUrl}
                    onChange={(event) =>
                      setAiSettings({ ...aiSettings, baseUrl: event.target.value, apiKey: '' })
                    }
                    placeholder="https://api.openai.com/v1"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
                <label className="ai-field">
                  <span>Model</span>
                  <input
                    disabled={aiRunning}
                    value={aiSettings.model}
                    onChange={(event) =>
                      setAiSettings({ ...aiSettings, model: event.target.value })
                    }
                    placeholder="gpt-4o-mini"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
              </div>
              <label className="ai-field">
                <span>API key</span>
                <input
                  disabled={aiRunning}
                  type="password"
                  value={aiSettings.apiKey}
                  onChange={(event) =>
                    setAiSettings({ ...aiSettings, apiKey: event.target.value })
                  }
                  placeholder="sk-…"
                  spellCheck={false}
                  autoComplete="off"
                />
              </label>
              <label>
                <input type="checkbox" checked={rememberKey} disabled={aiRunning}
                  onChange={event => setRememberKey(event.target.checked)} /> Remember key on this browser
              </label>
              <p className="ai-hint">
                Saved keys use localStorage. Starting a request saves the model and endpoint.
                Uncheck to remove a saved key on the next request, or use Forget AI settings.
              </p>

              <fieldset className="ai-scope">
                <legend>Choose up to 30 posts from the whole library</legend>
                <label className={aiScope === 'unsorted' ? 'is-checked' : ''}>
                  <input
                    type="radio"
                    name="ai-scope"
                    checked={aiScope === 'unsorted'}
                    disabled={(stats?.folders.Unsorted ?? 0) === 0 || aiRunning}
                    onChange={() => setAiScope('unsorted')}
                  />
                  <span>
                    <strong>Unsorted bookmarks only</strong>
                    <small>
                      {formatNumber(stats?.folders.Unsorted ?? 0)} available · up to 30 per run
                    </small>
                  </span>
                </label>
                <label className={aiScope === 'newest' ? 'is-checked' : ''}>
                  <input
                    type="radio"
                    name="ai-scope"
                    checked={aiScope === 'newest'}
                    disabled={aiRunning}
                    onChange={() => setAiScope('newest')}
                  />
                  <span>
                    <strong>Newest by publication date</strong>
                    <small>{formatNumber(Math.min(stats?.total ?? 0, 30))} posts · existing folders may change</small>
                  </span>
                </label>
              </fieldset>

              <label>
                <input type="checkbox" checked={shareFolderNames} disabled={aiRunning}
                  onChange={event => setShareFolderNames(event.target.checked)} /> Include up to 40 library folder names
              </label>
              <p className="ai-hint">
                These scopes use the whole library, ignoring search filters. Your provider receives
                post IDs, handles, up to 700 characters per post and their current folders.
                Review suggestions before applying them.
              </p>
              {aiError && (
                <div className="ai-error" role="alert">
                  {aiError}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {busy && (
        <div className="ws-busy" role="status" aria-live="polite">
          <div className="ws-busy__card">
            <span className="ws-spinner" aria-hidden="true" />
            <h2>{busy.label}</h2>
            <p>
              {busy.total > 0
                ? `${formatNumber(busy.processed)} / ${formatNumber(busy.total)}`
                : 'Working locally in your browser'}
            </p>
            {busy.total > 0 && (
              <div className="ws-progress">
                <span style={{ width: `${Math.round((busy.processed / busy.total) * 100)}%` }} />
              </div>
            )}
          </div>
        </div>
      )}

      <div className={`ws-toast${toast ? ' is-visible' : ''}`} role="status" aria-live="polite">
        {toast?.message}
      </div>
    </div>
  );
}
