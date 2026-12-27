export const ARCHIVE_SCHEMA_VERSION = 1 as const;
export const ARCHIVE_GENERATOR = 'nestmark/0.1.0' as const;
export const ARCHIVE_FILE_EXTENSION = '.nestmark.json' as const;

export type ArchiveSource = 'bookmarks' | 'likes' | 'demo';
export type ArchiveOrigin = 'extension' | 'demo' | 'import';
export type MediaType = 'image' | 'video' | 'gif' | 'link';

export interface MediaVariant {
  url: string;
  contentType?: string;
  bitrate?: number;
  width?: number;
  height?: number;
}

export interface MediaItem {
  type: MediaType;
  /**
   * Display/canonical URL. For images this is the original image; for videos
   * and GIFs it is the best MP4 when known, otherwise a poster placeholder.
   */
  url: string;
  thumbnailUrl?: string;
  /** Direct downloadable URL (best MP4 for video/GIF, original for images). */
  downloadUrl?: string;
  /** All known variants (for example every video/mp4 rendition and HLS). */
  variants?: MediaVariant[];
  alt?: string;
  width?: number;
  height?: number;
  durationMs?: number;
}

export interface Author {
  handle: string;
  name: string;
  avatarUrl?: string;
}

export interface Metrics {
  replies?: number;
  reposts?: number;
  likes?: number;
  bookmarks?: number;
  views?: number;
}

export interface ArchiveItem {
  /** X status id. Used as the stable primary key. */
  id: string;
  url: string;
  author: Author;
  text: string;
  /** A full line in text marking the start of an X Article preview. */
  articleTitle?: string;
  /** X redirects for URL labels that the timeline shortened visually. */
  shortLinks?: { label: string; href: string }[];
  createdAt?: string;
  capturedAt: string;
  media: MediaItem[];
  metrics?: Metrics;
  folder?: string;
  /** An intentional move to Unsorted takes precedence over imported folders. */
  folderCleared?: boolean;
  tags?: string[];
  source: ArchiveSource;
}

export interface ArchiveMeta {
  syncedAt?: string;
  cursor?: string;
  note?: string;
}

export interface Archive {
  schemaVersion: number;
  generator: string;
  exportedAt: string;
  source: ArchiveOrigin;
  items: ArchiveItem[];
  meta?: ArchiveMeta;
}

export type SyncStatus =
  | 'idle'
  | 'running'
  | 'stopping'
  | 'complete'
  | 'stopped'
  | 'error';

export interface SyncProgress {
  status: SyncStatus;
  captured: number;
  scrolls: number;
  message: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  tabId?: number;
  archivedTotal?: number;
}
