import { describe, expect, it } from 'vitest';
import type { MediaItem } from '@nestmark/core';
import {
  MediaResolveError,
  buildMediaFilename,
  extractMediaFromGraphql,
  fetchSyndicationMedia,
  isRelevantGraphqlUrl,
  mediaFromEntities,
  mergeCapturedMedia,
  parseSyndicationPayload,
  selectDownloadableMedia,
  syndicationToken,
  syndicationUrl,
} from '../lib/x-media';

const MP4_LOW = 'https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/640x360/low.mp4?tag=12';
const MP4_HIGH = 'https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4?tag=12';
const HLS = 'https://video.twimg.com/ext_tw_video/1/pu/pl/master.m3u8?tag=12';
const POSTER = 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/poster.jpg';
const PHOTO = 'https://pbs.twimg.com/media/photo1.jpg';

describe('syndication helpers', () => {
  it('builds a stable token and URL', () => {
    expect(syndicationToken('20')).toBe('6dq1a2xwd93');
    expect(syndicationUrl('20')).toContain('id=20');
    expect(syndicationUrl('20')).toContain('token=6dq1a2xwd93');
    expect(syndicationUrl('20')).toContain('lang=en');
  });

  it('matches only relevant GraphQL operations', () => {
    expect(isRelevantGraphqlUrl('https://x.com/i/api/graphql/abc123/Bookmarks?variables=%7B%7D')).toBe(true);
    expect(isRelevantGraphqlUrl('https://x.com/i/api/graphql/q/TweetDetail?variables=%7B%7D')).toBe(true);
    expect(isRelevantGraphqlUrl('https://x.com/i/api/graphql/q/Viewer?variables=%7B%7D')).toBe(false);
    expect(isRelevantGraphqlUrl('https://x.com/i/api/1.1/account/settings.json')).toBe(false);
  });
});

describe('mediaFromEntities', () => {
  it('turns a video entity into variants plus the best MP4', () => {
    const media = mediaFromEntities([
      {
        type: 'video',
        media_url_https: POSTER,
        original_info: { width: 1280, height: 720 },
        video_info: {
          duration_millis: 15000,
          variants: [
            { content_type: 'application/x-mpegURL', url: HLS },
            { content_type: 'video/mp4', bitrate: 500000, url: MP4_LOW },
            { content_type: 'video/mp4', bitrate: 2176000, url: MP4_HIGH },
          ],
        },
      },
    ]);
    expect(media).toHaveLength(1);
    expect(media[0]).toMatchObject({
      type: 'video',
      url: MP4_HIGH,
      downloadUrl: MP4_HIGH,
      thumbnailUrl: POSTER,
      durationMs: 15000,
      width: 1280,
      height: 720,
    });
    expect(media[0]?.variants).toHaveLength(3);
  });

  it('marks animated GIFs and keeps their silent MP4', () => {
    const media = mediaFromEntities([
      {
        type: 'animated_gif',
        media_url_https: POSTER,
        video_info: { variants: [{ content_type: 'video/mp4', bitrate: 0, url: MP4_LOW }] },
      },
    ]);
    expect(media[0]).toMatchObject({ type: 'gif', downloadUrl: MP4_LOW, url: MP4_LOW });
  });

  it('requests original photos with a small thumbnail', () => {
    const media = mediaFromEntities([
      { type: 'photo', media_url_https: PHOTO, ext_alt_text: 'A diagram' },
    ]);
    expect(media[0]).toMatchObject({
      type: 'image',
      url: `${PHOTO}?name=orig`,
      thumbnailUrl: `${PHOTO}?name=small`,
      downloadUrl: `${PHOTO}?name=orig`,
      alt: 'A diagram',
    });
  });

  it('returns an empty list for garbage input', () => {
    expect(mediaFromEntities(null)).toEqual([]);
    expect(mediaFromEntities([{ type: 'video', media_url_https: 'javascript:alert(1)' }])).toEqual([]);
  });
});

describe('extractMediaFromGraphql', () => {
  it('finds media inside TweetWithVisibilityResults, retweets and quotes', () => {
    const payload = {
      data: {
        bookmark_timeline_v2: {
          timeline: {
            instructions: [
              {
                entries: [
                  {
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'TweetWithVisibilityResults',
                            tweet: {
                              __typename: 'Tweet',
                              rest_id: '1001',
                              legacy: {
                                id_str: '1001',
                                extended_entities: {
                                  media: [
                                    {
                                      type: 'video',
                                      media_url_https: POSTER,
                                      video_info: {
                                        variants: [
                                          { content_type: 'video/mp4', bitrate: 1000, url: MP4_LOW },
                                          { content_type: 'video/mp4', bitrate: 9000, url: MP4_HIGH },
                                        ],
                                      },
                                    },
                                  ],
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  {
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '2002',
                            legacy: {
                              id_str: '2002',
                              retweeted_status_result: {
                                result: {
                                  __typename: 'Tweet',
                                  rest_id: '3003',
                                  legacy: {
                                    id_str: '3003',
                                    extended_entities: {
                                      media: [
                                        {
                                          type: 'animated_gif',
                                          media_url_https: POSTER,
                                          video_info: {
                                            variants: [{ content_type: 'video/mp4', url: MP4_LOW }],
                                          },
                                        },
                                      ],
                                    },
                                  },
                                },
                              },
                              quoted_status_result: {
                                result: {
                                  __typename: 'Tweet',
                                  rest_id: '4004',
                                  legacy: {
                                    id_str: '4004',
                                    extended_entities: {
                                      media: [{ type: 'photo', media_url_https: PHOTO }],
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    };

    const media = extractMediaFromGraphql(payload);
    expect(media['1001']?.[0]).toMatchObject({ type: 'video', downloadUrl: MP4_HIGH });
    expect(media['2002']?.[0]).toMatchObject({ type: 'gif', downloadUrl: MP4_LOW });
    expect(media['3003']?.[0]).toMatchObject({ type: 'gif', downloadUrl: MP4_LOW });
    expect(media['4004']?.[0]).toMatchObject({ type: 'image', downloadUrl: `${PHOTO}?name=orig` });
  });

  it('ignores responses without tweets', () => {
    expect(extractMediaFromGraphql({ data: { viewer: {} } })).toEqual({});
    expect(extractMediaFromGraphql(null)).toEqual({});
  });
});

describe('syndication payload and fetch', () => {
  it('parses mediaDetails from syndication JSON', () => {
    const media = parseSyndicationPayload({
      mediaDetails: [
        { type: 'photo', media_url_https: PHOTO },
        {
          type: 'video',
          media_url_https: POSTER,
          video_info: {
            variants: [
              { content_type: 'video/mp4', bitrate: 800, url: MP4_LOW },
              { content_type: 'video/mp4', bitrate: 2000, url: MP4_HIGH },
            ],
          },
        },
      ],
    });
    expect(media.map((item) => item.type)).toEqual(['image', 'video']);
    expect(media[1]?.downloadUrl).toBe(MP4_HIGH);
  });

  it('fetches and parses a syndication response', async () => {
    const fetchMock = (async () =>
      new Response(
        JSON.stringify({
          mediaDetails: [
            {
              type: 'video',
              media_url_https: POSTER,
              video_info: { variants: [{ content_type: 'video/mp4', bitrate: 10, url: MP4_LOW }] },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    const media = await fetchSyndicationMedia('123', fetchMock);
    expect(media[0]?.downloadUrl).toBe(MP4_LOW);
  });

  it('maps HTTP errors to typed errors', async () => {
    const cases: Array<[number, string]> = [
      [404, 'NOT_FOUND'],
      [403, 'FORBIDDEN'],
      [429, 'RATE_LIMITED'],
    ];
    for (const [status, code] of cases) {
      const fetchMock = (async () =>
        new Response('{}', { status })) as unknown as typeof fetch;
      await expect(fetchSyndicationMedia('123', fetchMock)).rejects.toMatchObject({
        name: MediaResolveError.name,
        code,
      });
    }
    await expect(fetchSyndicationMedia('abc')).rejects.toMatchObject({ code: 'INVALID' });
  });
});

describe('merging and download selection', () => {
  const legacyVideo: MediaItem = { type: 'video', url: POSTER, thumbnailUrl: POSTER };
  const capturedVideo: MediaItem = {
    type: 'video',
    url: MP4_HIGH,
    thumbnailUrl: POSTER,
    downloadUrl: MP4_HIGH,
  };
  const linkCard: MediaItem = { type: 'link', url: 'https://example.com/post' };

  it('replaces poster placeholders and keeps link cards', () => {
    const merged = mergeCapturedMedia([legacyVideo, linkCard], [capturedVideo]);
    expect(merged.map((entry) => entry.type).sort()).toEqual(['link', 'video']);
    expect(merged.find((entry) => entry.type === 'video')?.downloadUrl).toBe(MP4_HIGH);
  });

  it('keeps DOM media when no captured media is available', () => {
    expect(mergeCapturedMedia([legacyVideo], undefined)).toEqual([legacyVideo]);
  });

  it('selects only media with a direct URL for the requested types', () => {
    const selected = selectDownloadableMedia(
      [legacyVideo, capturedVideo, { type: 'image', url: `${PHOTO}?name=orig`, downloadUrl: `${PHOTO}?name=orig` }],
      ['video', 'gif'],
    );
    expect(selected).toHaveLength(1);
    expect(selected[0]?.url).toBe(MP4_HIGH);
    expect(selectDownloadableMedia([legacyVideo], ['video'])).toEqual([]);
  });

  it('builds safe, de-duplicable filenames', () => {
    const gif: MediaItem = { type: 'gif', url: MP4_LOW, downloadUrl: MP4_LOW };
    expect(buildMediaFilename('@Mayá/Builds', '1900000000000000001', gif, 0, 1)).toBe(
      'nestmark/MayBuilds/1900000000000000001-gif.mp4',
    );
    expect(buildMediaFilename('user', '123', gif, 1, 2)).toBe('nestmark/user/123-gif-2.mp4');
    const webp: MediaItem = {
      type: 'image',
      url: 'https://pbs.twimg.com/media/a.webp?format=webp&name=orig',
      downloadUrl: 'https://pbs.twimg.com/media/a.webp?format=webp&name=orig',
    };
    expect(buildMediaFilename('user', '123', webp, 0, 1)).toBe('nestmark/user/123.webp');
  });
});
