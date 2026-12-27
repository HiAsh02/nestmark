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
  const preview = `<div><div data-testid="article-cover-image"><div></div><div>Article</div></div>
    <div><div><div>示例标题</div></div><div><span>示例摘要</span></div></div></div>`;
  const articleWith = (content: string) =>
    `<article data-testid="tweet"><a href="/demo/status/33"><time datetime="2026-12-01"></time></a>${content}</article>`;
  const noCover = `<div><div>
    <div><div><div dir="ltr"><div role="img"><span aria-hidden="true"><svg></svg></span></div>Article</div></div>
    <div dir="auto"><span>无封面的标题</span></div></div>
    <div dir="auto"><span>无封面的摘要</span></div>
  </div></div>`;

  it('archives a text-only X Article without capturing the Article badge', () => {
    const post = parseFixture(articleWith(noCover));
    expect(post?.articleTitle).toBe('无封面的标题');
    expect(post?.text).toBe('无封面的标题\n无封面的摘要');
    expect(post?.media).toEqual([]);
  });
  it('keeps an introduction and excludes the action row for a coverless article', () => {
    const content = '<div data-testid="tweetText">导语</div>' + noCover.replace('Article', '文章');
    expect(parseFixture(articleWith(content + '<div role="group">Reply</div>'))?.text)
      .toBe('导语\n\n无封面的标题\n无封面的摘要');
  });
  it('skips unrelated labels, reply controls, and nested previews', () => {
    expect(parseFixture(articleWith(noCover.replace('Article', 'Promoted')))).toBeNull();
    expect(parseFixture(articleWith('<div role="link">' + noCover + '</div>'))).toBeNull();
    expect(parseFixture(articleWith('<div role="group">' + noCover + '</div>'))).toBeNull();
  });

  it('saves the title and excerpt of an X Article with no tweet text', () => {
    expect(parseFixture(articleWith(preview))).toMatchObject({
      articleTitle: '示例标题',
      text: '示例标题\n示例摘要',
    });
  });
  it('uses the handle when the only author label is a date', () => {
    const html = articleWith(preview).replace(
      '<a href="/demo/status/33"><time datetime="2026-12-01"></time></a>',
      '<div data-testid="User-Name"><a href="/demo/status/33"><time datetime="2026-12-01">Dec 1</time></a></div>',
    );
    expect(parseFixture(html)?.author.name).toBe('demo');
  });
  it('keeps the introduction before the article preview and excludes unrelated text', () => {
    const body = '<div data-testid="tweetText">导语<img alt="🌏"></div>';
    const note = '<div data-testid="birdwatch-pivot">Unrelated note</div>';
    expect(parseFixture(articleWith(body + preview + note))?.text).toBe('导语🌏\n\n示例标题\n示例摘要');
  });
  it('does not repeat the article title or include quoted articles', () => {
    const body = '<div data-testid="tweetText">示例标题</div>';
    expect(parseFixture(articleWith(body + preview))?.text).toBe('示例标题\n\n示例摘要');
    expect(parseFixture(articleWith(body + '<div role="link">' + preview + '</div>'))?.text).toBe('示例标题');
  });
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

describe('links in a post', () => {
  const parseLink = (attributes: string) => parseFixture(
    '<article data-testid="tweet"><a href="/example/status/84"><time datetime="2026-12-01"></time></a>' +
    '<div data-testid="tweetText">第一段<img alt="📖"><br><br>参考：<br>' +
    '<a href="https://t.co/Read123" ' + attributes + '><span>https://</span>' +
    '<span>example.org/a/123</span><span>xyz</span><span>…</span></a>' +
    '<br><a href="/test">@test</a> <a href="/hashtag/tips">#tips</a></div></article>');
  it('keeps an available full URL, emoji and authored line breaks', () => {
    const post = parseLink('title="https://example.org/a/123xyz/details?x=1&amp;y=2"');
    expect(post?.text).toBe('第一段📖\n\n参考：\nhttps://example.org/a/123xyz/details?x=1&y=2\n@test #tips');
    expect(post?.shortLinks).toBeUndefined();
  });
  it('retains a single readable label and its actual X redirect without resolving it', () => {
    const post = parseLink('');
    expect(post?.text).toBe('第一段📖\n\n参考：\nhttps://example.org/a/123xyz…\n@test #tips');
    expect(post?.shortLinks).toEqual([{ label: 'https://example.org/a/123xyz…', href: 'https://t.co/Read123' }]);
    expect(post?.media).toEqual([]);
  });
});
