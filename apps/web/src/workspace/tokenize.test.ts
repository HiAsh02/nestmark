import { describe, expect, it } from 'vitest';
import { processTerm, tokenize } from './tokenize';

describe('tokenize', () => {
  it('lowercases and splits latin text', () => {
    expect(tokenize('Local-First BOOKMARKS, 2026!')).toEqual(['local', 'first', 'bookmarks', '2026']);
  });

  it('segments Chinese text into searchable words', () => {
    const tokens = tokenize('把 X 书签变成你的本地图书馆');
    expect(tokens).toContain('书签');
    expect(tokens).toContain('本地');
    expect(tokens.some((token) => token.startsWith('图书'))).toBe(true);
  });

  it('handles mixed Chinese, English and numbers', () => {
    const tokens = tokenize('使用 IndexedDB 保存 50,000 条书签');
    expect(tokens).toContain('indexeddb');
    expect(tokens).toContain('50000');
    expect(tokens).toContain('书签');
  });

  it('normalizes full-width characters and empty input', () => {
    expect(processTerm('ＢＯＯＫ')).toBe('book');
    expect(tokenize('   ')).toEqual([]);
  });
});
