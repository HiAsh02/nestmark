import { expect, it } from 'vitest';
import { createDemoArchive, createArchive, parseArchiveText, toJson } from '@nestmark/core';
import { listPreview, pictureSources, readingParts } from './reading';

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
