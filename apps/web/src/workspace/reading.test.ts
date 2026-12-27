import { expect, it } from 'vitest';
import {
  createDemoArchive,
  createArchive,
  mergeItems,
  parseArchiveText,
  toJson,
} from '@nestmark/core';
import { bodyLinks, listPreview, pictureSources, readingParts } from './reading';

const item = createDemoArchive().items[0];
it('keeps title and excerpt separate after a JSON round trip', () => {
  const articleTitle = 'Reading notes';
  const text = 'Introduction\n\nReading notes\nAn excerpt.\nSecond line.';
  const raw = toJson(createArchive([{ ...item, text, articleTitle }]));
  const parsed = parseArchiveText(raw).archive.items[0];
  expect(readingParts(parsed)).toEqual({
    intro: 'Introduction',
    title: articleTitle,
    excerpt: 'An excerpt.\nSecond line.',
  });
  expect(listPreview(parsed, '')).toEqual({
    title: articleTitle,
    body: 'An excerpt. Second line.',
  });
  expect(listPreview(parsed, 'introduction').body).toContain('Introduction');
});
it('recognizes older article previews and separates adjacent lines in an ordinary post', () => {
  const excerpt = '这是一段说明文字。'.repeat(14);
  const text = '个人笔记\n\n如何阅读长文\n' + excerpt;
  expect(readingParts({ text })).toEqual({ title: '如何阅读长文', intro: '个人笔记', excerpt });
  expect(listPreview({ ...item, text: '第一行\n第二行' }, '')).toEqual({
    title: '',
    body: '第一行 · 第二行',
  });
  expect(readingParts({ text: 'first\n\nsecond\n\nthird' }).title).toBe('');
});
it('picks a thumbnail for the list, a full image for the reader, and no video as an image', () => {
  const thumbnailUrl = 'https://pbs.twimg.com/media/sample?name=small';
  const url = 'https://pbs.twimg.com/media/sample?name=large';
  const image = { type: 'image' as const, thumbnailUrl, url };
  expect(pictureSources(image, true)).toEqual([thumbnailUrl, url]);
  expect(pictureSources(image)).toEqual([url, thumbnailUrl]);
  expect(pictureSources({ type: 'video', url: 'https://video.twimg.com/movie.mp4' })).toEqual([]);
  expect(pictureSources({ type: 'image', url: 'javascript:void(0)' })).toEqual([]);
});

it('reassembles legacy X URL fragments for display only and never guesses a missing suffix', () => {
  const saved = {
    ...item,
    text: '阅读笔记：\r\n\r\nhttps://\r\nexample.org/a/123\r\nxyz\r\n…\r\n\r\n谢谢',
  };
  const before = saved.text;
  const { intro } = readingParts(saved);
  expect(intro).toBe('阅读笔记：\n\nhttps://example.org/a/123xyz…\n\n谢谢');
  expect(listPreview(saved, 'example.org').body).toContain('https://example.org/a/123xyz…');
  expect(bodyLinks(intro)).toEqual([
    { start: 7, host: 'example.org', label: 'https://example.org/a/123xyz…', href: undefined },
  ]);
  expect(saved.text).toBe(before);
});

it('keeps ordinary newlines and punctuation outside clickable URLs', () => {
  const text = '第一行\nhttps://example.org/notes\nnext line\n\n后记';
  expect(readingParts({ text }).intro).toBe(text);
  const prose = '见（https://example.org/wiki/A_(B)），再看 https://example.org/a?x=1&y=2。';
  expect(bodyLinks(prose).map((l) => l.href)).toEqual([
    'https://example.org/wiki/A_(B)',
    'https://example.org/a?x=1&y=2',
  ]);
  expect(bodyLinks('javascript:void(0) https://somebody@other.test/')).toEqual([]);
});

it('round-trips captured X redirects without accepting unrelated or unsafe destinations', () => {
  const label = 'https://example.org/a/123…';
  const link = { label, href: 'https://t.co/Test1234' };
  const shortLinks = [
    link,
    { label, href: 'javascript:alert(1)' },
    { label, href: 'https://t.co.fake.test/xyz' },
    { label: 'https://other.test', href: link.href },
  ];
  const raw = toJson(createArchive([{ ...item, text: label, shortLinks }]));
  const restored = parseArchiveText(raw).archive.items[0];
  expect(restored.shortLinks).toEqual([link]);
  expect(bodyLinks(restored.text, restored.shortLinks)[0].href).toBe(link.href);
  const updated = { ...item, text: 'An edited post', capturedAt: restored.capturedAt };
  expect(mergeItems([restored], [updated]).items[0].shortLinks).toBeUndefined();
  expect(bodyLinks(label, [link, { label, href: 'https://t.co/Another' }])[0].href).toBeUndefined();
});
