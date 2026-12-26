import { embedded } from './environment';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Logo } from '../components/Logo';
import { Modal } from '../components/Modal';
import { AiOrganizer } from './AiOrganizer';
import { forgetAiSettings } from './ai';
import { Busy, ExportDialog, ImportDialog } from './ArchiveDialogs';
import { BookmarkFeed } from './BookmarkFeed';
import { LibraryNav, ResultHeading } from './LibraryNav';
import { useArchive } from './useArchive';
import { useLibrary } from './useLibrary';
import './workspace.css';
import './dialogs.css';

type Panel = 'filters' | 'settings' | 'export' | 'organize';

function EmptyLibrary({ pick, loadDemo }: { pick: () => void; loadDemo: () => void }) {
  if (embedded)
    return (
      <div className="welcome">
        <div>
          <h1>Your bookmarks live here</h1>
          <p>
            Open X Bookmarks, then choose Sync X bookmarks in Nestmark. This page updates when the
            scan finishes.
          </p>
          <a
            className="btn btn--primary"
            href="https://x.com/i/bookmarks"
            target="_blank"
            rel="noreferrer"
          >
            Open X Bookmarks <Icon name="external" size={16} />
          </a>
          <button className="btn" onClick={pick}>
            Restore a backup
          </button>
        </div>
      </div>
    );
  return (
    <div className="welcome">
      <div>
        <h1>Start your library</h1>
        <p>
          Sync your bookmarks with the desktop extension, export JSON, then choose the file here or
          drop it anywhere on this page.
        </p>
        <button className="btn btn--primary" onClick={pick}>
          <Icon name="upload" />
          Import archive
        </button>
        <button className="btn" onClick={loadDemo}>
          Load sample bookmarks
        </button>
        <a
          href="https://github.com/HiAsh02/nestmark#readme"
          target="_blank"
          rel="noopener noreferrer"
        >
          Install the extension <Icon name="external" size={16} />
        </a>
      </div>
      <img src={import.meta.env.BASE_URL + 'shelf.webp'} alt="" width="1536" height="1024" />
    </div>
  );
}

function storedImages() {
  try {
    const choice = localStorage.getItem('nestmark.remoteImages');
    return choice === null ? embedded : choice === 'true';
  } catch {
    return false;
  }
}

export default function Workspace({ onNavigateHome }: { onNavigateHome: () => void }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [images, setImages] = useState(storedImages);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setPanel(null), []);
  const showToast = useCallback((message: string) => {
    window.clearTimeout(timer.current);
    setToast(message);
    timer.current = window.setTimeout(() => setToast(''), 4500);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const library = useLibrary(showToast, close);
  const archive = useArchive(library, showToast);
  const { stats, queryInput, setQueryInput, indexProgress, loading, error } = library;
  const hasItems = Boolean(stats?.total);
  const ready = !loading && !error;
  const samples = hasItems && stats?.sources.demo === stats?.total;
  const locked = Boolean(panel || archive.busy || archive.pendingImport);
  const pending =
    library.searching || queryInput !== library.debouncedQuery || Boolean(indexProgress);
  const pick = () => input.current?.click();
  const organize = () => setPanel('organize');

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        locked ||
        event.defaultPrevented ||
        event.isComposing ||
        event.key !== '/' ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('input,textarea,select,[contenteditable]')
      )
        return;
      if (!search.current || search.current.disabled) return;
      event.preventDefault();
      search.current.focus();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [locked]);

  useEffect(() => {
    if (locked) setToast('');
  }, [locked]);

  const previousScope = useRef(library.resetKey);
  // Searching or switching folders replaces the narrow reader with a new list.
  // Consume its extra entry too, so one Back press still leaves the workspace.
  useEffect(() => {
    if (previousScope.current !== library.resetKey && history.state?.nestmarkReader) history.back();
    previousScope.current = library.resetKey;
  }, [library.resetKey]);

  function toggleImages(enabled: boolean) {
    setImages(enabled);
    try {
      localStorage.setItem('nestmark.remoteImages', String(enabled));
    } catch {
      showToast('This preference applies to the current tab only.');
    }
  }
  function forget() {
    try {
      forgetAiSettings();
      close();
      showToast('Saved AI settings and key removed.');
    } catch {
      showToast('Could not remove saved settings. Check browser permissions.');
    }
  }

  return (
    <div
      className="workspace"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (!locked && ready) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (locked || !ready) return;
        if (event.dataTransfer.files.length > 1) return showToast('Drop one archive at a time.');
        const file = event.dataTransfer.files[0];
        if (file) void archive.processFile(file);
      }}
    >
      <a className="skip" href="#library">
        Skip to bookmarks
      </a>
      <header className="library-bar" inert={Boolean(archive.busy)}>
        <button
          className="icon-button show-filters"
          aria-label="Folders and filters"
          onClick={() => setPanel('filters')}
          disabled={!hasItems}
        >
          <Icon name="menu" size={22} />
        </button>
        <button
          className="home"
          aria-label={embedded ? 'Refresh library' : 'Back to Nestmark home'}
          onClick={onNavigateHome}
        >
          <Logo />
        </button>
        <label className="search-field">
          <Icon name="search" size={20} />
          <input
            type="search"
            ref={search}
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            aria-label="Search bookmarks"
            placeholder="Search posts, authors, tags"
            disabled={!ready || !hasItems}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) setQueryInput('');
            }}
          />
          {!queryInput && <kbd>/</kbd>}
        </label>
        <div className="bar-actions">
          <button className="btn btn--ghost" onClick={pick} disabled={!ready}>
            <Icon name="upload" />
            {embedded ? 'Restore' : 'Import'}
          </button>
          <button
            className="btn btn--primary"
            onClick={() => setPanel('export')}
            disabled={!ready || !hasItems || pending}
          >
            <Icon name="download" />
            Export
          </button>
          <button
            className="icon-button"
            aria-label="Workspace settings"
            title="Workspace settings"
            onClick={() => setPanel('settings')}
          >
            <Icon name="filters" size={20} />
          </button>
        </div>
      </header>
      <input
        type="file"
        ref={input}
        hidden
        accept=".json,.ndjson,.txt,application/json,application/x-ndjson"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void archive.processFile(file);
        }}
      />
      {samples && <div className="sample-notice">Sample library · Imports replace samples</div>}
      <main
        id="library"
        tabIndex={-1}
        className="library-body"
        aria-busy={pending || loading}
        inert={Boolean(archive.busy)}
      >
        {ready && hasItems && (
          <aside>
            <LibraryNav library={library} organize={organize} />
          </aside>
        )}
        {error ? (
          <div className="notice" role="alert">
            <h1>Couldn’t open the library</h1>
            <p>{error}</p>
            <button className="btn" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        ) : loading ? (
          <div className="notice" role="status">
            <span className="ws-spinner" />
            Opening your library…
            {indexProgress?.total ? (
              <p>
                {indexProgress.indexed} / {indexProgress.total}
              </p>
            ) : null}
          </div>
        ) : !hasItems ? (
          <EmptyLibrary pick={pick} loadDemo={archive.loadDemo} />
        ) : !library.resultIds.length ? (
          <div className="notice" role="status">
            {pending ? (
              'Searching…'
            ) : (
              <>
                <h2>No bookmarks found</h2>
                <p>Try another search or clear your filters.</p>
                <button className="btn" onClick={library.clearFilters}>
                  Clear search and filters
                </button>
              </>
            )}
          </div>
        ) : (
          <BookmarkFeed
            key={library.resetKey}
            ids={library.resultIds}
            total={library.resultTotal}
            items={library.itemsById}
            query={library.debouncedQuery}
            images={images}
            enableImages={() => toggleImages(true)}
            folders={library.foldersForSelect}
            loadMore={library.loadMore}
            onFile={library.handleFolderChange}
            onCreate={library.handleRequestNewFolder}
            onRemove={library.handleRemove}
            heading={<ResultHeading library={library} />}
          />
        )}
      </main>

      {panel === 'filters' && (
        <Modal title="Folders and filters" drawer onClose={close}>
          <LibraryNav library={library} organize={organize} close={close} />
        </Modal>
      )}
      {panel === 'settings' && (
        <Modal title="Workspace settings" onClose={close}>
          <div className="settings-list">
            <section>
              <label>
                <input
                  type="checkbox"
                  checked={images}
                  onChange={(e) => toggleImages(e.target.checked)}
                />{' '}
                {embedded ? 'Show X images' : 'Load remote images'}
              </label>
              <p>
                {embedded
                  ? 'Avatars and previews load from the X image server. Your archive stays in this extension.'
                  : 'Show avatars and previews from external image hosts. Those hosts receive requests from this browser.'}
              </p>
            </section>
            <section>
              <button className="btn" onClick={forget}>
                Forget AI settings &amp; key
              </button>
              <p>Remove saved provider details and credentials from this browser.</p>
            </section>
            {embedded ? (
              <section>
                <strong>Extension library</strong>
                <p>
                  This workspace and the extension share your saved bookmarks. Use the extension
                  popup to clear them.
                </p>
              </section>
            ) : (
              <section>
                <button
                  className="btn remove"
                  disabled={!hasItems || !ready}
                  onClick={() => {
                    close();
                    void archive.clear();
                  }}
                >
                  Clear web workspace
                </button>
                <p>
                  Delete bookmarks on this site. Your extension library, AI settings and downloaded
                  files stay in place.
                </p>
              </section>
            )}
          </div>
        </Modal>
      )}
      {panel === 'organize' && stats && (
        <AiOrganizer
          closeAi={close}
          stats={stats}
          showToast={showToast}
          refreshAfterLibraryChange={library.refreshAfterLibraryChange}
        />
      )}
      {panel === 'export' && <ExportDialog close={close} library={library} showToast={showToast} />}
      {archive.pendingImport && (
        <ImportDialog
          pendingImport={archive.pendingImport}
          close={archive.close}
          runImport={archive.runImport}
        />
      )}
      {archive.busy && <Busy busy={archive.busy} />}
      {dragging && <div className="drop-target">Drop one archive to preview</div>}
      <div className="toast" role="status">
        {toast}
      </div>
    </div>
  );
}
