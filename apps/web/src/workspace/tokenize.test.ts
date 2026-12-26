import { describe, expect, it, vi } from 'vitest';
import { processTerm, tokenize } from './tokenize';

describe('tokenize', () => {
  it('lowercases and splits latin text', () => {
    expect(tokenize('Local-First BOOKMARKS, 2026!')).toEqual([
      'local',
      'first',
      'bookmarks',
      '2026',
    ]);
  });

  it('segments Chinese text into searchable words', () => {
    const tokens = tokenize('把 X 书签变成你的本地图书馆');
    expect(tokens).toContain('书签');
    expect(tokens).toContain('本地');
    expect(tokens.some((token) => token.startsWith('图书'))).toBe(true);
  });

  it('retains a standalone Han query even if the platform marks it as non-word', () => {
    const segments = [{ segment: '书签', isWordLike: false, index: 0, input: '书签' }];
    const spy = vi.spyOn(Intl.Segmenter.prototype, 'segment').mockReturnValueOnce({
      [Symbol.iterator]: () => segments.values(),
      containing: () => segments[0],
    });
    try {
      expect(tokenize('书签')).toEqual(['书签']);
    } finally {
      spy.mockRestore();
    }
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
