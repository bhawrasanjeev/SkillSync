import { VIDEO_METADATA_TTL_MS } from './publicationEligibilityService.js';

export const DEFAULT_REFRESH_BEFORE_AGE_MS = 25 * 24 * 60 * 60 * 1000;

function isPastExpirationDeadline(resource, now) {
  if (
    resource.metadataExpiresAt instanceof Date &&
    !Number.isNaN(resource.metadataExpiresAt.getTime()) &&
    resource.metadataExpiresAt.getTime() <= now.getTime()
  ) {
    return true;
  }

  const fetchedAt = resource.video?.metadataFetchedAt;
  if (!(fetchedAt instanceof Date) || Number.isNaN(fetchedAt.getTime())) {
    return true;
  }

  return now.getTime() - fetchedAt.getTime() >= VIDEO_METADATA_TTL_MS;
}

/**
 * Bounded YouTube Data API metadata maintenance runner.
 * Refreshes active YouTube metadata before 30-day expiration without altering verifiedAt.
 * If a video becomes unavailable/non-embeddable or cannot be refreshed by its expiration deadline,
 * expired provider-derived metadata fields are cleared and the resource becomes ineligible.
 */
export function createYouTubeMaintenanceService({
  resourceRepo,
  youtubeService,
  refreshBeforeAgeMs = DEFAULT_REFRESH_BEFORE_AGE_MS,
  getNow = () => new Date(),
}) {
  return {
    async runMaintenance({ batchSize = 50, now = getNow() } = {}) {
      const boundedBatchSize = Math.max(1, Math.min(200, Number.isInteger(batchSize) ? batchSize : 50));
      const refreshBeforeCutoff = new Date(now.getTime() - refreshBeforeAgeMs);

      const candidates = await resourceRepo.listVideosNeedingMaintenance({
        refreshBeforeCutoff,
        now,
        limit: boundedBatchSize,
      });

      const summary = {
        scanned: candidates.length,
        refreshed: 0,
        clearedExpired: 0,
        deferredTransientErrors: 0,
        skippedConcurrentEdits: 0,
      };

      for (const resource of candidates) {
        const expectedRevision = resource.contentRevision;
        const expectedVideoId = resource.video?.videoId;
        if (!expectedVideoId) {
          continue;
        }

        const expired = isPastExpirationDeadline(resource, now);

        try {
          const fetched = await youtubeService.fetchVideoMetadata(expectedVideoId, {
            isRawVideoId: true,
          });

          const updated = await resourceRepo.updateByIdIfRevisionMatches({
            resourceId: resource._id,
            expectedContentRevision: expectedRevision,
            expectedVideoId,
            update: {
              $set: {
                'video.thumbnailUrl': fetched.thumbnailUrl,
                'video.channelName': fetched.channelName,
                'video.durationIso': fetched.durationIso,
                'video.durationSeconds': fetched.durationSeconds,
                'video.embeddable': fetched.embeddable,
                'video.metadataFetchedAt': fetched.metadataFetchedAt,
                metadataExpiresAt: fetched.metadataExpiresAt,
                updatedAt: now,
              },
            },
          });

          if (updated) {
            summary.refreshed += 1;
          } else {
            summary.skippedConcurrentEdits += 1;
          }
        } catch (err) {
          const permanentUnavailable =
            err?.code === 'YOUTUBE_VIDEO_UNAVAILABLE' || err?.code === 'VIDEO_NOT_EMBEDDABLE';

          if (permanentUnavailable || expired) {
            const cleared = await resourceRepo.updateByIdIfRevisionMatches({
              resourceId: resource._id,
              expectedContentRevision: expectedRevision,
              expectedVideoId,
              update: {
                $set: {
                  'video.thumbnailUrl': null,
                  'video.channelName': null,
                  'video.durationIso': null,
                  'video.durationSeconds': null,
                  'video.embeddable': false,
                  'video.metadataFetchedAt': null,
                  metadataExpiresAt: null,
                  updatedAt: now,
                },
              },
            });

            if (cleared) {
              summary.clearedExpired += 1;
            } else {
              summary.skippedConcurrentEdits += 1;
            }
          } else {
            summary.deferredTransientErrors += 1;
          }
        }
      }

      return summary;
    },
  };
}
