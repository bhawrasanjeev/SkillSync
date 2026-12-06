import { Writable } from 'node:stream';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v2 as realCloudinarySdk } from 'cloudinary';
import { PDF_MAX_BYTES, IMAGE_MAX_BYTES } from '../src/models/resourceModel.js';
import {
  buildServerPublicId,
  createCloudinaryService,
  isWithinSkillSyncNamespace,
  normalizeAndValidateUploadResult,
} from '../src/services/cloudinaryService.js';

describe('07C Cloudinary Free-plan adapter & actual SDK request/signature tests', () => {
  it('builds server-controlled public IDs (.pdf once for raw, no extension for images) and enforces deployment env boundaries', () => {
    const pdfPublicId = buildServerPublicId({
      env: 'staging',
      topicId: 'git-basics',
      type: 'pdf',
      uniqueId: 'asset-uuid-001',
    });
    assert.equal(pdfPublicId, 'skillsync/staging/topics/git-basics/asset-uuid-001.pdf');
    assert.equal(isWithinSkillSyncNamespace(pdfPublicId, 'staging'), true);
    assert.equal(isWithinSkillSyncNamespace(pdfPublicId, 'production'), false);
    assert.equal(isWithinSkillSyncNamespace('skillsync/staging/topics/git-basics/dup.pdf.pdf', 'staging'), false);
    assert.equal(isWithinSkillSyncNamespace('skillsync/topics/git-basics/unscoped.pdf', 'staging'), false);
    assert.equal(isWithinSkillSyncNamespace('unrelated-folder/secret.pdf', 'staging'), false);

    const imgPublicId = buildServerPublicId({
      env: 'staging',
      topicId: 'python-basics',
      type: 'image',
      uniqueId: 'diagram-uuid-002',
    });
    assert.equal(imgPublicId, 'skillsync/staging/topics/python-basics/diagram-uuid-002');
    assert.equal(isWithinSkillSyncNamespace(imgPublicId, 'staging'), true);
  });

  it('handles raw PDF responses lacking format field and rejects non-authenticated or malformed provider payloads', () => {
    const normalizedPdf = normalizeAndValidateUploadResult({
      result: {
        asset_id: 'raw-asset-123',
        public_id: 'skillsync/development/topics/git-basics/u1.pdf',
        resource_type: 'raw',
        type: 'authenticated',
        bytes: 4096,
        // Cloudinary raw responses commonly omit `format`
      },
      expectedType: 'pdf',
      expectedPublicId: 'skillsync/development/topics/git-basics/u1.pdf',
      env: 'development',
      originalName: 'cheatsheet.pdf',
      mimeType: 'application/pdf',
    });
    assert.equal(normalizedPdf.storageProvider, 'cloudinary');
    assert.equal(normalizedPdf.format, 'pdf');
    assert.equal(normalizedPdf.resourceType, 'raw');
    assert.equal(normalizedPdf.deliveryType, 'authenticated');

    // Reject public upload delivery
    assert.throws(
      () =>
        normalizeAndValidateUploadResult({
          result: {
            asset_id: 'img-asset-pub',
            public_id: 'skillsync/development/topics/git-basics/u2',
            resource_type: 'image',
            type: 'upload',
            format: 'png',
            bytes: 1024,
          },
          expectedType: 'image',
          expectedPublicId: 'skillsync/development/topics/git-basics/u2',
          env: 'development',
          originalName: 'diagram.png',
          mimeType: 'image/png',
        }),
      (err) => err.code === 'CLOUDINARY_SECURITY_ERROR',
    );

    // Reject oversized raw PDF (> 10,000,000 bytes) or oversized image (> 5 MiB)
    assert.throws(
      () =>
        normalizeAndValidateUploadResult({
          result: {
            asset_id: 'raw-big',
            public_id: 'skillsync/development/topics/git-basics/u3.pdf',
            resource_type: 'raw',
            type: 'authenticated',
            bytes: PDF_MAX_BYTES + 1,
          },
          expectedType: 'pdf',
          expectedPublicId: 'skillsync/development/topics/git-basics/u3.pdf',
          env: 'development',
          originalName: 'big.pdf',
          mimeType: 'application/pdf',
        }),
      (err) => err.code === 'CLOUDINARY_MALFORMED_RESPONSE',
    );

    assert.throws(
      () =>
        normalizeAndValidateUploadResult({
          result: {
            asset_id: 'img-big',
            public_id: 'skillsync/development/topics/git-basics/u4',
            resource_type: 'image',
            type: 'authenticated',
            format: 'png',
            bytes: IMAGE_MAX_BYTES + 1,
          },
          expectedType: 'image',
          expectedPublicId: 'skillsync/development/topics/git-basics/u4',
          env: 'development',
          originalName: 'big.png',
          mimeType: 'image/png',
        }),
      (err) => err.code === 'CLOUDINARY_MALFORMED_RESPONSE',
    );
  });

  it('exercises actual Cloudinary SDK v2 upload/destroy options and private_download_url raw PDF signing without live calls', async () => {
    const fixedNow = new Date('2026-12-05T14:00:00Z');
    const capturedCalls = [];
    let fetchedUrl = null;

    const spiedSdk = {
      config: (...args) => realCloudinarySdk.config(...args),
      utils: realCloudinarySdk.utils,
      uploader: {
        upload_stream(options, callback) {
          capturedCalls.push({ op: 'upload_stream', options });
          const chunks = [];
          return new Writable({
            write(chunk, _enc, next) {
              chunks.push(chunk);
              next();
            },
            final(done) {
              const totalBytes = Buffer.concat(chunks).length;
              callback(null, {
                asset_id: `asset-${options.resource_type}-999`,
                public_id: options.public_id,
                resource_type: options.resource_type,
                type: options.type,
                bytes: totalBytes,
                ...(options.resource_type === 'image' ? { format: 'png' } : {}),
              });
              done();
            },
          });
        },
        async destroy(publicId, options) {
          capturedCalls.push({ op: 'destroy', publicId, options });
          return { result: 'ok' };
        },
      },
      api: {
        async resource(publicId, options) {
          capturedCalls.push({ op: 'resource', publicId, options });
          return { public_id: publicId, type: 'authenticated' };
        },
        async resources(options) {
          capturedCalls.push({ op: 'resources', options });
          return { resources: [] };
        },
      },
    };

    const adapter = createCloudinaryService({
      cloudName: 'skillsync-test-cloud',
      apiKey: 'mock-cloud-key',
      apiSecret: 'mock-cloud-secret-never-logged',
      env: 'staging',
      timeoutMs: 4000,
      sdk: spiedSdk,
      getNow: () => fixedNow,
      fetchImpl: async (url) => {
        fetchedUrl = url;
        return new Response(Buffer.from('%PDF-1.7\nsample\n%%EOF'), { status: 200 });
      },
    });

    // 1. Raw PDF upload parameters check
    const pdfPayload = Buffer.from('%PDF-1.7\n1 0 obj\n%%EOF');
    const uploadedPdf = await adapter.uploadFile({
      buffer: pdfPayload,
      topicId: 'git-basics',
      type: 'pdf',
      originalName: 'git-notes.pdf',
      mimeType: 'application/pdf',
      uniqueId: 'fixed-pdf-1',
    });

    const uploadCall = capturedCalls.find((c) => c.op === 'upload_stream');
    assert.equal(uploadCall.options.resource_type, 'raw');
    assert.equal(uploadCall.options.type, 'authenticated');
    assert.equal(uploadCall.options.overwrite, false);
    assert.equal(uploadCall.options.use_filename, false);
    assert.equal(uploadCall.options.public_id, 'skillsync/staging/topics/git-basics/fixed-pdf-1.pdf');

    // 2. Real SDK private_download_url raw PDF URL signing (no duplicate format or .pdf.pdf)
    const signedPdfUrl = adapter.buildSignedDownloadUrl({
      publicId: uploadedPdf.publicId,
      resourceType: 'raw',
      format: 'pdf',
      deliveryType: 'authenticated',
      now: fixedNow,
    });
    const parsedPdfUrl = new URL(signedPdfUrl);
    assert.equal(parsedPdfUrl.origin, 'https://api.cloudinary.com');
    assert.equal(parsedPdfUrl.pathname, '/v1_1/skillsync-test-cloud/raw/download');
    assert.equal(parsedPdfUrl.searchParams.get('public_id'), 'skillsync/staging/topics/git-basics/fixed-pdf-1.pdf');
    assert.equal(parsedPdfUrl.searchParams.get('format'), null);
    assert.equal(parsedPdfUrl.searchParams.get('type'), 'authenticated');
    assert.equal(parsedPdfUrl.searchParams.get('attachment'), 'true');
    assert.ok(parsedPdfUrl.searchParams.get('signature'));

    // 3. Real SDK private_download_url image URL signing
    const signedImgUrl = adapter.buildSignedDownloadUrl({
      publicId: 'skillsync/staging/topics/git-basics/diagram-1',
      resourceType: 'image',
      format: 'png',
      deliveryType: 'authenticated',
      now: fixedNow,
    });
    const parsedImgUrl = new URL(signedImgUrl);
    assert.equal(parsedImgUrl.pathname, '/v1_1/skillsync-test-cloud/image/download');
    assert.equal(parsedImgUrl.searchParams.get('format'), 'png');

    // 4. Retrieval fetches signed destination & destroy rejects outside staging deployment namespace
    const bytes = await adapter.fetchAuthenticatedFileBytes({ file: uploadedPdf, now: fixedNow });
    assert.equal(bytes.toString().startsWith('%PDF-1.7'), true);
    assert.equal(fetchedUrl.startsWith('https://api.cloudinary.com/v1_1/skillsync-test-cloud/raw/download'), true);

    await adapter.destroyAsset({ publicId: uploadedPdf.publicId, resourceType: 'raw' });
    const destroyCall = capturedCalls.find((c) => c.op === 'destroy');
    assert.equal(destroyCall.publicId, 'skillsync/staging/topics/git-basics/fixed-pdf-1.pdf');
    assert.equal(destroyCall.options.resource_type, 'raw');
    assert.equal(destroyCall.options.type, 'authenticated');

    await assert.rejects(
      () => adapter.destroyAsset({ publicId: 'skillsync/production/topics/git-basics/prod-asset.pdf', resourceType: 'raw' }),
      (err) => err.statusCode === 400,
    );
    await assert.rejects(
      () => adapter.destroyAsset({ publicId: 'outside-project/asset.pdf', resourceType: 'raw' }),
      (err) => err.statusCode === 400,
    );

    // 5. Unconfigured credentials fail closed with 503 CLOUDINARY_NOT_CONFIGURED
    const unconfigured = createCloudinaryService({ sdk: realCloudinarySdk });
    assert.equal(unconfigured.isConfigured(), false);
    await assert.rejects(
      () =>
        unconfigured.uploadFile({
          buffer: pdfPayload,
          topicId: 'git-basics',
          type: 'pdf',
          originalName: 'doc.pdf',
          mimeType: 'application/pdf',
        }),
      (err) => err.statusCode === 503 && err.code === 'CLOUDINARY_NOT_CONFIGURED',
    );
  });
});
