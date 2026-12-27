import { isXShortLink, type ArchiveItem, type MediaItem } from '@nestmark/core';
import { embedded } from './environment';

// Older captures used innerText and could turn a single X link into four
// lines. Only collapse fragments at a split scheme or a standalone ellipsis.
function joinLinkFragments(text: string): string {
  return text
    .replace(/(https?:\/\/)[ \t]*\n[ \t]*(?=[\w-]+(?:\.[\w-]+)+)/gi, '$1')
    .replace(/https?:\/\/[^\s…]+(?:\n[\w%/?#&=+~-]{1,256}){0,3}\n(?:…|\.{3})(?=\s|$)/gi, (match) =>
      match.replace(/\n/g, ''),
    );
}

export interface BodyLink {
  start: number;
  label: string;
  host: string;
  href?: string;
}

export function bodyLinks(text: string, redirects: ArchiveItem['shortLinks'] = []): BodyLink[] {
  const result: BodyLink[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"“”‘’「」《》，。！？、；：（）【】]+/gi)) {
    // Leave sentence punctuation and unmatched closing brackets in the prose.
    let label = match[0].replace(/[,;:!?'’]+$/g, '');
    if (!label.endsWith('...')) label = label.replace(/\.$/, '');
    if (label.endsWith(')') && !label.includes('(')) label = label.slice(0, -1);
    const truncated = label.includes('…') || label.endsWith('...');
    let url: URL;
    try {
      url = new URL(label.replace(/(?:…|\.{3})$/, ''));
    } catch {
      continue;
    }
    if (!url.hostname.includes('.') || url.username || url.password || label.includes('\\'))
      continue;
    const targets = redirects.filter((link) => link.label === label).map((link) => link.href);
    let href = truncated ? undefined : url.href;
    if (targets.length) {
      // Two distinct URLs can share a truncated label. Never pick one arbitrarily.
      href = targets.every((target) => isXShortLink(target) && target === targets[0])
        ? targets[0]
        : undefined;
    }
    result.push({ start: match.index, label, host: url.host, href });
  }
  return result;
}

// Keep original archive text intact. Only adjust spacing in the reader.
export function readingParts({ text, articleTitle }: Pick<ArchiveItem, 'text' | 'articleTitle'>) {
  const clean = joinLinkFragments(
    text
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  );
  const lines = clean.split('\n');
  let start = articleTitle ? lines.lastIndexOf(articleTitle) : -1;
  // Older exports saved the introduction, then a blank line, then a
  // short title and a long excerpt. Leave ambiguous poems and lists alone.
  if (!articleTitle && lines.length >= 2) {
    const n = lines.length - 2;
    const title = lines[n];
    const ending = lines[n + 1];
    if (
      (n === 0 || !lines[n - 1]) &&
      title.length >= 4 &&
      title.length <= 110 &&
      !/[.!?。！？：:]$/.test(title) &&
      !/https?:\/\//.test(title) &&
      ending.length >= Math.max(68, title.length * 1.5)
    )
      start = n;
  }
  if (start < 0) return { intro: clean, title: '', excerpt: '' };
  return {
    intro: lines.slice(0, start).join('\n').trim(),
    title: lines[start],
    excerpt: lines
      .slice(start + 1)
      .join('\n')
      .trim(),
  };
}

export function listPreview(item: ArchiveItem, query: string) {
  const { title, intro, excerpt } = readingParts(item);
  const needle = query.trim().toLowerCase();
  const flat = [intro, title, excerpt].join(' ').replace(/\s+/g, ' ').trim();
  const match = needle ? flat.toLowerCase().indexOf(needle) : -1;
  if (match >= 0 && !title.toLowerCase().includes(needle)) {
    return { title: '', body: match > 48 ? '…' + flat.slice(match - 28) : flat };
  }
  return {
    title,
    body: title
      ? (excerpt || intro).replace(/\s+/g, ' ').trim()
      : intro.replace(/\s*\n+\s*/g, ' · '),
  };
}

export function allowedImage(src: string | undefined): src is string {
  if (!src) return false;
  try {
    const url = new URL(src);
    if (url.username || url.password) return false;
    if (!/^https?:$/.test(url.protocol)) return false;
    return !embedded || url.origin === 'https://pbs.twimg.com';
  } catch {
    return false;
  }
}

export function pictureSources(m: MediaItem, small = false): string[] {
  if (m.type === 'link') return [];
  const urls =
    m.type === 'image'
      ? small
        ? [m.thumbnailUrl, m.url]
        : [m.url, m.thumbnailUrl]
      : [m.thumbnailUrl, /\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(m.url) ? m.url : undefined];
  return [...new Set(urls.filter(allowedImage))];
}
