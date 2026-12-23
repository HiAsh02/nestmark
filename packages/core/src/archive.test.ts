import { describe, expect, it } from 'vitest';
import {
  ArchiveFormatError,
  createArchive,
  createDemoArchive,
  mergeItems,
  parseArchiveInput,
  parseArchiveText,
  safeHttpUrl,
  toCsv,
  toJson,
  toMarkdown,
  type ArchiveItem,
} from './index';

function item(overrides: Partial<ArchiveItem> = {}): ArchiveItem {
  return {
    id: '1900000000000000999',
    url: 'https://x.com/tester/status/1900000000000000999',
    author: { handle: 'tester', name: 'Tester' },
    text: 'Hello archive',
    createdAt: '2026-01-02T03:04:05.000Z',
    capturedAt: '2026-01-03T00:00:00.000Z',
    media: [],
    source: 'bookmarks',
    ...overrides,
  };
}

describe('archive parsing', () => {
  it('builds a valid demo archive', () => {
    const demo = createDemoArchive(new Date('2026-12-23T00:00:00.000Z'));
    const { archive, warnings } = parseArchiveInput(demo);
    expect(warnings).toEqual([]);
    expect(archive.items.length).toBe(demo.items.length);
    expect(archive.items.length).toBeGreaterThan(30);
    expect(archive.source).toBe('demo');
  });

  it('accepts NDJSON and bare item arrays', () => {
    const a = item({ id: '1' });
    const b = item({ id: '2', text: 'Second' });
    const ndjson = `${JSON.stringify(a)}\n${JSON.stringify(b)}\n`;
    const parsed = parseArchiveText(ndjson);
    expect(parsed.archive.items.map((entry) => entry.id).sort()).toEqual(['1', '2']);
  });

  it('rejects non-archive input', () => {
    expect(() => parseArchiveInput({ nope: true })).toThrow(ArchiveFormatError);
    expect(() => parseArchiveText('not json')).toThrow(ArchiveFormatError);
  });

  it('rejects dangerous URLs and fills missing authors from tweet URLs', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeHttpUrl('data:text/html,hi')).toBeUndefined();
    expect(safeHttpUrl('https://x.com/a/status/1')).toBe('https://x.com/a/status/1');

    const parsed = parseArchiveInput([
      {
        id: '42',
        url: 'https://x.com/alice/status/42',
        text: 'from url',
        media: [{ type: 'image', url: 'javascript:alert(1)' }],
      },
    ]);
    expect(parsed.archive.items[0]?.author.handle).toBe('alice');
    expect(parsed.archive.items[0]?.media).toEqual([]);
  });

  it('warns on invalid items and skips duplicates', () => {
    const parsed = parseArchiveInput([
      item({ id: '1' }),
      item({ id: '1', text: 'duplicate' }),
      { text: 'missing id' },
    ]);
    expect(parsed.archive.items).toHaveLength(1);
    expect(parsed.warnings.length).toBe(2);
  });
});

describe('merging', () => {
  it('preserves existing folders and tags when the incoming item has none', () => {
    const existing = item({ folder: 'Design', tags: ['ui'] });
    const incoming = item({ text: 'Updated text', folder: undefined, tags: undefined });
    const result = mergeItems([existing], [incoming]);
    expect(result.added).toBe(0);
    expect(result.updated).toBe(1);
    expect(result.items[0]?.text).toBe('Updated text');
    expect(result.items[0]?.folder).toBe('Design');
    expect(result.items[0]?.tags).toEqual(['ui']);
  });

  it('adds new items and counts them', () => {
    const result = mergeItems([item({ id: '1' })], [item({ id: '2' })]);
    expect(result.added).toBe(1);
    expect(result.items).toHaveLength(2);
  });
});

describe('exports', () => {
  it('round-trips JSON', () => {
    const archive = createArchive([item()], { exportedAt: '2026-01-03T00:00:00.000Z' });
    const parsed = parseArchiveText(toJson(archive));
    expect(parsed.archive.items[0]?.id).toBe('1900000000000000999');
  });

  it('escapes CSV cells and neutralizes formulas', () => {
    const archive = createArchive(
      [item({ text: '=SUM(A1:A2), "quoted"', folder: 'A,B' })],
      { exportedAt: '2026-01-03T00:00:00.000Z' },
    );
    const csv = toCsv(archive);
    expect(csv).toContain('"\'=SUM(A1:A2), ""quoted"""');
    expect(csv).toContain('"A,B"');
  });

  it('renders Markdown with source link and metadata', () => {
    const archive = createArchive([item({ folder: 'Reading', tags: ['one', 'two'] })], {
      exportedAt: '2026-01-03T00:00:00.000Z',
    });
    const md = toMarkdown(archive);
    expect(md).toContain('# Nestmark archive');
    expect(md).toContain('**Folder:** Reading');
    expect(md).toContain('**Tags:** one, two');
    expect(md).toContain('[Open on X](https://x.com/tester/status/1900000000000000999)');
  });
});
