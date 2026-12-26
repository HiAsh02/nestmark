import { Icon } from '../components/Icon';
import { Dropdown } from '../components/Dropdown';
import type { Library } from './useLibrary';
import type { SortMode } from './search-types';
import { formatNumber } from './format';

interface NavProps {
  library: Library;
  organize: () => void;
  close?: () => void;
}

export function LibraryNav({ library, organize, close }: NavProps) {
  const { folder, source, mediaOnly, stats } = library;
  function choose(next: string | null, media = false) {
    library.setFolder(next);
    library.setMediaOnly(media);
    if (!next) library.setSource(null);
    close?.();
  }
  return (
    <nav className="shelf" aria-label="Library filters">
      <div className="shelf-group">
        <h2>Library</h2>
        <button aria-pressed={!folder && !mediaOnly && !source} onClick={() => choose(null)}>
          <Icon name="bookmark" />
          <span>All bookmarks</span>
          <small>{formatNumber(stats?.total ?? 0)}</small>
        </button>
        <button aria-pressed={mediaOnly} onClick={() => choose(null, true)}>
          <Icon name="media" />
          <span>With media</span>
          <small>{formatNumber(stats?.withMedia ?? 0)}</small>
        </button>
      </div>
      {library.folderList.length > 0 && (
        <div className="shelf-group">
          <h2>Folders</h2>
          {library.folderList.map((name) => (
            <button
              key={name}
              aria-pressed={folder === name}
              onClick={() => choose(name)}
              title={name}
            >
              <Icon name={name === 'Unsorted' ? 'inbox' : 'folder'} />
              <span>{name}</span>
              <small>{formatNumber(stats?.folders[name] ?? 0)}</small>
            </button>
          ))}
        </div>
      )}
      {library.sourceList.length > 1 && (
        <div className="shelf-group">
          <h2>Source</h2>
          {library.sourceList.map((name) => (
            <button
              key={name}
              aria-pressed={source === name}
              onClick={() => {
                library.setSource(source === name ? null : name);
                close?.();
              }}
            >
              <span>{name}</span>
              <small>{formatNumber(stats?.sources[name] ?? 0)}</small>
            </button>
          ))}
        </div>
      )}
      <div className="shelf-foot">
        <button className="btn ws-ai-btn" onClick={organize} disabled={!stats?.total}>
          <Icon name="sparkle" />
          Organize with AI
        </button>
        <small>
          <Icon name="lock" size={15} />
          Stored in this browser
        </small>
      </div>
    </nav>
  );
}

export function ResultHeading({ library: l }: { library: Library }) {
  const scope = [l.folder || (l.mediaOnly ? 'With media' : null), l.source]
    .filter(Boolean)
    .join(' · ');
  const label = scope || (l.hasQuery ? 'Results' : 'All bookmarks');
  const options = [
    { value: 'newest', label: 'Newest' },
    { value: 'oldest', label: 'Oldest' },
  ];
  if (l.hasQuery) options.unshift({ value: 'relevance', label: 'Relevance' });
  return (
    <>
      <strong role="status" title={label}>
        {label} <small>{formatNumber(l.resultTotal)}</small>
      </strong>
      {scope && (
        <button
          className="icon-button"
          aria-label="Clear library filters"
          onClick={() => {
            l.setFolder(null);
            l.setMediaOnly(false);
            l.setSource(null);
          }}
        >
          <Icon name="close" size={15} />
        </button>
      )}
      <Dropdown
        className="sort"
        leadingIcon={<Icon name="sort" size={16} />}
        ariaLabel="Sort bookmarks"
        value={l.activeSort}
        options={options}
        onChange={(value) => l.setSort(value as SortMode)}
        align="end"
      />
    </>
  );
}
