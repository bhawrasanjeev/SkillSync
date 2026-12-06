import {
  DEFAULT_CLOUDINARY_ENV,
  getEnvironmentNamespacePrefix,
  isWithinSkillSyncNamespace,
  normalizeCloudinaryEnv,
} from './cloudinaryService.js';

export const DEFAULT_ORPHAN_GRACE_PERIOD_MS = 60 * 60 * 1000;

/**
 * Bounded, paginated orphan cleanup service for environment-isolated Cloudinary assets
 * (`skillsync/<env>/topics/`). Never touches assets from other deployments or databases,
 * never deletes assets referenced in MongoDB `resources`, and waits for a safety grace period
 * before cleanup to protect concurrent or uncertain uploads. Supports bounded pagination via
 * `maxPagesPerRun` + resumable `cursors` and safe retries across transient failures.
 */
export function createCloudinaryOrphanCleanupService({
  resourceRepo,
  cloudinaryService,
  env = cloudinaryService?.env || DEFAULT_CLOUDINARY_ENV,
  namespacePrefix = null,
  gracePeriodMs = DEFAULT_ORPHAN_GRACE_PERIOD_MS,
  getNow = () => new Date(),
}) {
  const targetEnv = normalizeCloudinaryEnv(env);
  const envPrefix = getEnvironmentNamespacePrefix(targetEnv);
  const effectivePrefix = namespacePrefix || envPrefix;

  return {
    async runCleanup({
      batchSize = 50,
      maxPagesPerRun = 10,
      cursors = {},
      now = getNow(),
    } = {}) {
      if (
        typeof effectivePrefix !== 'string' ||
        !effectivePrefix.startsWith(envPrefix)
      ) {
        throw new Error(
          `Orphan cleanup prefix must remain strictly within ${envPrefix} deployment namespace`,
        );
      }
      if (cloudinaryService?.env && normalizeCloudinaryEnv(cloudinaryService.env) !== targetEnv) {
        throw new Error(
          `Orphan cleanup environment (${targetEnv}) does not match configured Cloudinary namespace (${cloudinaryService.env})`,
        );
      }

      const boundedBatchSize = Math.max(
        1,
        Math.min(100, Number.isInteger(batchSize) ? batchSize : 50),
      );
      const boundedMaxPages = Math.max(
        1,
        Math.min(20, Number.isInteger(maxPagesPerRun) ? maxPagesPerRun : 10),
      );
      const graceCutoffMs = now.getTime() - gracePeriodMs;

      const summary = {
        env: targetEnv,
        namespacePrefix: effectivePrefix,
        scanned: 0,
        deleted: 0,
        skippedOutsideNamespace: 0,
        skippedInGracePeriod: 0,
        skippedReferenced: 0,
        failedDeletes: 0,
        pagesFetched: 0,
        hasMore: false,
        nextCursors: {
          raw: typeof cursors?.raw === 'string' && cursors.raw ? cursors.raw : null,
          image: typeof cursors?.image === 'string' && cursors.image ? cursors.image : null,
        },
      };

      for (const resourceType of ['raw', 'image']) {
        let cursor = summary.nextCursors[resourceType] || undefined;
        let pagesForType = 0;

        while (pagesForType < boundedMaxPages) {
          const listing = await cloudinaryService.listNamespaceAssets({
            resourceType,
            prefix: effectivePrefix,
            maxResults: boundedBatchSize,
            nextCursor: cursor,
          });

          const assets = Array.isArray(listing) ? listing : listing?.resources || [];
          const nextCursor = Array.isArray(listing) ? null : listing?.nextCursor || null;

          pagesForType += 1;
          summary.pagesFetched += 1;
          summary.scanned += assets.length;

          const eligibleByAge = [];
          for (const asset of assets) {
            const publicId = asset?.public_id;
            if (!isWithinSkillSyncNamespace(publicId, targetEnv)) {
              summary.skippedOutsideNamespace += 1;
              continue;
            }

            const createdAt = asset?.created_at ? new Date(asset.created_at) : null;
            if (
              !(createdAt instanceof Date) ||
              Number.isNaN(createdAt.getTime()) ||
              createdAt.getTime() > graceCutoffMs
            ) {
              summary.skippedInGracePeriod += 1;
              continue;
            }

            eligibleByAge.push(asset);
          }

          if (eligibleByAge.length > 0) {
            const { referencedPublicIds, referencedAssetIds } =
              await resourceRepo.findReferencedFileIdentifiers({
                publicIds: eligibleByAge.map((a) => a.public_id),
                assetIds: eligibleByAge.map((a) => a.asset_id).filter(Boolean),
              });

            for (const asset of eligibleByAge) {
              if (
                referencedPublicIds.has(asset.public_id) ||
                (asset.asset_id && referencedAssetIds.has(asset.asset_id))
              ) {
                summary.skippedReferenced += 1;
                continue;
              }

              try {
                await cloudinaryService.destroyAsset({
                  publicId: asset.public_id,
                  resourceType,
                });
                summary.deleted += 1;
              } catch {
                summary.failedDeletes += 1;
              }
            }
          }

          cursor = nextCursor || undefined;
          summary.nextCursors[resourceType] = nextCursor || null;

          if (!nextCursor || assets.length === 0) {
            summary.nextCursors[resourceType] = null;
            break;
          }
        }

        if (summary.nextCursors[resourceType]) {
          summary.hasMore = true;
        }
      }

      return summary;
    },
  };
}
