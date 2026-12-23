import { describe, expect, it } from 'vitest';
import {
  ArchiveFormatError,
  bestMediaDownloadUrl,
  createArchive,
  createDemoArchive,
  mergeMediaLists,
  mergeItems,
  normalizeMediaItems,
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

describe('media normalization', () => {
  it('keeps download URLs and video variants while rejecting unsafe URLs', () => {
    const media = normalizeMediaItems([
      {
        type: 'video',
        url: 'https://video.twimg.com/video.mp4',
        thumbnailUrl: 'https://pbs.twimg.com/poster.jpg',
        downloadUrl: 'https://video.twimg.com/video.mp4',
        durationMs: 12000,
        width: 1920,
        height: 1080,
        variants: [
          { url: 'https://video.twimg.com/low.mp4', content_type: 'video/mp4', bitrate: 500000 },
          { url: 'https://video.twimg.com/high.mp4', content_type: 'VIDEO/MP4', bitrate: 2000000 },
          { url: 'https://video.twimg.com/playlist.m3u8', content_type: 'application/x-mpegURL' },
          { url: 'javascript:alert(1)', content_type: 'video/mp4', bitrate: 9999999 },
        ],
      },
      { type: 'image', url: 'https://pbs.twimg.com/photo.jpg?name=orig', downloadUrl: 'data:text/html,hi' },
    ]);

    expect(media).toHaveLength(2);
    expect(media[0]).toMatchObject({
      type: 'video',
      downloadUrl: 'https://video.twimg.com/video.mp4',
      durationMs: 12000,
      width: 1920,
      height: 1080,
    });
    expect(media[0]?.variants).toHaveLength(3);
    expect(media[1]?.downloadUrl).toBeUndefined();
  });

  it('picks the highest-bitrate MP4 variant when no explicit download URL exists', () => {
    const [video, gif, image] = normalizeMediaItems([
      {
        type: 'video',
        url: 'https://pbs.twimg.com/poster.jpg',
        variants: [
          { url: 'https://video.twimg.com/low.mp4', contentType: 'video/mp4', bitrate: 300000 },
          { url: 'https://video.twimg.com/high.mp4', contentType: 'video/mp4', bitrate: 1800000 },
          { url: 'https://video.twimg.com/master.m3u8', contentType: 'application/x-mpegurl' },
        ],
      },
      { type: 'gif', url: 'https://pbs.twimg.com/poster2.jpg' },
      { type: 'image', url: 'https://pbs.twimg.com/photo.jpg?name=large' },
    ]);

    expect(video && bestMediaDownloadUrl(video)).toBe('https://video.twimg.com/high.mp4');
    expect(gif && bestMediaDownloadUrl(gif)).toBeUndefined();
    expect(image && bestMediaDownloadUrl(image)).toBe('https://pbs.twimg.com/photo.jpg?name=large');
  });

  it('uses direct download URLs in Markdown and CSV exports', () => {
    const archive = createArchive([
      item({
        media: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/poster.jpg',
            downloadUrl: 'https://video.twimg.com/best.mp4',
          },
        ],
      }),
    ]);
    expect(toMarkdown(archive)).toContain('(https://video.twimg.com/best.mp4)');
    expect(toCsv(archive)).toContain('https://video.twimg.com/best.mp4');
  });

  it('does not downgrade captured video media back to a DOM poster on re-sync', () => {
    const poster = 'https://pbs.twimg.com/poster.jpg';
    const captured = [
      {
        type: 'video' as const,
        url: 'https://video.twimg.com/best.mp4',
        thumbnailUrl: poster,
        downloadUrl: 'https://video.twimg.com/best.mp4',
        variants: [{ url: 'https://video.twimg.com/best.mp4', contentType: 'video/mp4', bitrate: 1000 }],
      },
    ];
    const domPlaceholder = [{ type: 'video' as const, url: poster, thumbnailUrl: poster }];
    const merged = mergeMediaLists(captured, domPlaceholder);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.downloadUrl).toBe('https://video.twimg.com/best.mp4');

    const withLinks = mergeMediaLists(captured, [
      ...domPlaceholder,
      { type: 'link' as const, url: 'https://example.com/post' },
    ]);
    expect(withLinks.map((entry) => entry.type).sort()).toEqual(['link', 'video']);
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
