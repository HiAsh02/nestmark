import { useState } from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { Dropdown } from '../components/Dropdown';
import { Icon } from '../components/Icon';
import { formatCompact, formatDate, hostnameOf, initials } from './format';

export function Avatar({ item, images }: { item: ArchiveItem; images: boolean }) {
  const [failed, setFailed] = useState(false);
  const { name, avatarUrl } = item.author;
  const tone = Array.from(item.author.handle).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 5;
  return (
    <span aria-hidden="true" className="avatar" data-tone={tone}>
      {images && avatarUrl && !failed ? (
        <img
          src={avatarUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}

export function PostText({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLowerCase();
  const i = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + needle.length)}</mark>
      {text.slice(i + needle.length)}
    </>
  );
}

interface Props {
  item: ArchiveItem;
  query: string;
  images: boolean;
  sample?: boolean;
  folders?: string[];
  onFile?: (id: string, folder: string | null) => void;
  onCreate?: (id: string) => void;
  onRemove?: (id: string) => void;
}

export function BookmarkCard({
  item,
  query,
  images,
  sample,
  folders,
  onFile,
  onCreate,
  onRemove,
}: Props) {
  const { author, text, media, metrics, folder, id } = item;
  const stats = ['likes', 'reposts', 'replies', 'bookmarks', 'views'] as const;
  const lang = /[\u4e00-\u9fff]/.test(text) ? 'zh' : undefined;
  return (
    <article className="reader-page" aria-label={`Post by ${author.name}`}>
      <header>
        <Avatar item={item} images={images} />
        <div>
          <strong>{author.name}</strong>
          <span>@{author.handle}</span>
        </div>
      </header>
      <p className="post-body" dir="auto" lang={lang}>
        <PostText text={text || 'Media post'} query={query} />
      </p>
      {media.length > 0 && (
        <p className="media-note">
          {item.source === 'demo'
            ? 'Example attachments'
            : 'Saved links only. Download media in the extension.'}
        </p>
      )}
      {media.map((m, i) => {
        const src = m.thumbnailUrl ?? (m.type === 'image' ? m.url : null);
        const label =
          m.type === 'link'
            ? hostnameOf(m.url)
            : (m.type === 'video' || m.type === 'gif') && !m.downloadUrl
              ? 'Poster link'
              : m.type.toUpperCase();
        const content = (
          <>
            {images && src && m.type !== 'link' && (
              <img
                src={src}
                alt={m.alt ?? ''}
                onError={(e) => {
                  e.currentTarget.hidden = true;
                }}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )}
            <span>
              <Icon name={m.type === 'link' ? 'external' : 'media'} />
              {label}
              {m.alt ? ' · ' + m.alt : ''}
            </span>
          </>
        );
        return sample || item.source === 'demo' ? (
          <div className="attachment" key={i}>
            {content}
          </div>
        ) : (
          <a
            className="attachment"
            key={i}
            href={m.downloadUrl ?? m.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {content}
          </a>
        );
      })}
      {item.tags?.length ? (
        <div className="post-tags">
          {item.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      ) : null}
      <div className="post-dates">
        <span>
          {item.createdAt ? 'Published ' + formatDate(item.createdAt) : 'Publication date unknown'}
        </span>
        {!sample && <span>Captured {formatDate(item.capturedAt)}</span>}
      </div>
      {metrics && (
        <dl className="post-stats">
          {stats.map((key) =>
            metrics[key] != null ? (
              <div key={key}>
                <dt>{key}</dt>
                <dd title={String(metrics[key])}>{formatCompact(metrics[key])}</dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
      <footer>
        {onFile && (
          <Dropdown
            ariaLabel="Move to folder"
            title={folder || 'Unsorted'}
            leadingIcon={<Icon name="folder" />}
            value={folder ? 'folder:' + folder : ''}
            options={[
              { value: '', label: 'Unsorted' },
              ...(folders ?? []).map((name) => ({ value: 'folder:' + name, label: name })),
              { value: 'create', label: 'New folder…', kind: 'action' },
            ]}
            onChange={(next) => {
              if (next === 'create') onCreate?.(id);
              else onFile(id, next ? next.slice(7) : null);
            }}
          />
        )}
        {sample ? (
          <span className="sample-origin">
            <Icon name="folder" />
            {folder || 'Unsorted'}
          </span>
        ) : (
          item.source !== 'demo' && (
            <a className="post-link" href={item.url} target="_blank" rel="noopener noreferrer">
              Open on X <Icon name="external" size={15} />
            </a>
          )
        )}
        {onRemove && (
          <button
            type="button"
            className="icon-button remove"
            aria-label="Remove from workspace"
            title="Remove from workspace"
            onClick={() => onRemove(id)}
          >
            <Icon name="trash" />
          </button>
        )}
      </footer>
    </article>
  );
}
