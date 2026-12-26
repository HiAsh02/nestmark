import { memo, useState } from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { Modal } from '../components/Modal';
import { Dropdown, type DropdownOption } from '../components/Dropdown';
import { formatCompact, formatDate, hostnameOf, initials } from './format';

export const NEW_FOLDER_VALUE = '__new__';

interface BookmarkCardProps {
  item: ArchiveItem;
  folders: string[];
  onFolderChange: (id: string, folder: string | null) => void;
  onRequestNewFolder: (id: string) => void;
  showImages: boolean;
  onRemove: (id: string) => void;
}

function Metric({ label, value }: { label: string; value: number | undefined }) {
  if (value === undefined) return null;
  return (
    <span className="bm-metric" title={`${value.toLocaleString('en-US')} ${label}`}>
      <span className="bm-metric__icon" aria-hidden="true">
        {label === 'likes' ? '♥' : label === 'reposts' ? '↻' : '↩'}
      </span>
      {formatCompact(value)}
    </span>
  );
}

export const BookmarkCard = memo(function BookmarkCard({
  item,
  folders,
  onFolderChange,
  onRequestNewFolder,
  showImages,
  onRemove,
}: BookmarkCardProps) {
  const [reading, setReading] = useState(false);
  const currentFolder = item.folder ?? '';
  const text = item.text.trim();
  const visualMedia = item.media.filter((media) => media.type !== 'link').slice(0, 2);
  const linkMedia = item.media.find((media) => media.type === 'link');
  const metrics = item.metrics;
  const hasMetrics =
    metrics !== undefined &&
    (metrics.likes !== undefined || metrics.reposts !== undefined || metrics.replies !== undefined);

  const folderOptions = currentFolder && !folders.includes(currentFolder)
    ? [currentFolder, ...folders]
    : folders;

  const folderSelectOptions: DropdownOption[] = [
    { value: '', label: 'Unsorted' },
    ...folderOptions.map((folder) => ({ value: folder, label: folder })),
    { value: NEW_FOLDER_VALUE, label: 'New folder…', kind: 'action' },
  ];

  return (
    <article className="bm-card" aria-label={`Bookmark by ${item.author.name}`}>
      <header className="bm-head">
        <span className="bm-avatar" aria-hidden="true">
          <span className="bm-avatar__fallback">{initials(item.author.name)}</span>
          {showImages && item.author.avatarUrl && (
            <img
              src={item.author.avatarUrl}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.remove();
              }}
            />
          )}
        </span>
        <div className="bm-identity">
          <div className="bm-name">{item.author.name}</div>
          <div className="bm-handle">@{item.author.handle}</div>
        </div>
        <time className="bm-date" dateTime={item.createdAt ?? item.capturedAt}>
          {formatDate(item.createdAt)}
        </time>
        <button type="button" className="bm-read" onClick={() => setReading(true)}>Read</button>
      </header>
      {reading && (
        <Modal title={item.author.name} subtitle={`@${item.author.handle} · ${currentFolder || 'Unsorted'}`}
          onClose={() => setReading(false)}>
          <p className="bm-full">{text || 'Media post'}</p>
          <p className="ai-hint">Published {formatDate(item.createdAt)} · Captured {formatDate(item.capturedAt)}</p>
          {item.tags?.length ? <p className="bm-full">{item.tags.map(tag => '#' + tag).join(' ')}</p> : null}
          <a href={item.url} target="_blank" rel="noopener noreferrer">Open source post ↗</a>
          {item.media.map((media, index) => (
            <p key={media.url} className="bm-full">
              <a href={media.downloadUrl ?? media.url} target="_blank" rel="noopener noreferrer">
                {media.alt || `Open ${media.type} ${index + 1}`} ↗
              </a>
            </p>
          ))}
        </Modal>
      )}

      <p className={`bm-text${text ? '' : ' is-empty'}`}>{text || 'Media post'}</p>

      {(visualMedia.length > 0 || linkMedia) && (
        <div className="bm-media">
          {visualMedia.map((media) => (
            <a
              key={media.url}
              className="bm-thumb"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={-1}
              aria-hidden="true"
            >
              {showImages && <img
                src={media.thumbnailUrl ?? media.url}
                alt=""
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={(event) => {
                  event.currentTarget.remove();
                }}
              />}
              {(!showImages || media.type !== 'image') && (
                <span className="bm-thumb__badge">{media.type.toUpperCase()}</span>
              )}
            </a>
          ))}
          {linkMedia && (
            <a
              className="bm-link-chip"
              href={linkMedia.url}
              target="_blank"
              rel="noopener noreferrer"
              title={linkMedia.alt ?? linkMedia.url}
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.5 1.5" />
                <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.5-1.5" />
              </svg>
              <span>{hostnameOf(linkMedia.url)}</span>
            </a>
          )}
        </div>
      )}

      <footer className="bm-foot">
        <Dropdown
          className="bm-folder-trigger"
          ariaLabel={`Folder for bookmark by @${item.author.handle}`}
          value={currentFolder}
          options={folderSelectOptions}
          menuLabel="Move to folder"
          align="start"
          leadingIcon={
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
            </svg>
          }
          onChange={(value) => {
            if (value === NEW_FOLDER_VALUE) onRequestNewFolder(item.id);
            else onFolderChange(item.id, value || null);
          }}
        />

        <div className="bm-foot__right">
          {hasMetrics && metrics && (
            <span className="bm-metrics">
              <Metric label="likes" value={metrics.likes} />
              <Metric label="reposts" value={metrics.reposts} />
              <Metric label="replies" value={metrics.replies} />
            </span>
          )}
          <a
            className="bm-open"
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open bookmark by @${item.author.handle} on X`}
          >
            Open
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 17 17 7M9 7h8v8" />
            </svg>
          </a>
          <button
            type="button"
            className="bm-remove"
            onClick={() => onRemove(item.id)}
            aria-label={`Remove bookmark by @${item.author.handle}`}
            title="Remove from local library"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
            </svg>
          </button>
        </div>
      </footer>
    </article>
  );
});
