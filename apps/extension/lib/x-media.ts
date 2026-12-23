import {
  bestMediaDownloadUrl,
  normalizeMediaItems,
  safeHttpUrl,
  type MediaItem,
  type MediaType,
  type MediaVariant,
} from '@nestmark/core';

const GRAPHQL_MEDIA_OPERATION_RE =
  /\/(Bookmarks|Bookmark[A-Za-z]*|TweetDetail|TweetResult[A-Za-z]*|TweetLookup|UserTweets|SearchTimeline)\b/;

export function isRelevantGraphqlUrl(url: string): boolean {
  return url.includes('/i/api/graphql/') && GRAPHQL_MEDIA_OPERATION_RE.test(url);
}

/**
 * Same public token transform used by react-tweet / yt-dlp for X's embed
 * endpoint. The endpoint is best-effort: X may reject anonymous lookups with
 * 403/429, which is why passively captured GraphQL media is the primary path.
 */
export function syndicationToken(tweetId: string): string {
  return ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

export function syndicationUrl(tweetId: string): string {
  return `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(tweetId)}&token=${syndicationToken(tweetId)}&lang=en`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function imageUrlWithName(
  raw: string,
  name: 'orig' | 'small' | 'large' | 'medium',
): string {
  try {
    const url = new URL(raw);
    url.searchParams.set('name', name);
    return url.toString();
  } catch {
    return raw;
  }
}

function normalizeImageBase(raw: unknown): string | undefined {
  const safe = safeHttpUrl(raw);
  if (!safe) return undefined;
  return imageUrlWithName(safe, 'orig');
}

function variantsFromVideoInfo(videoInfo: Record<string, unknown> | null): MediaVariant[] {
  if (!videoInfo || !Array.isArray(videoInfo.variants)) return [];
  const variants: MediaVariant[] = [];
  const seen = new Set<string>();
  for (const raw of videoInfo.variants) {
    if (!isRecord(raw)) continue;
    const url = safeHttpUrl(raw.url);
    if (!url) continue;
    const contentType = stringValue(raw.content_type)?.toLowerCase();
    const key = `${url}|${contentType ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const variant: MediaVariant = { url };
    if (contentType) variant.contentType = contentType;
    const bitrate = numberValue(raw.bitrate);
    if (bitrate !== undefined) variant.bitrate = Math.max(0, Math.round(bitrate));
    variants.push(variant);
    if (variants.length >= 16) break;
  }
  return variants;
}

/**
 * Converts X's media entity array (GraphQL `extended_entities.media` or the
 * syndication `mediaDetails` array) into Nestmark media items. Video and GIF
 * items carry every variant plus the highest-bitrate MP4 as downloadUrl.
 */
export function mediaFromEntities(entities: unknown): MediaItem[] {
  if (!Array.isArray(entities)) return [];
  const items: MediaItem[] = [];

  for (const raw of entities) {
    if (!isRecord(raw)) continue;
    const rawType = stringValue(raw.type)?.toLowerCase();
    const baseUrl = safeHttpUrl(raw.media_url_https ?? raw.media_url);
    const originalInfo = isRecord(raw.original_info) ? raw.original_info : null;
    const width = numberValue(originalInfo?.width);
    const height = numberValue(originalInfo?.height);
    const alt = stringValue(raw.ext_alt_text)?.slice(0, 500);

    const addDimensions = (item: MediaItem) => {
      if (width !== undefined && width > 0) item.width = Math.round(width);
      if (height !== undefined && height > 0) item.height = Math.round(height);
      if (alt) item.alt = alt;
    };

    if (rawType === 'photo') {
      if (!baseUrl) continue;
      const original = normalizeImageBase(baseUrl);
      if (!original) continue;
      const thumb = safeHttpUrl(imageUrlWithName(baseUrl, 'small')) ?? original;
      const item: MediaItem = {
        type: 'image',
        url: original,
        thumbnailUrl: thumb,
        downloadUrl: original,
      };
      addDimensions(item);
      items.push(item);
      continue;
    }

    if (rawType === 'video' || rawType === 'animated_gif' || rawType === 'gif') {
      const isGif = rawType !== 'video';
      const videoInfo = isRecord(raw.video_info) ? raw.video_info : null;
      const variants = variantsFromVideoInfo(videoInfo);
      const bestMp4 = variants
        .filter((variant) => variant.contentType === 'video/mp4')
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
      const poster = baseUrl;
      const displayUrl = bestMp4?.url ?? poster;
      if (!displayUrl) continue;

      const item: MediaItem = {
        type: isGif ? 'gif' : 'video',
        url: displayUrl,
      };
      if (poster) item.thumbnailUrl = poster;
      if (bestMp4) item.downloadUrl = bestMp4.url;
      if (variants.length > 0) item.variants = variants;
      const durationMs = numberValue(videoInfo?.duration_millis);
      if (durationMs !== undefined && durationMs > 0) item.durationMs = Math.round(durationMs);
      addDimensions(item);
      items.push(item);
    }
  }

  return normalizeMediaItems(items);
}

function mediaEntitiesFromLegacy(legacy: Record<string, unknown>): unknown[] {
  const extended = isRecord(legacy.extended_entities) ? legacy.extended_entities.media : undefined;
  if (Array.isArray(extended) && extended.length > 0) return extended;
  const entities = isRecord(legacy.entities) ? legacy.entities.media : undefined;
  return Array.isArray(entities) ? entities : [];
}

function unwrapTweet(node: unknown): Record<string, unknown> | null {
  if (!isRecord(node)) return null;
  if (isRecord(node.tweet)) {
    const inner = unwrapTweet(node.tweet);
    if (inner) return inner;
  }
  if (isRecord(node.result)) {
    const inner = unwrapTweet(node.result);
    if (inner) return inner;
  }
  return isRecord(node.legacy) ? node : null;
}

/**
 * Walks a GraphQL response and maps every embedded tweet id to its media.
 * Handles TweetWithVisibilityResults, retweets (outer id gets the retweeted
 * media) and quoted tweets (indexed under their own ids).
 */
export function extractMediaFromGraphql(payload: unknown): Record<string, MediaItem[]> {
  const found = new Map<string, MediaItem[]>();
  const seen = new WeakSet<object>();
  let visited = 0;

  const visit = (node: unknown, depth: number): void => {
    if (visited > 40_000 || depth > 32) return;
    if (Array.isArray(node)) {
      for (const entry of node) visit(entry, depth + 1);
      return;
    }
    if (!isRecord(node)) return;
    if (seen.has(node)) return;
    seen.add(node);
    visited += 1;

    const typename = stringValue(node.__typename);
    const legacy = isRecord(node.legacy) ? node.legacy : null;
    const restId = stringValue(node.rest_id);
    const legacyId = legacy ? stringValue(legacy.id_str) : undefined;
    const id = restId && /^\d+$/.test(restId) ? restId : legacyId && /^\d+$/.test(legacyId) ? legacyId : null;

    if (legacy && id && (!typename || typename === 'Tweet' || typename === 'TweetWithVisibilityResults')) {
      let media = mediaFromEntities(mediaEntitiesFromLegacy(legacy));
      if (media.length === 0) {
        const retweeted = unwrapTweet(legacy.retweeted_status_result);
        if (retweeted && isRecord(retweeted.legacy)) {
          media = mediaFromEntities(mediaEntitiesFromLegacy(retweeted.legacy));
        }
      }
      if (media.length > 0) {
        const existing = found.get(id);
        if (!existing || existing.length < media.length) found.set(id, media);
      }
    }

    for (const [key, value] of Object.entries(node)) {
      if (key === 'legacy') {
        if (legacy?.retweeted_status_result) visit(legacy.retweeted_status_result, depth + 1);
        if (legacy?.quoted_status_result) visit(legacy.quoted_status_result, depth + 1);
        continue;
      }
      if (key === 'core' || key === 'user_results' || key === 'user' || key === 'author' || key === 'avatar') {
        continue;
      }
      visit(value, depth + 1);
    }
  };

  visit(payload, 0);
  return Object.fromEntries(found);
}

export function parseSyndicationPayload(payload: unknown): MediaItem[] {
  if (!isRecord(payload)) return [];
  return mediaFromEntities(Array.isArray(payload.mediaDetails) ? payload.mediaDetails : []);
}

export type MediaResolveErrorCode =
  | 'INVALID'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'EMPTY'
  | 'NETWORK';

export class MediaResolveError extends Error {
  readonly code: MediaResolveErrorCode;

  constructor(code: MediaResolveErrorCode, message: string) {
    super(message);
    this.name = 'MediaResolveError';
    this.code = code;
  }
}

export async function fetchSyndicationMedia(
  tweetId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MediaItem[]> {
  if (!/^\d+$/.test(tweetId)) {
    throw new MediaResolveError('INVALID', 'Invalid post id.');
  }

  let response: Response;
  try {
    response = await fetchImpl(syndicationUrl(tweetId), {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new MediaResolveError('NETWORK', 'Could not reach X to resolve media for this post.');
  }

  if (response.status === 404) {
    throw new MediaResolveError('NOT_FOUND', 'This post is unavailable, deleted, or not public.');
  }
  if (response.status === 401 || response.status === 403) {
    throw new MediaResolveError('FORBIDDEN', 'X refused the public media lookup for this post.');
  }
  if (response.status === 429) {
    throw new MediaResolveError('RATE_LIMITED', 'X rate-limited the media lookup. Try again later.');
  }
  if (!response.ok) {
    throw new MediaResolveError('NETWORK', `X returned HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new MediaResolveError('EMPTY', 'X returned an unexpected response.');
  }

  const media = parseSyndicationPayload(payload);
  if (media.length === 0) {
    throw new MediaResolveError('EMPTY', 'No public media was found for this post.');
  }
  return media;
}

/** Replaces DOM poster placeholders with captured media while keeping link cards. */
export function mergeCapturedMedia(
  domMedia: MediaItem[],
  captured: MediaItem[] | undefined,
): MediaItem[] {
  if (!captured || captured.length === 0) return domMedia;
  const seen = new Set<string>();
  const merged: MediaItem[] = [];
  for (const item of [...captured, ...domMedia.filter((entry) => entry.type === 'link')]) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    merged.push(item);
  }
  return normalizeMediaItems(merged);
}

export function visualMedia(media: MediaItem[]): MediaItem[] {
  return media.filter((item) => item.type !== 'link');
}

export interface DownloadableMedia {
  media: MediaItem;
  url: string;
}

/**
 * Selects media matching the requested types that have a direct download URL.
 * Legacy video/GIF placeholder posters are omitted so the caller can resolve.
 */
export function selectDownloadableMedia(
  media: MediaItem[],
  types: ReadonlyArray<MediaType>,
): DownloadableMedia[] {
  const allowed = new Set<MediaType>(types);
  const selected: DownloadableMedia[] = [];
  for (const item of media) {
    if (!allowed.has(item.type)) continue;
    const url = bestMediaDownloadUrl(item);
    if (!url) continue;
    selected.push({ media: item, url });
  }
  return selected;
}

export function mediaFileExtension(media: MediaItem): string {
  if (media.type === 'video' || media.type === 'gif') return 'mp4';
  try {
    const url = new URL(media.downloadUrl ?? media.url);
    const format = url.searchParams.get('format')?.toLowerCase();
    const allowed = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);
    if (format && allowed.has(format)) return format === 'jpeg' ? 'jpg' : format;
    const ext = /\.([a-z0-9]{2,5})$/i.exec(url.pathname)?.[1]?.toLowerCase();
    if (ext && allowed.has(ext)) return ext === 'jpeg' ? 'jpg' : ext;
  } catch {
    // Fall through to jpg.
  }
  return 'jpg';
}

export function buildMediaFilename(
  handle: string,
  tweetId: string,
  media: MediaItem,
  index: number,
  total: number,
): string {
  const cleanHandle = handle.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 30) || 'x';
  const cleanId = tweetId.replace(/[^0-9]/g, '') || 'media';
  const kind = media.type === 'gif' ? '-gif' : media.type === 'video' ? '-video' : '';
  const suffix = total > 1 ? `-${index + 1}` : '';
  return `nestmark/${cleanHandle}/${cleanId}${kind}${suffix}.${mediaFileExtension(media)}`;
}
