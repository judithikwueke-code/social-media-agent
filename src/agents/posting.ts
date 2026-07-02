import { inngest, RetryAfterError } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { createServiceClient } from '@/lib/supabase/service';
import { postVideoToTikTok, refreshTikTokToken } from '@/lib/platforms/tiktok';
import { postReelToInstagram, buildInstagramCaption } from '@/lib/platforms/instagram';
import type { PostScheduledPayload, AnalyticsCollectPayload, ContentBrief, SEOMetadata } from '@/types/content';
import { notifyAdmin } from '@/lib/telegram';

// ─── PostingAgent ─────────────────────────────────────────────────────────────
export const postingAgent = inngest.createFunction(
  {
    id: 'posting-agent',
    name: 'PostingAgent',
    retries: 3,
    concurrency: { limit: 2 }, // Never spam platforms simultaneously
  },
  { event: 'post/scheduled.fire' },
  async ({ event, step, logger }) => {
    const payload = event.data as PostScheduledPayload;
    const { productId, scheduleId, briefId, platform } = payload;

    logger.info(`[PostingAgent] Posting schedule ${scheduleId} to ${platform}`);

    // ── DRY RUN ──
    if (process.env.DRY_RUN === 'true') {
      logger.info(`[PostingAgent][DRY_RUN] Would post briefId=${briefId} to ${platform}`);
      const dryRunId = `dry_run_${Date.now()}`;

      await step.run('dry-run-update', async () => {
        await prisma.postSchedule.update({
          where: { id: scheduleId },
          data: { status: 'posted', postedAt: new Date(), platformPostId: dryRunId },
        });
        await prisma.contentBrief.update({
          where: { id: briefId },
          data: { status: 'posted' },
        });
      });

      return { status: 'dry_run', scheduleId, platformPostId: dryRunId };
    }

    // Step 1: Load brief + schedule, verify video URL
    const { brief, seoMetadata, videoUrl, thumbnailUrl } = await step.run('load-brief', async () => {
      const schedule = await prisma.postSchedule.findUniqueOrThrow({
        where: { id: scheduleId },
        select: { status: true },
      });

      // Idempotency guard
      if (schedule.status === 'posted') {
        throw new Error(`Schedule ${scheduleId} already posted — skipping`);
      }

      const record = await prisma.contentBrief.findUniqueOrThrow({
        where: { id: briefId },
      });

      if (!record.videoUrl) {
        throw new Error(`Brief ${briefId} has no videoUrl — VideoProductionAgent may not have run`);
      }

      return {
        brief: record.brief as unknown as ContentBrief,
        seoMetadata: record.seoMetadata as unknown as SEOMetadata | null,
        videoUrl: record.videoUrl,
        thumbnailUrl: record.thumbnailUrl ?? undefined,
      };
    });

    // Step 2: Mark schedule as posting
    await step.run('mark-posting', async () => {
      await prisma.postSchedule.update({
        where: { id: scheduleId },
        data: { status: 'posting' },
      });
    });

    // Step 3: Load active platform token
    const platformToken = await step.run('load-platform-token', async () => {
      const token = await prisma.platformToken.findFirst({
        where: { platform, isActive: true },
        orderBy: { lastUsedAt: 'desc' },
      });

      if (!token) {
        throw new Error(
          `No active ${platform} token found — connect your account in /settings`
        );
      }

      return token;
    });

    // Step 4: Post to platform
    const postResult = await step.run('post-to-platform', async () => {
      const title = seoMetadata?.title_optimised ?? brief.title;
      const description = seoMetadata?.description_optimised ?? brief.description;
      const hashtags = seoMetadata?.hashtags ?? brief.tags;

      if (platform === 'tiktok') {
        return postToTikTok({
          accessToken: platformToken.accessToken,
          refreshToken: platformToken.refreshToken ?? undefined,
          openId: platformToken.accountId,
          videoUrl,
          title,
          description,
          hashtags,
        });
      } else {
        return postToInstagram({
          accessToken: platformToken.accessToken,
          instagramAccountId: platformToken.accountId,
          videoUrl,
          thumbnailUrl,
          title,
          description,
          hashtags,
          firstCommentHashtags: seoMetadata?.first_comment_hashtags ?? undefined,
        });
      }
    });

    // Step 5: Update schedule + brief
    await step.run('mark-posted', async () => {
      await prisma.postSchedule.update({
        where: { id: scheduleId },
        data: {
          status: 'posted',
          postedAt: new Date(),
          platformPostId: postResult.platformPostId,
          platformPostUrl: postResult.platformPostUrl ?? null,
        },
      });
      await prisma.contentBrief.update({
        where: { id: briefId },
        data: { status: 'posted' },
      });
      await prisma.platformToken.update({
        where: { id: platformToken.id },
        data: { lastUsedAt: new Date() },
      });
    });

    logger.info(`[PostingAgent] Posted to ${platform} — id: ${postResult.platformPostId}`);

    // posting notification suppressed

    // Step 6: Schedule analytics at +24h and +7d
    const now = Date.now();

    await step.sendEvent('schedule-analytics-24h', {
      name: 'analytics/collect.scheduled',
      data: {
        productId,
        scheduleId,
        platform,
        platformPostId: postResult.platformPostId,
        windowHours: 24,
      } satisfies AnalyticsCollectPayload,
      ts: now + 24 * 60 * 60 * 1000,
    });

    await step.sendEvent('schedule-analytics-7d', {
      name: 'analytics/collect.scheduled',
      data: {
        productId,
        scheduleId,
        platform,
        platformPostId: postResult.platformPostId,
        windowHours: 168,
      } satisfies AnalyticsCollectPayload,
      ts: now + 7 * 24 * 60 * 60 * 1000,
    });

    return {
      status: 'posted',
      scheduleId,
      platform,
      platformPostId: postResult.platformPostId,
    };
  }
);

// ─── TikTok posting helper ────────────────────────────────────────────────────

async function postToTikTok(params: {
  accessToken: string;
  refreshToken?: string;
  openId: string;
  videoUrl: string;
  title: string;
  description: string;
  hashtags: string[];
}): Promise<{ platformPostId: string; platformPostUrl?: string }> {
  const { accessToken, refreshToken, openId, videoUrl, title, description, hashtags } = params;

  // Download video from Supabase Storage to buffer
  const supabase = createServiceClient();
  const videoPath = extractStoragePath(videoUrl, 'videos');
  const { data: videoData, error } = await supabase.storage.from('videos').download(videoPath);

  if (error || !videoData) {
    throw new Error(`Failed to download video for TikTok: ${error?.message ?? 'no data'}`);
  }

  const videoBuffer = Buffer.from(await videoData.arrayBuffer());

  try {
    return await postVideoToTikTok({ accessToken, openId, videoBuffer, title, description, hashtags });
  } catch (err) {
    const e = err as Error & { isRateLimit?: boolean };

    if (e.isRateLimit) {
      throw new RetryAfterError('TikTok rate limited', '1h');
    }

    // Attempt token refresh if we have one
    if (refreshToken && e.message.toLowerCase().includes('token')) {
      const newTokens = await refreshTikTokToken(refreshToken);
      await prisma.platformToken.update({
        where: { platform_accountId: { platform: 'tiktok', accountId: openId } },
        data: {
          accessToken: newTokens.accessToken,
          refreshToken: newTokens.refreshToken,
          expiresAt: newTokens.expiresAt,
        },
      });
      return postVideoToTikTok({
        accessToken: newTokens.accessToken,
        openId,
        videoBuffer,
        title,
        description,
        hashtags,
      });
    }

    throw err;
  }
}

// ─── Instagram posting helper ─────────────────────────────────────────────────

async function postToInstagram(params: {
  accessToken: string;
  instagramAccountId: string;
  videoUrl: string;
  thumbnailUrl?: string;
  title: string;
  description: string;
  hashtags: string[];
  firstCommentHashtags?: string[];
}): Promise<{ platformPostId: string; platformPostUrl?: string }> {
  const { accessToken, instagramAccountId, videoUrl, thumbnailUrl, title, description, hashtags, firstCommentHashtags } = params;

  const { caption, firstCommentHashtags: derivedHashtags } = buildInstagramCaption(
    title,
    description,
    hashtags
  );

  try {
    return await postReelToInstagram({
      accessToken,
      instagramAccountId,
      videoUrl,  // Instagram fetches from public URL — Supabase public bucket
      caption,
      coverImageUrl: thumbnailUrl,
      firstCommentHashtags: firstCommentHashtags ?? derivedHashtags,
    });
  } catch (err) {
    const e = err as Error;
    if (e.message.toLowerCase().includes('rate') || e.message.includes('(#17)')) {
      throw new RetryAfterError('Instagram rate limited', '1h');
    }
    throw err;
  }
}

// ─── Utils ────────────────────────────────────────────────────────────────────

/**
 * Extract storage path from a Supabase public URL.
 * "https://xxx.supabase.co/storage/v1/object/public/videos/videos/brief123/9x16.mp4"
 * → "videos/brief123/9x16.mp4"
 */
function extractStoragePath(publicUrl: string, bucket: string): string {
  const marker = `/public/${bucket}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx !== -1) return publicUrl.slice(idx + marker.length);
  return publicUrl.split(`/${bucket}/`).at(-1) ?? publicUrl;
}
