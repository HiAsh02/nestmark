import { useState } from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { Dropdown } from '../components/Dropdown';
import { Icon } from '../components/Icon';
import { formatCompact, formatDate, initials } from './format';
import { allowedImage, readingParts } from './reading';
import PostMedia from './PostMedia';

export function Avatar({ item, images }: { item: ArchiveItem; images: boolean }) {
  const [failed, setFailed] = useState(false);
  const { name, avatarUrl } = item.author;
  const tone = Array.from(item.author.handle).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 5;
  return (
    <span aria-hidden="true" className="avatar" data-tone={tone}>
      {images && allowedImage(avatarUrl) && !failed ? (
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
  enableImages?: () => void;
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
  enableImages,
  sample,
  folders,
  onFile,
  onCreate,
  onRemove,
}: Props) {
  const { author, text, metrics, folder, id } = item;
  const { intro, title, excerpt } = readingParts(item);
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
      <div className="post-body" lang={lang}>
        {intro
          .split(/\n{2,}/)
          .filter(Boolean)
          .map((part, i) => (
            <p key={i} dir="auto">
              <PostText text={part} query={query} />
            </p>
          ))}
        {title && (
          <div className="article-preview">
            <h2 dir="auto">
              <PostText text={title} query={query} />
            </h2>
            {excerpt && (
              <p dir="auto">
                <PostText text={excerpt} query={query} />
              </p>
            )}
          </div>
        )}
      </div>
      <PostMedia
        key={String(images)}
        item={item}
        images={images}
        sample={sample}
        enableImages={enableImages}
      />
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
