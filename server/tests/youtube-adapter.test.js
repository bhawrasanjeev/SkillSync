import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createYouTubeService,
  parseIso8601DurationSeconds,
  selectBestThumbnailUrl,
} from '../src/services/youtubeService.js';

describe('07B YouTube Data API v3 adapter (mocked transport)', () => {
  it('parses ISO 8601 durations and selects the highest-resolution thumbnail fallback', () => {
    assert.equal(parseIso8601DurationSeconds('PT12M34S'), 754);
    assert.equal(parseIso8601DurationSeconds('PT1H5M'), 3900);
    assert.equal(parseIso8601DurationSeconds('P1DT2H'), 93600);
    assert.equal(parseIso8601DurationSeconds('PT0S'), null);
    assert.equal(parseIso8601DurationSeconds('invalid'), null);

    assert.equal(
      selectBestThumbnailUrl({
        default: { url: 'https://i.ytimg.com/vi/id/default.jpg' },
        high: { url: 'https://i.ytimg.com/vi/id/hqdefault.jpg' },
        maxres: { url: 'https://i.ytimg.com/vi/id/maxresdefault.jpg' },
      }),
      'https://i.ytimg.com/vi/id/maxresdefault.jpg',
    );
    assert.equal(
      selectBestThumbnailUrl({
        default: { url: 'http://insecure.example/default.jpg' },
        medium: { url: 'https://i.ytimg.com/vi/id/mqdefault.jpg' },
      }),
      'https://i.ytimg.com/vi/id/mqdefault.jpg',
    );
  });

  it('fetches snippet/contentDetails/status via official videos.list endpoint and returns fresh timestamps', async () => {
    const fixedNow = new Date('2026-12-05T10:00:00Z');
    let requestedUrl = null;
    const yt = createYouTubeService({
      apiKey: 'mock-yt-key-secret',
      getNow: () => fixedNow,
      fetchImpl: async (url) => {
        requestedUrl = url;
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'dQw4w9WgXcQ',
                snippet: {
                  title: 'Git Internals Explained',
                  channelTitle: 'SkillSync Academy',
                  thumbnails: {
                    high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
                    default: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg' },
                  },
                },
                contentDetails: { duration: 'PT15M20S' },
                status: {
                  privacyStatus: 'public',
                  uploadStatus: 'processed',
                  embeddable: true,
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const result = await yt.fetchVideoMetadata('https://youtu.be/dQw4w9WgXcQ?si=test');
    const parsedReq = new URL(requestedUrl);
    assert.equal(parsedReq.origin, 'https://www.googleapis.com');
    assert.equal(parsedReq.pathname, '/youtube/v3/videos');
    assert.equal(parsedReq.searchParams.get('part'), 'snippet,contentDetails,status');
    assert.equal(parsedReq.searchParams.get('id'), 'dQw4w9WgXcQ');
    assert.equal(parsedReq.searchParams.get('key'), 'mock-yt-key-secret');

    assert.equal(result.videoId, 'dQw4w9WgXcQ');
    assert.equal(result.title, 'Git Internals Explained');
    assert.equal(result.channelName, 'SkillSync Academy');
    assert.equal(result.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(result.durationIso, 'PT15M20S');
    assert.equal(result.durationSeconds, 920);
    assert.equal(result.embeddable, true);
    assert.equal(result.metadataFetchedAt.getTime(), fixedNow.getTime());
    assert.equal(result.metadataExpiresAt.getTime(), fixedNow.getTime() + 30 * 24 * 60 * 60 * 1000);
  });

  it('rejects private, deleted, non-embeddable videos, unconfigured keys, timeouts, and quota errors safely', async () => {
    const disabledYt = createYouTubeService({ apiKey: '' });
    await assert.rejects(
      () => disabledYt.fetchVideoMetadata('https://youtu.be/dQw4w9WgXcQ'),
      (err) => err.statusCode === 503 && err.code === 'YOUTUBE_NOT_CONFIGURED',
    );

    const makeService = (fetchImpl) =>
      createYouTubeService({
        apiKey: 'secret-test-key',
        timeoutMs: 1000,
        fetchImpl,
      });

    // Deleted / empty items
    await assert.rejects(
      () =>
        makeService(async () => new Response(JSON.stringify({ items: [] }), { status: 200 })).fetchVideoMetadata(
          'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        ),
      (err) => err.statusCode === 422 && err.code === 'YOUTUBE_VIDEO_UNAVAILABLE',
    );

    // Non-embeddable video
    await assert.rejects(
      () =>
        makeService(
          async () =>
            new Response(
              JSON.stringify({
                items: [
                  {
                    id: 'dQw4w9WgXcQ',
                    snippet: {
                      title: 'Blocked Embed',
                      channelTitle: 'Channel',
                      thumbnails: { default: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg' } },
                    },
                    contentDetails: { duration: 'PT5M' },
                    status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: false },
                  },
                ],
              }),
              { status: 200 },
            ),
        ).fetchVideoMetadata('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      (err) => err.statusCode === 422 && err.code === 'VIDEO_NOT_EMBEDDABLE',
    );

    // Timeout
    await assert.rejects(
      () =>
        makeService(async () => {
          const e = new Error('The operation timed out');
          e.name = 'TimeoutError';
          throw e;
        }).fetchVideoMetadata('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      (err) => err.statusCode === 504 && err.code === 'YOUTUBE_TIMEOUT',
    );

    // Quota exhaustion never echoes API key
    await assert.rejects(
      () =>
        makeService(
          async () =>
            new Response(
              JSON.stringify({
                error: { errors: [{ reason: 'quotaExceeded', message: 'Quota exceeded' }] },
              }),
              { status: 403 },
            ),
        ).fetchVideoMetadata('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      (err) =>
        err.statusCode === 503 &&
        err.code === 'YOUTUBE_QUOTA_EXCEEDED' &&
        !err.message.includes('secret-test-key'),
    );
  });
});
