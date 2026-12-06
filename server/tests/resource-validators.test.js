import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PDF_MAX_BYTES, IMAGE_MAX_BYTES } from '../src/models/resourceModel.js';
import {
  validateExternalLinkUrl,
  validateFileMagicBytes,
  validatePlainTextNote,
  validateResourceFileReference,
  validateResourcePayload,
} from '../src/validators/resourceValidator.js';
import { parseYouTubeUrl } from '../src/validators/youtubeUrlValidator.js';

describe('07A YouTube URL parser & strict validation', () => {
  it('parses watch, youtu.be, shorts, and embed YouTube URLs without verifying metadata', () => {
    const watch = parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    assert.equal(watch.videoId, 'dQw4w9WgXcQ');
    assert.equal(watch.urlType, 'watch');
    assert.equal(watch.canonicalUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    const mobileWatch = parseYouTubeUrl('https://m.youtube.com/watch?v=M7lc1UVf-VE');
    assert.equal(mobileWatch.videoId, 'M7lc1UVf-VE');
    assert.equal(mobileWatch.urlType, 'watch');

    const shortLink = parseYouTubeUrl('https://youtu.be/abc_123-XYZ?si=testshare');
    assert.equal(shortLink.videoId, 'abc_123-XYZ');
    assert.equal(shortLink.urlType, 'short');

    const shorts = parseYouTubeUrl('https://www.youtube.com/shorts/9bZkp7q19f0');
    assert.equal(shorts.videoId, '9bZkp7q19f0');
    assert.equal(shorts.urlType, 'shorts');

    const embed = parseYouTubeUrl('https://www.youtube.com/embed/jNQXAC9IVRw');
    assert.equal(embed.videoId, 'jNQXAC9IVRw');
    assert.equal(embed.urlType, 'embed');

    const noCookieEmbed = parseYouTubeUrl('https://www.youtube-nocookie.com/embed/jNQXAC9IVRw');
    assert.equal(noCookieEmbed.videoId, 'jNQXAC9IVRw');
    assert.equal(noCookieEmbed.urlType, 'embed');

    // Normalized payload from URL parsing must never qualify as verified or embeddable
    const normalizedVideo = validateResourcePayload({
      topicId: 'git-basics',
      type: 'video',
      title: 'Git Crash Course Video',
      language: 'en',
      isFree: true,
      published: false,
      video: { originalUrl: 'https://youtu.be/abc_123-XYZ' },
    });
    assert.equal(normalizedVideo.verifiedAt, null);
    assert.equal(normalizedVideo.video.embeddable, false);
    assert.equal(normalizedVideo.video.metadataFetchedAt, null);
  });

  it('rejects deceptive domains, invalid video IDs, embedded credentials, and unsafe schemes', () => {
    const invalidUrls = [
      '',
      'not a url',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
      'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be.attacker.com/dQw4w9WgXcQ',
      'https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=tooShort',
      'https://www.youtube.com/watch?v=wayTooLongVideoId123',
      'https://www.youtube.com/watch?v=bad!char?12',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&v=jNQXAC9IVRw',
      'https://www.youtube.com/playlist?list=PL123456',
      'https://www.youtube.com/@SkillSyncChannel',
      'https://youtu.be/dQw4w9WgXcQ/extra/segment',
      'https://www.youtube.com/shorts/short',
      'https://www.youtube.com/embed/',
    ];

    for (const candidate of invalidUrls) {
      assert.throws(() => parseYouTubeUrl(candidate), (err) => err.statusCode === 400);
    }
  });
});

describe('07A type-specific resource validators, notes, external links & file rules', () => {
  it('supports distinct video, note, link, pdf, image types and enforces en/hi languages', () => {
    assert.throws(
      () =>
        validateResourcePayload({
          topicId: 'git-basics',
          type: 'material',
          title: 'Combined material unsupported',
          language: 'en',
          isFree: true,
        }),
      (err) => err.statusCode === 400,
    );

    assert.throws(
      () =>
        validateResourcePayload({
          topicId: 'git-basics',
          type: 'note',
          title: 'Unsupported language',
          language: 'fr',
          isFree: true,
          note: { content: 'Bonjour' },
        }),
      (err) => err.statusCode === 400,
    );

    const hindiNote = validateResourcePayload({
      topicId: 'python-basics',
      type: 'note',
      title: 'Python Variable Scope Summary (Hindi)',
      description: 'Quick study reference for beginners',
      language: 'hi',
      isFree: true,
      published: false,
      sortOrder: 2,
      note: { content: 'Functions me local scope samajhne ke liye x < y example dekhen.' },
    });
    assert.equal(hindiNote.language, 'hi');
    assert.equal(hindiNote.verifiedAt, null);
    assert.equal(hindiNote.type, 'note');
  });

  it('rejects dangerous external links and unsafe HTML inside plain-text notes', () => {
    assert.equal(
      validateExternalLinkUrl('https://developer.mozilla.org/en-US/docs/Web/HTTP'),
      'https://developer.mozilla.org/en-US/docs/Web/HTTP',
    );

    const unsafeLinks = [
      'javascript:alert(1)',
      'data:text/html,<h1>Hi</h1>',
      'file:///etc/passwd',
      'https://admin:secret@example.com/resource',
      'http://localhost:5001/admin',
      'https://example.org/with whitespace',
      'not-a-valid-url',
    ];
    for (const url of unsafeLinks) {
      assert.throws(() => validateExternalLinkUrl(url), (err) => err.statusCode === 400);
    }

    assert.equal(
      validatePlainTextNote('Compare bounds with 0 <= count && count < 10 cleanly.'),
      'Compare bounds with 0 <= count && count < 10 cleanly.',
    );

    assert.equal(
      validatePlainTextNote(
        'In React JSX, prefer semantic elements like <button type="button">Submit</button> and Array<string>.',
      ),
      'In React JSX, prefer semantic elements like <button type="button">Submit</button> and Array<string>.',
    );

    const unsafeNotes = [
      '<script>alert(1)</script>',
      'Read this <img src=x onerror=alert(1)> note',
      '<iframe src="https://evil.example/embed"></iframe>',
      'javascript:alert(1)',
    ];
    for (const content of unsafeNotes) {
      assert.throws(() => validatePlainTextNote(content), (err) => err.statusCode === 400);
    }
  });

  it('enforces PDF (10,000,000 bytes) and image (5 MiB) Cloudinary authenticated metadata limits, ZIP rejection & magic bytes', () => {
    assert.equal(PDF_MAX_BYTES, 10_000_000);

    const validPdf = validateResourceFileReference('pdf', {
      storageProvider: 'cloudinary',
      assetId: 'asset-pdf-001',
      publicId: 'skillsync/topics/git-basics/cheatsheet',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: 'pdf',
      originalName: 'cheatsheet.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF_MAX_BYTES,
    });
    assert.equal(validPdf.storageProvider, 'cloudinary');
    assert.equal(validPdf.deliveryType, 'authenticated');
    assert.equal(validPdf.resourceType, 'raw');
    assert.equal(validPdf.format, 'pdf');

    // Reject legacy firebase storageProvider and non-authenticated deliveryType
    assert.throws(
      () =>
        validateResourceFileReference('pdf', {
          storageProvider: 'firebase',
          assetId: 'asset-pdf-bad',
          publicId: 'skillsync/topics/git-basics/cheatsheet',
          resourceType: 'raw',
          deliveryType: 'authenticated',
          format: 'pdf',
          originalName: 'cheatsheet.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
        }),
      (err) => err.statusCode === 400,
    );

    assert.throws(
      () =>
        validateResourceFileReference('pdf', {
          storageProvider: 'cloudinary',
          assetId: 'asset-pdf-pub',
          publicId: 'skillsync/topics/git-basics/cheatsheet',
          resourceType: 'raw',
          deliveryType: 'upload',
          format: 'pdf',
          originalName: 'cheatsheet.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
        }),
      (err) => err.statusCode === 400,
    );

    assert.throws(
      () =>
        validateResourceFileReference('pdf', {
          storageProvider: 'cloudinary',
          assetId: 'asset-pdf-huge',
          publicId: 'skillsync/topics/git-basics/huge',
          resourceType: 'raw',
          deliveryType: 'authenticated',
          format: 'pdf',
          originalName: 'huge.pdf',
          mimeType: 'application/pdf',
          sizeBytes: PDF_MAX_BYTES + 1,
        }),
      (err) => err.statusCode === 400,
    );

    assert.throws(
      () =>
        validateResourceFileReference('image', {
          storageProvider: 'cloudinary',
          assetId: 'asset-img-huge',
          publicId: 'skillsync/topics/git-basics/diagram',
          resourceType: 'image',
          deliveryType: 'authenticated',
          format: 'png',
          originalName: 'diagram.png',
          mimeType: 'image/png',
          sizeBytes: IMAGE_MAX_BYTES + 1,
        }),
      (err) => err.statusCode === 400,
    );

    assert.throws(
      () =>
        validateResourceFileReference('image', {
          storageProvider: 'cloudinary',
          assetId: 'asset-img-trav',
          publicId: '../traversal',
          resourceType: 'image',
          deliveryType: 'authenticated',
          format: 'webp',
          originalName: 'diagram.webp',
          mimeType: 'image/webp',
          sizeBytes: 1024,
        }),
      (err) => err.statusCode === 400,
    );

    assert.equal(validateFileMagicBytes(Buffer.from('%PDF-1.7 sample bytes'), 'application/pdf'), true);
    assert.equal(
      validateFileMagicBytes(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0, 0, 0, 0]), 'application/pdf'),
      false,
    );
    assert.equal(
      validateFileMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]), 'image/png'),
      true,
    );
    assert.equal(
      validateFileMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]), 'image/jpeg'),
      true,
    );
    assert.equal(validateFileMagicBytes(Buffer.from('RIFF1234WEBPdata'), 'image/webp'), true);
    assert.equal(validateFileMagicBytes(Buffer.from('<script>not-a-pdf</script>'), 'application/pdf'), false);
  });
});
