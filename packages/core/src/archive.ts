import {
  ARCHIVE_GENERATOR,
  ARCHIVE_SCHEMA_VERSION,
  type Archive,
  type ArchiveItem,
  type ArchiveMeta,
  type ArchiveOrigin,
  type ArchiveSource,
  type Author,
  type MediaItem,
  type MediaType,
  type MediaVariant,
  type Metrics,
} from './types';

export class ArchiveFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveFormatError';
  }
}

export interface ParseArchiveResult {
  archive: Archive;
  warnings: string[];
}

export interface MergeResult {
  items: ArchiveItem[];
  added: number;
  updated: number;
}

const MEDIA_TYPES: ReadonlySet<string> = new Set<MediaType>([
  'image',
  'video',
  'gif',
  'link',
]);
const ARCHIVE_SOURCES: ReadonlySet<string> = new Set<ArchiveSource>([
  'bookmarks',
  'likes',
  'demo',
]);
const ARCHIVE_ORIGINS: ReadonlySet<string> = new Set<ArchiveOrigin>([
  'extension',
  'demo',
  'import',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return undefined;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

export function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function normalizeHandle(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const handle = value.trim().replace(/^@+/, '').toLowerCase();
  if (!handle) return undefined;
  if (!/^[a-z0-9_]{1,30}$/.test(handle)) return undefined;
  return handle;
}

function normalizeId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  if (typeof value !== 'string') return undefined;
  const id = value.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return undefined;
  return id;
}

function normalizeIsoDate(value: unknown): string | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function extractStatusFromUrl(
  value: string,
): { handle?: string; id?: string } {
  try {
    const url = new URL(value);
    const parts = url.pathname.split('/').filter(Boolean);
    const statusIndex = parts.indexOf('status');
    if (statusIndex < 0) return {};
    const id = normalizeId(parts[statusIndex + 1]);
    const rawHandle = statusIndex > 0 ? parts[statusIndex - 1] : undefined;
    const handle =
      rawHandle && rawHandle !== 'i' && rawHandle !== 'web'
        ? normalizeHandle(rawHandle)
        : undefined;
    return { handle, id };
  } catch {
    return {};
  }
}

export function tweetUrl(handle: string, id: string): string {
  const cleanHandle = normalizeHandle(handle) ?? 'i';
  return `https://x.com/${cleanHandle}/status/${id}`;
}

function parseCount(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;
  }
  if (typeof value !== 'string') return undefined;
  const text = value.trim().replace(/,/g, '');
  const match = /^([\d.]+)\s*([KMB])?(?![A-Za-z])/i.exec(text);
  if (!match) return undefined;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return undefined;
  const suffix = (match[2] ?? '').toUpperCase();
  const multiplier =
    suffix === 'K' ? 1_000 : suffix === 'M' ? 1_000_000 : suffix === 'B' ? 1_000_000_000 : 1;
  return Math.max(0, Math.round(base * multiplier));
}

export function parseMetricCount(value: unknown): number | undefined {
  return parseCount(value);
}

function positiveInt(value: unknown, max = 100_000_000): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  const rounded = Math.round(value);
  return rounded <= max ? rounded : undefined;
}

function normalizeVariants(value: unknown): MediaVariant[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const variants: MediaVariant[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const url = safeHttpUrl(entry.url);
    if (!url) continue;
    const contentType =
      typeof entry.contentType === 'string'
        ? entry.contentType.trim().toLowerCase().slice(0, 80)
        : typeof entry.content_type === 'string'
          ? entry.content_type.trim().toLowerCase().slice(0, 80)
          : undefined;
    const key = `${url}|${contentType ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const variant: MediaVariant = { url };
    if (contentType) variant.contentType = contentType;
    const bitrate = parseCount(entry.bitrate);
    if (bitrate !== undefined) variant.bitrate = bitrate;
    const width = positiveInt(entry.width, 100_000);
    const height = positiveInt(entry.height, 100_000);
    if (width !== undefined) variant.width = width;
    if (height !== undefined) variant.height = height;
    variants.push(variant);
    if (variants.length >= 16) break;
  }
  return variants.length > 0 ? variants : undefined;
}

/** Validates and normalizes media entries coming from imports or X capture. */
export function normalizeMediaItems(value: unknown): MediaItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const media: MediaItem[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const url = safeHttpUrl(entry.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rawType = typeof entry.type === 'string' ? entry.type : 'image';
    const type = MEDIA_TYPES.has(rawType) ? (rawType as MediaType) : 'image';
    const item: MediaItem = { type, url };
    const thumbnailUrl = safeHttpUrl(entry.thumbnailUrl ?? entry.thumbnail_url);
    if (thumbnailUrl) item.thumbnailUrl = thumbnailUrl;
    const downloadUrl = safeHttpUrl(entry.downloadUrl ?? entry.download_url);
    if (downloadUrl) item.downloadUrl = downloadUrl;
    const variants = normalizeVariants(entry.variants);
    if (variants) item.variants = variants;
    const alt = cleanString(entry.alt, 500);
    if (alt) item.alt = alt;
    const width = positiveInt(entry.width, 100_000);
    const height = positiveInt(entry.height, 100_000);
    const durationMs = positiveInt(entry.durationMs ?? entry.duration_ms);
    if (width !== undefined) item.width = width;
    if (height !== undefined) item.height = height;
    if (durationMs !== undefined) item.durationMs = durationMs;
    media.push(item);
    if (media.length >= 24) break;
  }
  return media;
}

/**
 * Returns the best direct download URL for a media item, or undefined when a
 * video/GIF only carries a poster placeholder and still needs resolving.
 */
export function bestMediaDownloadUrl(media: MediaItem): string | undefined {
  if (media.downloadUrl) return safeHttpUrl(media.downloadUrl);
  if (media.type === 'video' || media.type === 'gif') {
    const mp4s = (media.variants ?? [])
      .filter(
        (variant) =>
          variant.url &&
          (variant.contentType ?? '').toLowerCase() === 'video/mp4',
      )
      .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
    return mp4s[0]?.url;
  }
  return safeHttpUrl(media.url);
}

function normalizeMetrics(value: unknown): Metrics | undefined {
  if (!isRecord(value)) return undefined;
  const metrics: Metrics = {};
  for (const key of ['replies', 'reposts', 'likes', 'bookmarks', 'views'] as const) {
    const count = parseCount(value[key]);
    if (count !== undefined) metrics[key] = count;
  }
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

function normalizeTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const tag = cleanString(entry, 40);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 24) break;
  }
  return tags.length > 0 ? tags : undefined;
}

interface ItemParseResult {
  item?: ArchiveItem;
  warning?: string;
}

function parseArchiveItem(
  raw: unknown,
  index: number,
  fallbackCapturedAt: string,
  defaultSource: ArchiveSource,
): ItemParseResult {
  if (!isRecord(raw)) {
    return { warning: `Item ${index + 1}: expected an object, skipped.` };
  }

  const rawAuthor = isRecord(raw.author) ? raw.author : {};
  const rawUrl = safeHttpUrl(raw.url);
  const status = rawUrl ? extractStatusFromUrl(rawUrl) : {};

  const id = normalizeId(raw.id) ?? status.id;
  if (!id) {
    return { warning: `Item ${index + 1}: missing or invalid id, skipped.` };
  }

  const handle =
    normalizeHandle(rawAuthor.handle) ??
    normalizeHandle(rawAuthor.screen_name) ??
    normalizeHandle(rawAuthor.username) ??
    status.handle ??
    'unknown';

  const author: Author = {
    handle,
    name: cleanString(rawAuthor.name, 120) ?? cleanString(rawAuthor.displayName, 120) ?? handle,
  };
  const avatarUrl = safeHttpUrl(
    rawAuthor.avatarUrl ?? rawAuthor.avatar_url ?? rawAuthor.profile_image_url_https,
  );
  if (avatarUrl) author.avatarUrl = avatarUrl;

  const url = rawUrl ?? tweetUrl(handle, id);
  if (raw.text !== undefined && typeof raw.text !== 'string') {
    return { warning: `Item ${index + 1}: text must be a string, skipped.` };
  }
  const text = typeof raw.text === 'string' ? raw.text.replace(/\r\n?/g, '\n').trim() : '';
  const media = normalizeMediaItems(raw.media);
  if (!text && media.length === 0) {
    return { warning: `Item ${index + 1}: no text or media, skipped.` };
  }

  const item: ArchiveItem = {
    id,
    url,
    author,
    text,
    capturedAt: normalizeIsoDate(raw.capturedAt) ?? fallbackCapturedAt,
    media,
    source:
      typeof raw.source === 'string' && ARCHIVE_SOURCES.has(raw.source)
        ? (raw.source as ArchiveSource)
        : defaultSource,
  };

  const createdAt = normalizeIsoDate(raw.createdAt);
  if (createdAt) item.createdAt = createdAt;

  const metrics = normalizeMetrics(raw.metrics);
  if (metrics) item.metrics = metrics;

  const folder = cleanString(raw.folder, 80);
  if (folder) item.folder = folder;

  const tags = normalizeTags(raw.tags);
  if (tags) item.tags = tags;

  return { item };
}

function dedupeAndSort(items: ArchiveItem[]): ArchiveItem[] {
  const byId = new Map<string, ArchiveItem>();
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => {
    const aTime = Date.parse(a.createdAt ?? a.capturedAt) || 0;
    const bTime = Date.parse(b.createdAt ?? b.capturedAt) || 0;
    if (bTime !== aTime) return bTime - aTime;
    return b.id.localeCompare(a.id);
  });
}

export function createArchive(
  items: ArchiveItem[],
  options: {
    source?: ArchiveOrigin;
    generator?: string;
    exportedAt?: string;
    meta?: ArchiveMeta;
  } = {},
): Archive {
  const archive: Archive = {
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    generator: options.generator ?? ARCHIVE_GENERATOR,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    source: options.source ?? 'import',
    items: dedupeAndSort(items),
  };
  if (options.meta) archive.meta = options.meta;
  return archive;
}

export function parseArchiveInput(
  input: unknown,
  options: { defaultSource?: ArchiveSource } = {},
): ParseArchiveResult {
  let rawItems: unknown[];
  let origin: ArchiveOrigin = 'import';
  let generator: string = ARCHIVE_GENERATOR;
  let meta: ArchiveMeta | undefined;
  let warnings: string[] = [];

  if (Array.isArray(input)) {
    rawItems = input;
  } else if (isRecord(input)) {
    if (!Array.isArray(input.items)) {
      throw new ArchiveFormatError('Archive object is missing an "items" array.');
    }
    rawItems = input.items;
    if (typeof input.generator === 'string' && input.generator.trim()) {
      generator = input.generator.trim();
    }
    if (typeof input.source === 'string' && ARCHIVE_ORIGINS.has(input.source)) {
      origin = input.source as ArchiveOrigin;
    }
    if (isRecord(input.meta)) {
      meta = {};
      const syncedAt = normalizeIsoDate(input.meta.syncedAt);
      if (syncedAt) meta.syncedAt = syncedAt;
      if (typeof input.meta.cursor === 'string') meta.cursor = input.meta.cursor;
      if (typeof input.meta.note === 'string') meta.note = input.meta.note;
    }
    if (
      typeof input.schemaVersion === 'number' &&
      input.schemaVersion > ARCHIVE_SCHEMA_VERSION
    ) {
      warnings.push(
        `Archive schema v${input.schemaVersion} is newer than supported v${ARCHIVE_SCHEMA_VERSION}; unknown fields were ignored.`,
      );
    }
  } else {
    throw new ArchiveFormatError('Archive must be a JSON object with an "items" array.');
  }

  const fallbackCapturedAt = new Date().toISOString();
  const defaultSource = options.defaultSource ?? 'bookmarks';
  const items: ArchiveItem[] = [];
  const seen = new Set<string>();

  rawItems.forEach((raw, index) => {
    const result = parseArchiveItem(raw, index, fallbackCapturedAt, defaultSource);
    if (result.warning) warnings.push(result.warning);
    if (!result.item) return;
    if (seen.has(result.item.id)) {
      warnings.push(`Item ${index + 1}: duplicate id ${result.item.id}, skipped.`);
      return;
    }
    seen.add(result.item.id);
    items.push(result.item);
  });

  const archive: Archive = {
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    generator,
    exportedAt: new Date().toISOString(),
    source: origin,
    items: dedupeAndSort(items),
  };
  if (meta) archive.meta = meta;

  return { archive, warnings };
}

export function parseArchiveText(text: string): ParseArchiveResult {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new ArchiveFormatError('The file is empty.');

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (jsonError) {
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length <= 1) {
      throw new ArchiveFormatError(
        `Invalid JSON: ${jsonError instanceof Error ? jsonError.message : 'parse failed'}`,
      );
    }
    const records: unknown[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      try {
        records.push(JSON.parse(lines[i] as string));
      } catch {
        throw new ArchiveFormatError(`Invalid NDJSON on line ${i + 1}.`);
      }
    }
    parsed = records;
  }

  return parseArchiveInput(parsed);
}

function unionTags(a: string[] | undefined, b: string[] | undefined): string[] | undefined {
  if (!a && !b) return undefined;
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const tag of [...(a ?? []), ...(b ?? [])]) {
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 24) break;
  }
  return tags.length > 0 ? tags : undefined;
}

/**
 * Merges media lists without downgrading captured video/GIF variants back to
 * DOM poster placeholders on a later sync. Richer motion media wins, images
 * prefer the incoming list, and link cards are unioned.
 */
export function mergeMediaLists(previous: MediaItem[], incoming: MediaItem[]): MediaItem[] {
  if (previous.length === 0) return normalizeMediaItems(incoming);
  if (incoming.length === 0) return normalizeMediaItems(previous);

  const rank = (items: MediaItem[]) =>
    items.reduce(
      (score, item) =>
        score +
        (item.downloadUrl ? 4 : 0) +
        (item.variants && item.variants.length > 0 ? 2 : 0) +
        (item.type === 'video' || item.type === 'gif' ? 1 : 0),
      0,
    );

  const pickGroup = (predicate: (item: MediaItem) => boolean): MediaItem[] => {
    const prevGroup = previous.filter(predicate);
    const nextGroup = incoming.filter(predicate);
    if (prevGroup.length === 0) return nextGroup;
    if (nextGroup.length === 0) return prevGroup;
    return rank(nextGroup) >= rank(prevGroup) ? nextGroup : prevGroup;
  };

  const motion = pickGroup((item) => item.type === 'video' || item.type === 'gif');
  const images = pickGroup((item) => item.type === 'image');
  const links = [...incoming, ...previous].filter((item) => item.type === 'link');
  return normalizeMediaItems([...motion, ...images, ...links]);
}

/**
 * Merge incoming items into an existing library. Existing folder/tags are preserved
 * when the incoming item does not carry them, so re-syncing never wipes local work.
 */
export function mergeItems(existing: ArchiveItem[], incoming: ArchiveItem[]): MergeResult {
  const byId = new Map<string, ArchiveItem>();
  for (const item of existing) byId.set(item.id, item);

  let added = 0;
  let updated = 0;

  for (const next of incoming) {
    const prev = byId.get(next.id);
    if (!prev) {
      byId.set(next.id, next);
      added += 1;
      continue;
    }
    const merged: ArchiveItem = {
      ...prev,
      ...next,
      author: {
        handle: next.author.handle || prev.author.handle,
        name: next.author.name || prev.author.name,
        ...(next.author.avatarUrl
          ? { avatarUrl: next.author.avatarUrl }
          : prev.author.avatarUrl
            ? { avatarUrl: prev.author.avatarUrl }
            : {}),
      },
      text: next.text || prev.text,
      url: next.url || prev.url,
      createdAt: next.createdAt ?? prev.createdAt,
      media: mergeMediaLists(prev.media, next.media),
      metrics: next.metrics ?? prev.metrics,
      source: next.source,
      capturedAt: next.capturedAt || prev.capturedAt,
    };
    const folder = next.folder ?? prev.folder;
    if (folder) merged.folder = folder;
    const tags = unionTags(prev.tags, next.tags);
    if (tags) merged.tags = tags;
    byId.set(next.id, merged);
    updated += 1;
  }

  return { items: [...byId.values()], added, updated };
}

function csvCell(value: string | number | undefined): string {
  if (value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(archive: Archive): string {
  const header = [
    'id',
    'url',
    'author_handle',
    'author_name',
    'text',
    'created_at',
    'captured_at',
    'folder',
    'tags',
    'likes',
    'reposts',
    'replies',
    'bookmarks',
    'views',
    'media_urls',
  ];
  const rows = archive.items.map((item) =>
    [
      item.id,
      item.url,
      `@${item.author.handle}`,
      item.author.name,
      item.text,
      item.createdAt ?? '',
      item.capturedAt,
      item.folder ?? '',
      (item.tags ?? []).join('; '),
      item.metrics?.likes,
      item.metrics?.reposts,
      item.metrics?.replies,
      item.metrics?.bookmarks,
      item.metrics?.views,
      item.media.map((media) => bestMediaDownloadUrl(media) ?? media.url).join(' '),
    ]
      .map(csvCell)
      .join(','),
  );
  return `${header.join(',')}\r\n${rows.join('\r\n')}\r\n`;
}

export function toMarkdown(archive: Archive): string {
  const parts: string[] = [
    '# Nestmark archive',
    '',
    `_Exported ${archive.exportedAt} · ${archive.items.length} bookmarks_`,
  ];

  for (const item of archive.items) {
    const lines: string[] = [];
    lines.push(`## ${item.author.name} (@${item.author.handle})`);
    lines.push('');
    lines.push(`- **Link:** ${item.url}`);
    lines.push(`- **Saved:** ${item.createdAt ?? 'Unknown'}`);
    lines.push(`- **Folder:** ${item.folder ?? 'Unsorted'}`);
    lines.push(`- **Tags:** ${(item.tags ?? []).join(', ') || '—'}`);
    lines.push('');
    if (item.text) {
      lines.push(item.text);
      lines.push('');
    }
    if (item.media.length > 0) {
      for (const media of item.media) {
        lines.push(`- [${media.type}](${bestMediaDownloadUrl(media) ?? media.url})`);
      }
      lines.push('');
    }
    lines.push(`[Open on X](${item.url})`);
    parts.push(lines.join('\n').trim());
  }

  return `${parts.join('\n\n---\n\n')}\n`;
}

export function toJson(archive: Archive): string {
  return `${JSON.stringify(archive, null, 2)}\n`;
}
