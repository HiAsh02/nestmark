import { useEffect, useRef, useState } from 'react';
import type { ArchiveItem, MediaItem } from '@nestmark/core';
import { Icon } from '../components/Icon';
import { hostnameOf } from './format';
import { embedded } from './environment';
import { pictureSources } from './reading';

function Picture({ media, small = false }: { media: MediaItem; small?: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const sources = pictureSources(media, small);
  if (!sources[attempt])
    return small ? null : (
      <span className="missing-image">
        <Icon name="media" />
        Preview unavailable
      </span>
    );
  return (
    <img
      src={sources[attempt]}
      alt={small ? '' : media.alt || ''}
      decoding="async"
      loading={small ? 'lazy' : 'eager'}
      referrerPolicy="no-referrer"
      onError={() => setAttempt((v) => v + 1)}
    />
  );
}

export function Thumbnail({ media }: { media: MediaItem[] }) {
  const first = media.find((m) => pictureSources(m, true).length);
  return first ? (
    <span className="row-thumb">
      <Picture key={first.url} media={first} small />
    </span>
  ) : null;
}

function Viewer({
  photos,
  start,
  close,
}: {
  photos: MediaItem[];
  start: number;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  const [zoom, setZoom] = useState(false);
  const photo = photos[index];
  function step(delta: number) {
    setZoom(false);
    setIndex((i) => (i + delta + photos.length) % photos.length);
  }
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="picture-viewer"
      aria-label="Image preview"
      onCancel={close}
      onKeyDownCapture={(e) => {
        if (e.key === '/') e.stopPropagation();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          step(e.key === 'ArrowRight' ? 1 : -1);
        }
        if (e.key === 'Escape') e.stopPropagation();
      }}
    >
      <div className="picture-toolbar">
        {photos.length > 1 && (
          <>
            <button aria-label="Previous image" onClick={() => step(-1)}>
              <Icon name="back" />
            </button>
            <span aria-live="polite">
              {index + 1} / {photos.length}
            </span>
            <button aria-label="Next image" onClick={() => step(1)}>
              <Icon name="arrow" />
            </button>
          </>
        )}
        <a href={photo.downloadUrl ?? photo.url} target="_blank" rel="noreferrer">
          Open original <Icon name="external" size={15} />
        </a>
        <button aria-label="Close preview" onClick={close}>
          <Icon name="close" size={22} />
        </button>
      </div>
      <div className="picture-scroll" key={index}>
        <button
          className="picture-zoom"
          aria-label={zoom ? 'Fit image' : 'Zoom image'}
          aria-pressed={zoom}
          onClick={() => setZoom(!zoom)}
        >
          <Picture key={photo.url} media={photo} />
        </button>
      </div>
    </dialog>
  );
}

export default function PostMedia({
  item,
  images,
  sample,
  enableImages,
}: {
  item: ArchiveItem;
  images: boolean;
  sample?: boolean;
  enableImages?: () => void;
}) {
  const [view, setView] = useState<number | null>(null);
  const demo = sample || item.source === 'demo';
  const photos = item.media.filter(
    (m) => m.type === 'image' && images && !demo && pictureSources(m).length,
  );
  const other = item.media.filter((m) => !photos.includes(m));
  if (!item.media.length) return null;
  return (
    <div className="post-media">
      {!images && !demo && enableImages && item.media.some((m) => pictureSources(m).length > 0) && (
        <button className="btn show-images" onClick={enableImages}>
          <Icon name="media" />
          {embedded ? 'Show X images' : 'Load remote images'}
        </button>
      )}
      {photos.length > 0 && (
        <div className="photo-grid" data-multi={photos.length > 1}>
          {photos.map((m, i) => (
            <button
              className="photo"
              key={m.url}
              aria-label={`View image ${i + 1} of ${photos.length}`}
              onClick={() => setView(i)}
            >
              <Picture media={m} />
            </button>
          ))}
        </div>
      )}
      {view !== null && photos[view] && (
        <Viewer photos={photos} start={view} close={() => setView(null)} />
      )}
      {other.map((m, i) => {
        const link = m.type === 'link';
        const image = m.type === 'image';
        const label = link
          ? hostnameOf(m.url)
          : image
            ? 'Open image'
            : m.type === 'gif'
              ? 'GIF'
              : 'Video';
        const content = (
          <>
            <Icon name={link ? 'external' : 'media'} size={17} />
            <span>
              {label}
              {m.alt && m.alt.toLowerCase() !== 'image' ? ' · ' + m.alt : ''}
            </span>
          </>
        );
        if (demo)
          return (
            <div className="attachment" key={i}>
              {content}
            </div>
          );
        const video =
          !link &&
          !image &&
          images &&
          m.downloadUrl &&
          /^https:\/\/video\.twimg\.com\//.test(m.downloadUrl);
        return (
          <div className="other-media" key={m.url}>
            {video ? (
              <video
                controls
                playsInline
                preload="none"
                poster={pictureSources(m)[0]}
                src={m.downloadUrl}
              />
            ) : (
              images && !image && pictureSources(m).length > 0 && <Picture media={m} />
            )}
            <a
              className="attachment"
              target="_blank"
              rel="noreferrer"
              href={m.downloadUrl || m.url}
            >
              {content}
            </a>
          </div>
        );
      })}
    </div>
  );
}
