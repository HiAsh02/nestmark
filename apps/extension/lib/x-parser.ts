import {
  isXShortLink,
  normalizeHandle,
  parseMetricCount,
  safeHttpUrl,
  tweetUrl,
  type ArchiveItem,
  type MediaItem,
  type Metrics,
} from '@nestmark/core';
import { imageUrlWithName } from './x-media';

const STATUS_HREF_RE = /^\/([A-Za-z0-9_]{1,30}|i\/web)\/status\/(\d+)(?:[/?#]|$)/;

export interface ParsedStatusHref {
  id: string;
  handle?: string;
  url: string;
}

export function parseStatusHref(href: string): ParsedStatusHref | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href, 'https://x.com');
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  if (host !== 'x.com' && host !== 'twitter.com') return null;

  const match = STATUS_HREF_RE.exec(url.pathname);
  if (!match) return null;
  const rawHandle = match[1] ?? '';
  const id = match[2] ?? '';
  if (!/^\d+$/.test(id)) return null;
  const handle = rawHandle.includes('/') ? undefined : normalizeHandle(rawHandle);
  const result: ParsedStatusHref = {
    id,
    url: `https://x.com/${rawHandle}/status/${id}`,
  };
  if (handle) result.handle = handle;
  return result;
}

function textOf(element: Element | null | undefined): string {
  if (!element) return '';
  const maybeHtml = element as HTMLElement;
  const inner = typeof maybeHtml.innerText === 'string' ? maybeHtml.innerText : '';
  const raw = inner.trim().length > 0 ? inner : (element.textContent ?? '');
  return raw.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
}

function readableText(node: Element | null, links: NonNullable<ArchiveItem['shortLinks']>): string {
  if (!node?.querySelector('img[alt], a[href], br')) return textOf(node);
  const copy = node.cloneNode(true) as Element;
  for (const img of copy.querySelectorAll('img[alt]')) {
    img.replaceWith(img.getAttribute('alt') ?? '');
  }
  // X splits the scheme, visible path and overflow into separate inline boxes.
  // Read the anchor as one unit, without treating layout breaks as author text.
  for (const a of copy.querySelectorAll('a[href]')) {
    const label = a.textContent?.replace(/\s+/g, '') ?? '';
    const href = safeHttpUrl(a.getAttribute('href'));
    if (!href || !/^(?:https?:\/\/|(?:[\w-]+\.)+[\w-]+[/…])/i.test(label)) continue;
    if (!isXShortLink(href)) {
      a.replaceWith(href);
      continue;
    }
    const expanded = safeHttpUrl(a.getAttribute('data-expanded-url')) ?? safeHttpUrl(a.getAttribute('title'));
    if (expanded && !/(?:%E2%80%A6|\.{3})$/i.test(expanded)) {
      a.replaceWith(expanded);
      continue;
    }
    const display = /^https?:\/\//i.test(label) ? label : 'https://' + label;
    if (display !== href && links.length < 32) links.push({ label: display, href });
    a.replaceWith(display);
  }
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
  return (copy.textContent ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
}

function articlePreview(article: Element): Element[] {
  // Both layouts render the title and excerpt outside tweetText.
  const cover = article.querySelector('[data-testid="article-cover-image"]');
  if (cover && cover.closest('article') === article && !cover.closest('[role="link"]')) {
    const preview = cover.nextElementSibling;
    if (preview && !preview.matches('[data-testid], [role]')) {
      return Array.from(preview.children)
        .slice(0, 2)
        .filter(node => node.tagName === 'DIV' && !node.matches('[role], [data-testid]'));
    }
  }

  // Without a cover X renders a badge beside the title, then a sibling
  // excerpt. Never fall back to the full row (author, buttons, quotes).
  for (const title of article.querySelectorAll('div[dir="auto"]')) {
    if (title.closest('article') !== article ||
        title.closest('[role="link"], [role="group"], [data-testid="User-Name"], [data-testid="tweetText"]')) continue;
    const badge = title.previousElementSibling;
    const excerpt = title.parentElement?.nextElementSibling;
    if (!badge?.querySelector('[role="img"]') || !excerpt?.matches('div[dir="auto"]')) continue;
    if (/^(Article|文章|长文|長文)$/i.test(textOf(badge))) return [title, excerpt];
  }
  return [];
}

function postText(article: Element): Pick<ArchiveItem, 'text' | 'articleTitle' | 'shortLinks'> {
  const links: NonNullable<ArchiveItem['shortLinks']> = [];
  const body = readableText(
    article.querySelector('[data-testid="tweetText"]') ?? article.querySelector('div[lang]'),
    links,
  );
  const preview = articlePreview(article).map(node => readableText(node, links));
  const parts = preview.filter(part => part && !body.includes(part));
  const text = [body, [...new Set(parts)].join('\n')].filter(Boolean).join('\n\n');
  const title = preview[0];
  return {
    text,
    ...(title && text.split('\n').includes(title) ? { articleTitle: title } : {}),
    ...(links.length ? { shortLinks: links } : {}),
  };
}

function absoluteHttpUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    return safeHttpUrl(new URL(trimmed, 'https://x.com').toString());
  } catch {
    return undefined;
  }
}

function parseMetricElement(element: Element | null): number | undefined {
  if (!element) return undefined;
  const label = element.getAttribute('aria-label') ?? element.getAttribute('title') ?? '';
  const match = /^\s*([\d.,]+(?:\s*[KMB](?![A-Za-z]))?)/i.exec(label);
  if (!match) return undefined;
  return parseMetricCount(match[1]);
}

function findMetric(article: Element, testIds: string[]): number | undefined {
  for (const testId of testIds) {
    const value = parseMetricElement(article.querySelector(`[data-testid="${testId}"]`));
    if (value !== undefined) return value;
  }
  return undefined;
}

function parseMetrics(article: Element): Metrics | undefined {
  const metrics: Metrics = {};
  const replies = findMetric(article, ['reply']);
  const reposts = findMetric(article, ['retweet', 'unretweet']);
  const likes = findMetric(article, ['like', 'unlike']);
  const bookmarks = findMetric(article, ['bookmark', 'removeBookmark']);
  const views = parseMetricElement(article.querySelector('a[href$="/analytics"]'));

  if (replies !== undefined) metrics.replies = replies;
  if (reposts !== undefined) metrics.reposts = reposts;
  if (likes !== undefined) metrics.likes = likes;
  if (bookmarks !== undefined) metrics.bookmarks = bookmarks;
  if (views !== undefined) metrics.views = views;
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

function parseMedia(article: Element): MediaItem[] {
  const media: MediaItem[] = [];
  const seen = new Set<string>();

  const push = (item: MediaItem) => {
    if (seen.has(item.url)) return;
    seen.add(item.url);
    media.push(item);
    if (media.length >= 12) return;
  };

  for (const player of Array.from(article.querySelectorAll('[data-testid="videoPlayer"]'))) {
    if (media.length >= 12) break;
    const video = player.querySelector('video');
    const posterRaw = video?.getAttribute('poster') ?? player.querySelector('img')?.getAttribute('src');
    const poster = absoluteHttpUrl(posterRaw);
    if (!poster) continue;
    const label = (player.getAttribute('aria-label') ?? player.textContent ?? '').toLowerCase();
    const type = label.includes('gif') ? 'gif' : 'video';
    push({ type, url: poster, thumbnailUrl: poster, alt: type === 'gif' ? 'Animated GIF' : 'Video preview' });
  }

  const imageNodes = Array.from(
    article.querySelectorAll('[data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media"]'),
  );
  for (const node of imageNodes) {
    if (media.length >= 12) break;
    if (node.closest('[data-testid="videoPlayer"]')) continue;
    const raw = node.getAttribute('src') ?? (node as HTMLImageElement).currentSrc ?? '';
    if (!raw || raw.includes('profile_images') || raw.includes('emoji')) continue;
    const base = absoluteHttpUrl(raw);
    if (!base) continue;
    const large = absoluteHttpUrl(imageUrlWithName(base, 'large')) ?? base;
    const small = absoluteHttpUrl(imageUrlWithName(base, 'small')) ?? large;
    const original = absoluteHttpUrl(imageUrlWithName(base, 'orig')) ?? large;
    const alt = node.getAttribute('alt') ?? undefined;
    push({
      type: 'image',
      url: large,
      thumbnailUrl: small,
      downloadUrl: original,
      ...(alt ? { alt } : {}),
    });
  }

  for (const anchor of Array.from(article.querySelectorAll('[data-testid="card.wrapper"] a[href]'))) {
    if (media.length >= 12) break;
    const url = absoluteHttpUrl(anchor.getAttribute('href'));
    if (!url) continue;
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      if (host === 'x.com' || host === 'twitter.com') continue;
    } catch {
      continue;
    }
    const card = anchor.closest('[data-testid="card.wrapper"]') ?? anchor;
    const alt = textOf(card).slice(0, 160) || undefined;
    push({ type: 'link', url, ...(alt ? { alt } : {}) });
  }

  return media;
}

function parseAuthor(article: Element, status: ParsedStatusHref): ArchiveItem['author'] {
  const userName = article.querySelector('[data-testid="User-Name"]');
  const lines = userName ? textOf(userName).split('\n').map((line) => line.trim()).filter(Boolean) : [];
  const spanTexts = userName
    ? Array.from(userName.querySelectorAll('span'))
        .map((span) => (span.textContent ?? '').trim())
        .filter(Boolean)
    : [];

  let handle = status.handle;
  if (!handle && userName) {
    const links = Array.from(userName.querySelectorAll<HTMLAnchorElement>('a[href]'));
    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      const text = (link.textContent ?? '').trim();
      const match = /^\/([A-Za-z0-9_]{1,30})\/?$/.exec(href);
      if (!match) continue;
      const candidate = normalizeHandle(match[1]);
      if (!candidate) continue;
      if (text.startsWith('@') || text.toLowerCase() === `@${candidate}`) {
        handle = candidate;
        break;
      }
    }
  }
  if (!handle) {
    const fallbackHandle = [...lines, ...spanTexts]
      .filter((line) => line.startsWith('@'))
      .map((line) => normalizeHandle(line.slice(1).split(/[\s·]/)[0] ?? ''))
      .find((value): value is string => Boolean(value));
    handle = fallbackHandle;
  }
  if (!handle) handle = 'unknown';

  const timeLabel = textOf(userName?.querySelector('time'));
  const name =
    [...lines, ...spanTexts].find(
      (line) =>
        line !== timeLabel &&
        !line.startsWith('@') &&
        !line.includes('@') &&
        line !== '·' &&
        !/^[\d.,KMB]+$/i.test(line) &&
        line.toLowerCase() !== handle,
    ) ?? handle;

  const avatarNode =
    userName?.querySelector('img[src*="profile_images"]') ??
    article.querySelector('img[src*="profile_images"]');
  const avatarUrl = absoluteHttpUrl(avatarNode?.getAttribute('src'));

  return {
    handle,
    name,
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

/**
 * Parses one rendered X timeline article into our archive item.
 * Selectors are deliberately treated as hints: missing optional pieces never
 * reject the tweet, only a missing status link/id does.
 */
export function parseTweetArticle(
  article: Element,
  capturedAt: string = new Date().toISOString(),
): ArchiveItem | null {
  const timeEl = article.querySelector('time[datetime]');
  const timeAnchor = timeEl?.closest('a[href*="/status/"]');
  let status = timeAnchor
    ? parseStatusHref(timeAnchor.getAttribute('href') ?? '')
    : null;

  if (!status) {
    for (const anchor of Array.from(article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]'))) {
      const parsed = parseStatusHref(anchor.getAttribute('href') ?? '');
      if (parsed) {
        status = parsed;
        break;
      }
    }
  }
  if (!status) return null;

  const author = parseAuthor(article, status);
  const { text, articleTitle, shortLinks } = postText(article);
  const media = parseMedia(article);
  if (!text && media.length === 0) return null;

  const metrics = parseMetrics(article);
  const createdAtRaw = timeEl?.getAttribute('datetime') ?? undefined;
  let createdAt: string | undefined;
  if (createdAtRaw) {
    const date = new Date(createdAtRaw);
    if (!Number.isNaN(date.getTime())) createdAt = date.toISOString();
  }

  const item: ArchiveItem = {
    id: status.id,
    url: tweetUrl(author.handle, status.id),
    author,
    text,
    ...(articleTitle ? { articleTitle } : {}),
    ...(shortLinks ? { shortLinks } : {}),
    capturedAt,
    media,
    source: 'bookmarks',
  };
  if (createdAt) item.createdAt = createdAt;
  if (metrics) item.metrics = metrics;
  return item;
}

export function parseTweetsFromDocument(
  root: ParentNode,
  capturedAt: string = new Date().toISOString(),
  { requireBookmark = false }: { requireBookmark?: boolean } = {},
): ArchiveItem[] {
  const items: ArchiveItem[] = [];
  const seen = new Set<string>();
  const timeline = root.querySelector('[data-testid="primaryColumn"]') ?? root;
  for (const article of Array.from(timeline.querySelectorAll('article[data-testid="tweet"]'))) {
    if (article.closest('aside, [role="dialog"], [data-testid="sidebarColumn"]')) continue;
    if (requireBookmark && !article.querySelector('[data-testid="removeBookmark"]')) continue;
    const item = parseTweetArticle(article, capturedAt);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return items;
}
