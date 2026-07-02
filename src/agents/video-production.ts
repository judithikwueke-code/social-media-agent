import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import nodePath from 'path';
import type { Product, ProductImage } from '@prisma/client';
import { productToConfig } from '@/lib/product-config';
import type {
  VideoProductionRequestedPayload,
  VideoProductionCompletedPayload,
  ContentBrief,
  EngineeredPrompts,
} from '@/types/content';
import { notifyAdmin } from '@/lib/telegram';

// Heavy imports are loaded dynamically to avoid blocking Next.js compilation.
// These are only needed when MOCK_VIDEO=false.
async function getElevenLabs() { return import('@/lib/elevenlabs'); }

// ─── Local Storage Helper (saves to public/generated/ — no Supabase needed) ──
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

// Remotion's Chromium can't reach the VPS external IP via NAT hairpin.
// Replace any external-IP URLs with localhost before passing to renderShortVideo.
function toLocalhostUrl(url: string): string {
  if (!url) return url;
  if (APP_URL === 'http://localhost:3000') return url;
  return url.startsWith(APP_URL) ? url.replace(APP_URL, 'http://localhost:3000') : url;
}

async function uploadToStorage(
  _bucket: string,
  path: string,
  buffer: Buffer,
  _contentType: string
): Promise<string> {
  const localPath = nodePath.join(process.cwd(), 'public', 'generated', path);
  fs.mkdirSync(nodePath.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buffer);
  return `${APP_URL}/api/generated/${path}`;
}

// ─── VideoProductionAgent ─────────────────────────────────────────────────────
export const videoProductionAgent = inngest.createFunction(
  { id: 'video-production-agent', name: 'VideoProductionAgent', retries: 1, concurrency: { limit: 1 } },
  { event: 'video/production.requested' },
  async ({ event, step, logger }) => {
    const payload = event.data as VideoProductionRequestedPayload;
    const { briefId, scheduleId, productId } = payload;

    logger.info(`[VideoProductionAgent] Starting production for brief ${briefId}`);

    // Load product config + product screenshot images for b-roll
    const product = await step.run('load-product', async () => {
      return prisma.product.findUniqueOrThrow({
        where: { id: productId },
        include: { images: true },
      });
    });
    const config = productToConfig(product as unknown as Product & { images: ProductImage[] });
    const productScreenshotUrls = (product.images as unknown as ProductImage[])
      .filter((img) => img.type === 'product_screenshot')
      .map((img) => img.url);
    const influencerImageUrls = (product.images as unknown as ProductImage[])
      .filter((img) => img.type === 'influencer_reference')
      .map((img) => img.url);
    const beforeProblemImageUrls = (product.images as unknown as ProductImage[])
      .filter((img) => img.type === 'before_problem')
      .map((img) => img.url);

    // Check daily video limit per product
    const todayCount = await step.run('check-daily-limit', async () => {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);

      return prisma.contentBrief.count({
        where: {
          productId,
          status: { in: ['producing', 'produced', 'quality_approved', 'posted'] },
          createdAt: { gte: startOfToday },
        },
      });
    });

    const maxVideos = config.maxVideosPerDay ?? 6;
    if (todayCount >= maxVideos) {
      logger.warn(`[VideoProductionAgent] Daily limit reached (${todayCount}/${maxVideos}) — skipping`);
      return { status: 'daily_limit_reached', briefId };
    }

    // Step 1: Load brief and engineered prompts
    const { brief, engineeredPrompts } = await step.run('load-brief', async () => {
      const record = await prisma.contentBrief.findUniqueOrThrow({
        where: { id: briefId },
      });

      if (!record.engineeredPrompts) {
        throw new Error(`Brief ${briefId} has no engineeredPrompts — PromptEngineerAgent may not have run`);
      }

      await prisma.contentBrief.update({
        where: { id: briefId },
        data: { status: 'producing' },
      });

      return {
        brief: record.brief as unknown as ContentBrief,
        engineeredPrompts: record.engineeredPrompts as unknown as EngineeredPrompts,
      };
    });

    // Build the full script text for voiceover
    const fullScript = [
      brief.hook_spoken,
      ...brief.script_beats.map((b) => b.narration),
      brief.cta_spoken,
    ].join(' ');

    const voiceSettings = engineeredPrompts.elevenlabs_settings_override
      ?? config.influencer.voiceSettings;

    // ── MOCK VIDEO MODE ─────────────────────────────────────────────────────────
    // Set MOCK_VIDEO=true to skip all paid APIs (ElevenLabs, Replicate, Remotion).
    // Claude agents still run fully — you see real scripts/prompts/briefs in the DB.
    // Placeholder assets are used so the rest of the pipeline (QC, posting) can proceed.
    if (process.env.MOCK_VIDEO === 'true') {
      logger.info('[VideoProductionAgent][MOCK] Skipping all media APIs — using placeholder assets');

      const brollCount = engineeredPrompts.broll_prompts_final.length;
      const placeholderBroll = Array.from(
        { length: brollCount },
        (_, i) => `https://placehold.co/576x1024/111111/00C27C?text=B-Roll+${i + 1}`
      );

      const mockUrls = {
        videoUrl: `https://placehold.co/576x1024/0A0A0A/00C27C?text=Mock+Video`,
        videoUrl_1x1: `https://placehold.co/1024x1024/0A0A0A/00C27C?text=Mock+Square`,
        videoUrl_16x9: `https://placehold.co/1920x1080/0A0A0A/00C27C?text=Mock+Wide`,
        thumbnailUrl: `https://placehold.co/576x1024/0A0A0A/00C27C?text=${encodeURIComponent(brief.thumbnail_text)}`,
        hookImageUrl: `https://placehold.co/576x1024/111111/00C27C?text=Hook+Frame`,
        outroImageUrl: `https://placehold.co/576x1024/111111/00C27C?text=Outro+Frame`,
        voiceoverUrl: '',
        bRollUrls: placeholderBroll,
      };

      await step.run('mock-update-brief', async () => {
        await prisma.contentBrief.update({
          where: { id: briefId },
          data: {
            status: 'produced',
            videoUrl: mockUrls.videoUrl,
            videoUrl_1x1: mockUrls.videoUrl_1x1,
            videoUrl_16x9: mockUrls.videoUrl_16x9,
            thumbnailUrl: mockUrls.thumbnailUrl,
          },
        });
      });

      await step.sendEvent('trigger-quality-control', {
        name: 'video/production.completed',
        data: {
          productId,
          briefId,
          scheduleId,
          platform: payload.platform,
          videoUrl: mockUrls.videoUrl,
          thumbnailUrl: mockUrls.thumbnailUrl,
          hookImageUrl: mockUrls.hookImageUrl,
          brollImageUrls: mockUrls.bRollUrls,
          outroImageUrl: mockUrls.outroImageUrl,
        } satisfies VideoProductionCompletedPayload,
      });

      logger.info(`[VideoProductionAgent][MOCK] Done — brief ${briefId} mock-produced`);
      return { status: 'mock', briefId, ...mockUrls };
    }
    // ── END MOCK MODE ────────────────────────────────────────────────────────────

    // Step 2: Generate voiceover (with caching)
    const voiceoverResult = await step.run('generate-voiceover', async () => {
      const { generateVoiceoverWithTimestamps, voiceoverCacheKey } = await getElevenLabs();
      const cacheKey = voiceoverCacheKey(fullScript, config.influencer.elevenLabsVoiceId);
      const cachedPath = `audio/${briefId}/${cacheKey}.mp3`;

      // Check local cache
      const localCachePath = nodePath.join(process.cwd(), 'public', 'generated', cachedPath);
      if (fs.existsSync(localCachePath)) {
        logger.info('[VideoProductionAgent] Using cached voiceover');
        return { url: `${APP_URL}/api/generated/${cachedPath}`, wordTimestamps: [] as import('@/lib/elevenlabs').WordTimestamp[] };
      }

      logger.info('[VideoProductionAgent] Generating voiceover with ElevenLabs...');
      try {
        const result = await generateVoiceoverWithTimestamps(
          fullScript,
          config.influencer.elevenLabsVoiceId,
          voiceSettings
        );
        const url = await uploadToStorage('audio', cachedPath, result.audio, 'audio/mpeg');
        return { url, wordTimestamps: result.wordTimestamps };
      } catch (err) {
        const msg = (err as Error).message;
        if (msg.includes('quota_exceeded') || msg.includes('401')) {
          logger.warn(`[VideoProductionAgent] ElevenLabs quota exceeded — continuing without voiceover`);
          return { url: '', wordTimestamps: [] as import('@/lib/elevenlabs').WordTimestamp[] };
        }
        throw err;
      }
    });

    // Check whether an influencer URL actually exists on disk (DB may reference a different VPS)
    const findExistingInfluencerUrl = (): string | null => {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
      for (const url of influencerImageUrls) {
        const relativePath = url
          .replace(appUrl, '')
          .replace(/^https?:\/\/localhost:\d+/, '')
          .replace(/^\/api\/generated\//, 'generated/')
          .replace(/^\//, '');
        const localPath = nodePath.join(process.cwd(), 'public', relativePath);
        if (fs.existsSync(localPath)) return url;
      }
      return null;
    };

    // Step 3: Select hook/outro influencer frames from uploaded photos (free — no AI needed)
    const hookImageUrl = await step.run('generate-hook-image', async () => {
      const existing = findExistingInfluencerUrl();
      if (existing) {
        logger.info(`[VideoProductionAgent] Using uploaded influencer photo for hook: ${existing}`);
        return existing;
      }
      logger.warn('[VideoProductionAgent] No influencer photos on disk — using placeholder');
      return `https://placehold.co/576x1024/111111/00C27C?text=Hook+Frame`;
    });

    const bRollUrls = await step.run('generate-broll-images', async () => {
      const { generateAllBRollFrames } = await import('@/lib/replicate');
      logger.info(`[VideoProductionAgent] B-roll: ${productScreenshotUrls.length} product images, ${beforeProblemImageUrls.length} before/problem images`);
      const buffers = await generateAllBRollFrames(engineeredPrompts, productScreenshotUrls, brief.script_beats, beforeProblemImageUrls);
      const uploadedUrls: string[] = [];

      for (let i = 0; i < buffers.length; i++) {
        const buffer = buffers[i];
        if (!buffer) continue;
        const url = await uploadToStorage('images', `images/${briefId}/broll_${i}.webp`, buffer, 'image/webp');
        uploadedUrls.push(url);
      }
      return uploadedUrls;
    });

    // Generate b-roll video clips via Replicate Stable Video Diffusion (ANIMATE_BROLL=true)
    const bRollClipUrls = await step.run('animate-broll', async () => {
      if (process.env.ANIMATE_BROLL !== 'true') return [] as string[];
      const { generateVideoClip, saveClip } = await import('@/lib/i2v');
      logger.info('[VideoProductionAgent] Generating b-roll clips with Replicate SVD...');

      const brollPrompts = (engineeredPrompts.seedance_broll_prompts ?? engineeredPrompts.broll_prompts_final) as Array<{ prompt: string }>;
      const uploadedBRollUrls = bRollUrls as string[];
      const clipPromises = brollPrompts.map((p, i) =>
        generateVideoClip(p.prompt, uploadedBRollUrls[i])
          .then((buf) => {
            if (buf) {
              logger.info(`[VideoProductionAgent] SVD clip ${i + 1}/${brollPrompts.length} done`);
              return saveClip(buf, briefId, i);
            }
            return '';
          })
          .catch((err: Error) => {
            logger.warn(`[VideoProductionAgent] SVD failed for clip ${i}: ${err.message}`);
            return '';
          })
      );

      return Promise.all(clipPromises);
    });

    const outroImageUrl = await step.run('generate-outro-image', async () => {
      const existing = findExistingInfluencerUrl();
      if (existing) {
        logger.info(`[VideoProductionAgent] Using uploaded influencer photo for outro: ${existing}`);
        return existing;
      }
      logger.warn('[VideoProductionAgent] No influencer photos on disk — using placeholder');
      return `https://placehold.co/576x1024/111111/00C27C?text=Outro+Frame`;
    });

    // Step 4: Render video with Remotion (runs locally — no external server needed).
    // Falls back to the hook image if Remotion fails (e.g. first-run browser download).
    const videoUrl = await step.run('render-video', async () => {
      try {
        const { renderShortVideo } = await import('@/lib/remotion/render');
        logger.info('[VideoProductionAgent] Rendering video with Remotion...');

        const renderHookUrl    = toLocalhostUrl(hookImageUrl as string);
        const renderOutroUrl   = toLocalhostUrl(outroImageUrl as string);
        const renderBRollUrls  = (bRollUrls as string[]).map(toLocalhostUrl);
        const renderBRollClips = (bRollClipUrls as string[]).filter(Boolean).map(toLocalhostUrl);
        const renderLogoUrl    = config.video.logoUrl ? toLocalhostUrl(config.video.logoUrl) : undefined;
        const renderMusicUrl   = config.video.backgroundMusicUrl ? toLocalhostUrl(config.video.backgroundMusicUrl) : undefined;

        logger.info(`[VideoProductionAgent] Remotion URLs — hook: ${renderHookUrl}, broll[0]: ${renderBRollUrls[0] ?? 'none'}`);

        // Derive actual voice duration from word timestamps (last word end time)
        const wts = voiceoverResult.wordTimestamps;
        const voiceDuration = wts.length > 0
          ? wts[wts.length - 1]!.end + 0.5  // +0.5s tail silence
          : undefined;
        if (voiceDuration) logger.info(`[VideoProductionAgent] Voice duration: ${voiceDuration.toFixed(1)}s`);

        const { outputPath } = await renderShortVideo(
          {
            brief,
            videoConfig: config.video,
            voiceoverUrl: voiceoverResult.url,
            wordTimestamps: voiceoverResult.wordTimestamps,
            hookImageUrl: renderHookUrl,
            bRollUrls: renderBRollUrls,
            bRollClipUrls: renderBRollClips,
            outroImageUrl: renderOutroUrl,
            logoUrl: renderLogoUrl,
            backgroundMusicUrl: renderMusicUrl,
          },
          `${briefId}.mp4`,
          voiceDuration
        );

        const buffer = fs.readFileSync(outputPath);
        const url = await uploadToStorage('videos', `videos/${briefId}.mp4`, buffer, 'video/mp4');
        fs.unlinkSync(outputPath);
        logger.info(`[VideoProductionAgent] Video rendered and saved: ${url}`);
        return url;
      } catch (err) {
        const errMsg = (err as Error).message;
        const errStack = (err as Error).stack?.split('\n').slice(0, 5).join(' | ') ?? '';
        logger.warn(`[VideoProductionAgent] Remotion render failed — using hook image as fallback: ${errMsg} | ${errStack}`);
        return hookImageUrl as string;
      }
    });

    const uploadedUrls = {
      videoUrl,
      videoUrl_1x1: videoUrl,
      videoUrl_16x9: videoUrl,
      thumbnailUrl: outroImageUrl,
    };

    // Step 7: Update brief status to 'produced'
    await step.run('update-brief', async () => {
      await prisma.contentBrief.update({
        where: { id: briefId },
        data: {
          status: 'produced',
          videoUrl: uploadedUrls.videoUrl,
          videoUrl_1x1: uploadedUrls.videoUrl_1x1,
          videoUrl_16x9: uploadedUrls.videoUrl_16x9,
          thumbnailUrl: uploadedUrls.thumbnailUrl,
          voiceoverUrl: voiceoverResult.url,
        },
      });
    });

    // Step 8: Fire QualityControlAgent
    await step.sendEvent('trigger-quality-control', {
      name: 'video/production.completed',
      data: {
        productId,
        briefId,
        scheduleId,
        platform: payload.platform,
        videoUrl: uploadedUrls.videoUrl as string,
        thumbnailUrl: uploadedUrls.thumbnailUrl as string,
        hookImageUrl: hookImageUrl as string,
        brollImageUrls: bRollUrls as string[],
        outroImageUrl: outroImageUrl as string,
        productName: product.name,
        productNiche: product.niche,
        usingRealProductImages: productScreenshotUrls.length > 0,
      } satisfies VideoProductionCompletedPayload,
    });

    logger.info(`[VideoProductionAgent] Done — brief ${briefId} produced`);
    await step.run('notify-telegram', async () => {
      // notification suppressed
    });
    return { status: 'success', briefId, ...uploadedUrls };
  }
);
