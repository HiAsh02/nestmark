// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseStatusHref, parseTweetArticle, parseTweetsFromDocument } from '../lib/x-parser';

const TWEET_HTML = `
<article data-testid="tweet">
  <div data-testid="User-Name">
    <a href="/mayabuilds"><img src="https://pbs.twimg.com/profile_images/1/avatar_normal.jpg" alt="" /></a>
    <div>
      <a href="/mayabuilds"><span>Maya Chen</span></a>
      <a href="/mayabuilds"><span>@mayabuilds</span></a>
      <span>·</span>
      <a href="/mayabuilds/status/1900000000000000001"><time datetime="2026-12-18T09:20:00.000Z">Dec 18</time></a>
    </div>
  </div>
  <div data-testid="tweetText"><span>Hello bookmark archive</span></div>
  <div data-testid="tweetPhoto">
    <img src="https://pbs.twimg.com/media/abc123?format=jpg&amp;name=small" alt="A photo" />
  </div>
  <div data-testid="videoPlayer" aria-label="Embedded video">
    <video poster="https://pbs.twimg.com/ext_tw_video_thumb/9/pu/img/poster.jpg"></video>
  </div>
  <div data-testid="card.wrapper"><a href="https://example.com/post">Example post</a></div>
  <div role="group">
    <button data-testid="reply" aria-label="12 Replies. Reply"></button>
    <button data-testid="retweet" aria-label="1.2K Reposts. Repost"></button>
    <button data-testid="like" aria-label="2,345 Likes. Like"></button>
    <button data-testid="bookmark" aria-label="456 Bookmarks. Bookmarked"></button>
    <a href="/mayabuilds/status/1900000000000000001/analytics" aria-label="10K Views. View post analytics"></a>
  </div>
</article>
`;

function parseFixture(html = TWEET_HTML, capturedAt = '2026-12-23T00:00:00.000Z') {
  document.body.innerHTML = html;
  const article = document.querySelector('article[data-testid="tweet"]');
  if (!article) throw new Error('fixture article missing');
  return parseTweetArticle(article, capturedAt);
}

describe('parseStatusHref', () => {
  it('parses absolute and relative x.com status links', () => {
    expect(parseStatusHref('/mayabuilds/status/12345?s=20')).toEqual({
      id: '12345',
      handle: 'mayabuilds',
      url: 'https://x.com/mayabuilds/status/12345',
    });
    expect(parseStatusHref('https://x.com/i/web/status/987')).toMatchObject({
      id: '987',
      url: 'https://x.com/i/web/status/987',
    });
    expect(parseStatusHref('https://example.com/a/status/1')).toBeNull();
  });
});

describe('parseTweetArticle', () => {
  it('extracts text, author, media, metrics and dates', () => {
    const item = parseFixture();
    expect(item).not.toBeNull();
    expect(item?.id).toBe('1900000000000000001');
    expect(item?.url).toBe('https://x.com/mayabuilds/status/1900000000000000001');
    expect(item?.author.handle).toBe('mayabuilds');
    expect(item?.author.name).toBe('Maya Chen');
    expect(item?.author.avatarUrl).toContain('profile_images');
    expect(item?.text).toContain('Hello bookmark archive');
    expect(item?.createdAt).toBe('2026-12-18T09:20:00.000Z');
    expect(item?.capturedAt).toBe('2026-12-23T00:00:00.000Z');
    expect(item?.metrics).toEqual({
      replies: 12,
      reposts: 1200,
      likes: 2345,
      bookmarks: 456,
      views: 10000,
    });

    const image = item?.media.find((entry) => entry.type === 'image');
    expect(image?.url).toBe('https://pbs.twimg.com/media/abc123?format=jpg&name=large');
    expect(item?.media.some((entry) => entry.type === 'video')).toBe(true);
    expect(item?.media.some((entry) => entry.type === 'link' && entry.url === 'https://example.com/post')).toBe(true);
  });

  it('handles /i/web/status links using the handle from the author row', () => {
    const html = TWEET_HTML.replaceAll('/mayabuilds/status/1900000000000000001', '/i/web/status/1900000000000000001');
    const item = parseFixture(html);
    expect(item?.author.handle).toBe('mayabuilds');
    expect(item?.url).toBe('https://x.com/mayabuilds/status/1900000000000000001');
  });

  it('returns null for non-tweet articles', () => {
    document.body.innerHTML = '<article data-testid="tweet"><p>Who to follow</p></article>';
    const article = document.querySelector('article[data-testid="tweet"]');
    expect(article && parseTweetArticle(article)).toBeNull();
  });
});

describe('parseTweetsFromDocument', () => {
  it('deduplicates repeated articles by status id', () => {
    document.body.innerHTML = `${TWEET_HTML}${TWEET_HTML}`;
    const items = parseTweetsFromDocument(document);
    expect(items).toHaveLength(1);
  });
});
