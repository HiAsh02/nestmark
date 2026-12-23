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
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [aiScope, setAiScope] = useState<'unsorted' | 'newest'>('unsorted');
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    filed: number;
    folders: number;
    details: Array<{ snippet: string; folder: string }>;
  } | null>(null);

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
    if (!(folder in stats.folders)) setFolder(null);
  }, [stats, folder]);

  useEffect(() => {
    if (aiOpen) saveAiSettings(aiSettings);
  }, [aiOpen, aiSettings]);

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
          showToast('No valid bookmarks were found in that file.');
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
      try {
        const result = await importItems(archive.items, (processed, total) => {
          setBusy({ label: 'Importing bookmarks…', processed, total });
        });
        setBusy({ label: 'Indexing bookmarks on this device…', processed: 0, total: 0 });
        await refreshAfterLibraryChange();
        showToast(
          successLabel ??
            `Imported ${formatNumber(result.added)} new and updated ${formatNumber(result.updated)} bookmarks. ${formatNumber(result.total)} in your library.`,
        );
      } catch (err) {
        showToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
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
      'Clear all bookmarks stored in this browser? This cannot be undone unless you exported a backup.',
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

  const openAiModal = useCallback(() => {
    setAiError(null);
    setAiResult(null);
    setAiScope((stats?.folders.Unsorted ?? 0) > 0 ? 'unsorted' : 'newest');
    setAiOpen(true);
  }, [stats]);

  const handleRunAi = useCallback(async () => {
    if (aiRunning) return;
    setAiError(null);
    setAiResult(null);
    setAiRunning(true);
    try {
      const all = await getAllItems();
      const timeOf = (item: ArchiveItem) => Date.parse(item.createdAt ?? item.capturedAt) || 0;
      const sorted = [...all].sort((a, b) => timeOf(b) - timeOf(a));
      const pool = aiScope === 'unsorted' ? sorted.filter((item) => !item.folder) : sorted;
      const candidates = pool.slice(0, 30);
      if (candidates.length === 0) {
        setAiError('No bookmarks match that scope yet.');
        return;
      }

      const existingFolders = Object.keys(stats?.folders ?? {})
        .filter((name) => name !== 'Unsorted')
        .sort((a, b) => a.localeCompare(b));
      const assignments = await classifyBookmarks(candidates, existingFolders, aiSettings);
      if (assignments.length === 0) {
        setAiError('The model returned no usable folder assignments. Try again or try a different model.');
        return;
      }

      const byId = new Map(candidates.map((item) => [item.id, item]));
      const updated: ArchiveItem[] = [];
      const details: Array<{ snippet: string; folder: string }> = [];
      for (const assignment of assignments) {
        const current = byId.get(assignment.id);
        if (!current) continue;
        const next = await updateItemFolder(assignment.id, assignment.folder);
        if (!next) continue;
        updated.push(next);
        details.push({
          snippet: (current.text || `Media post by @${current.author.handle}`).slice(0, 72),
          folder: assignment.folder,
        });
      }

      if (updated.length > 0) {
        applyItems((next) => {
          for (const item of updated) next.set(item.id, item);
        });
        const client = clientRef.current;
        if (client) {
          const nextStats = await client.upsert(updated);
          setStats(nextStats);
        }
        setDataVersion((value) => value + 1);
      }

      const folderCount = new Set(details.map((detail) => detail.folder)).size;
      setAiResult({ filed: updated.length, folders: folderCount, details });
      showToast(`AI filed ${formatNumber(updated.length)} bookmarks into ${folderCount} folders.`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiRunning(false);
    }
  }, [aiRunning, aiScope, aiSettings, stats, applyItems, showToast]);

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

  const handleExport = useCallback(
    async (format: 'json' | 'markdown' | 'csv') => {
      setExportOpen(false);
      if (exporting) return;
      setExporting(true);
      try {
        const items = await getAllItems();
        if (items.length === 0) {
          showToast('Nothing to export yet.');
          return;
        }
        const archive = createArchive(items, {
          source: 'import',
          generator: 'nestmark-web/0.1.0',
        });
        const stamp = fileStamp();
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
    [exporting, showToast],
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
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              disabled={!stats?.total || exporting}
              onClick={() => setExportOpen((value) => !value)}
            >
              <span>{exporting ? 'Exporting…' : 'Export'}</span>
              <span className="ws-caret" aria-hidden="true">▾</span>
            </button>
            {exportOpen && (
              <div className="ws-menu__pop" role="menu">
                <button type="button" role="menuitem" onClick={() => void handleExport('json')}>
                  <strong>JSON archive</strong>
                  <span>Full fidelity · re-importable</span>
                </button>
                <button type="button" role="menuitem" onClick={() => void handleExport('markdown')}>
                  <strong>Markdown</strong>
                  <span>One file · Obsidian-friendly</span>
                </button>
                <button type="button" role="menuitem" onClick={() => void handleExport('csv')}>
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
              <strong>100% local</strong>
              <span>Stored in this browser. Nothing is uploaded.</span>
            </div>
          </div>

          {stats && stats.total > 0 && (
            <button type="button" className="ws-clear" onClick={() => void handleClearLibrary()}>
              Clear local library
            </button>
          )}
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
            Nothing is uploaded to a server.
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
          title={aiResult ? 'AI organization complete' : 'Organize with AI'}
          subtitle={aiResult ? undefined : 'Bring your own key · OpenAI-compatible endpoint'}
          onClose={() => {
            if (!aiRunning) setAiOpen(false);
          }}
          footer={
            aiResult ? (
              <button type="button" className="ws-btn ws-btn--primary" onClick={() => setAiOpen(false)}>
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="ws-btn"
                  disabled={aiRunning}
                  onClick={() => setAiOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ws-btn ws-btn--primary"
                  disabled={
                    aiRunning ||
                    !aiSettings.apiKey.trim() ||
                    !aiSettings.model.trim() ||
                    !aiSettings.baseUrl.trim()
                  }
                  onClick={() => void handleRunAi()}
                >
                  {aiRunning ? 'Asking your provider…' : 'Suggest & apply folders'}
                </button>
              </>
            )
          }
        >
          {aiResult ? (
            <div className="ai-result">
              <div className="ai-result__stats">
                <div>
                  <strong>{formatNumber(aiResult.filed)}</strong>
                  <span>bookmarks filed</span>
                </div>
                <div>
                  <strong>{formatNumber(aiResult.folders)}</strong>
                  <span>folders used</span>
                </div>
              </div>
              <ul className="ai-result__list">
                {aiResult.details.slice(0, 10).map((detail, index) => (
                  <li key={`${index}-${detail.folder}`}>
                    <span>{detail.snippet}</span>
                    <strong>{detail.folder}</strong>
                  </li>
                ))}
              </ul>
              {aiResult.details.length > 10 && (
                <p className="ai-hint">
                  …and {formatNumber(aiResult.details.length - 10)} more updated in your library.
                </p>
              )}
              <p className="ai-hint">
                Folders were updated in your local library and search index. Review them in the
                sidebar, or change any card with its folder menu.
              </p>
            </div>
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
                    value={aiSettings.baseUrl}
                    onChange={(event) =>
                      setAiSettings({ ...aiSettings, baseUrl: event.target.value })
                    }
                    placeholder="https://api.openai.com/v1"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
                <label className="ai-field">
                  <span>Model</span>
                  <input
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
              <p className="ai-hint">
                The key is stored only in this browser’s localStorage and is never sent to
                Nestmark. Clear the field to remove it. The endpoint must allow browser (CORS)
                requests.
              </p>

              <fieldset className="ai-scope">
                <legend>What should be organized?</legend>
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
                    <strong>Newest bookmarks</strong>
                    <small>Up to 30 most recent bookmarks; existing folders may change</small>
                  </span>
                </label>
              </fieldset>

              <p className="ai-hint">
                Only bookmark ids, authors, up to 700 characters of text and current folder names
                are sent. Suggested folders are applied automatically and can be changed
                afterwards.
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
