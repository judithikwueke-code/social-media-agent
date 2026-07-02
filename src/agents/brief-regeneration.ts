import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import nodePath from 'path';
import type { Product, ProductImage } from '@prisma/client';
import { productToConfig } from '@/lib/product-config';
import type { ContentBrief, EngineeredPrompts, VideoProductionCompletedPayload } from '@/types/content';
import { notifyAdmin } from '@/lib/telegram';

async function getElevenLabs() { return import('@/lib/elevenlabs'); }
async function getReplicate() { return import('@/lib/replicate'); }

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
const RENDER_SERVER = 'http://localhost:3001';

async function saveFile(relPath: string, buffer: Buffer): Promise<string> {
  const localPath = nodePath.join(process.cwd(), 'public', 'generated', relPath);
  fs.mkdirSync(nodePath.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buffer);
  return `${APP_URL}/generated/${relPath}`;
}

function assetUrl(briefId: string, name: string) {
  return `${APP_URL}/generated/images/${briefId}/${name}`;
}

export const briefRegenerationAgent = inngest.createFunction(
  { id: 'brief-regeneration-agent', name: 'BriefRegenerationAgent', retries: 1 },
  { event: 'brief/regenerate.requested' },
  async ({ event, step, logger }) => {
    const { briefId, productId, scheduleId, platform, scope } = event.data as {
      briefId: string;
      productId: string;
      scheduleId: string;
      platform: 'tiktok' | 'instagram';
      scope: 'voiceover' | 'images' | 'video' | 'all';
    };

    logger.info(`[BriefRegenerationAgent] ${briefId} scope=${scope}`);

    // 'all' delegates to the full pipeline
    if (scope === 'all') {
      await step.sendEvent('trigger-full-production', {
        name: 'video/production.requested',
        data: { productId, briefId, scheduleId, platform },
      });
      return { status: 'delegated', briefId };
    }

    // Load brief + product config
    const { brief, engineeredPrompts, config, voiceoverUrl: existingVoiceoverUrl, productScreenshotUrls, beforeProblemUrls, influencerImageUrls } =
      await step.run('load-data', async () => {
        const rec = await prisma.contentBrief.findUniqueOrThrow({
          where: { id: briefId },
          include: { product: { include: { images: true } } },
        });

        await prisma.contentBrief.update({ where: { id: briefId }, data: { status: 'producing' } });

        const prod = rec.product as unknown as Product & { images: ProductImage[] };
        const cfg = productToConfig(prod);
        const screenshots = prod.images
          .filter((img) => img.type === 'product_screenshot')
          .map((img) => img.url);
        const beforeProblems = prod.images
          .filter((img) => img.type === 'before_problem')
          .map((img) => img.url);
        const influencerRefs = prod.images
          .filter((img) => img.type === 'influencer_reference')
          .map((img) => img.url);

        return {
          brief: rec.brief as unknown as ContentBrief,
          engineeredPrompts: rec.engineeredPrompts as unknown as EngineeredPrompts,
          config: cfg,
          voiceoverUrl: rec.voiceoverUrl ?? '',
          productScreenshotUrls: screenshots,
          beforeProblemUrls: beforeProblems,
          influencerImageUrls: influencerRefs,
        };
      });

    const fullScript = [
      brief.hook_spoken,
      ...brief.script_beats.map((b) => b.narration),
      brief.cta_spoken,
    ].join(' ');

    // ── Voiceover ─────────────────────────────────────────────────────────────
    let voiceoverUrl = existingVoiceoverUrl;

    if (scope === 'voiceover') {
      voiceoverUrl = await step.run('regenerate-voiceover', async () => {
        if (process.env.MOCK_VIDEO === 'true') return '';

        const { generateVoiceoverWithTimestamps } = await getElevenLabs();
        const voiceSettings = engineeredPrompts.elevenlabs_settings_override ?? config.influencer.voiceSettings;
        const result = await generateVoiceoverWithTimestamps(
          fullScript,
          config.influencer.elevenLabsVoiceId,
          voiceSettings
        );

        const filename = `audio/${briefId}/regen_${Date.now()}.mp3`;
        const url = await saveFile(filename, result.audio);
        await prisma.contentBrief.update({ where: { id: briefId }, data: { voiceoverUrl: url } });
        return url;
      });
    }

    // ── Images ────────────────────────────────────────────────────────────────
    let hookImageUrl = assetUrl(briefId, 'hook.webp');
    let outroImageUrl = assetUrl(briefId, 'outro.webp');
    const brollCount = engineeredPrompts.broll_prompts_final.length;
    let bRollUrls: string[] = Array.from({ length: brollCount }, (_, i) => assetUrl(briefId, `broll_${i}.webp`));

    // Find an influencer photo that exists on disk
    const findInfluencerOnDisk = (): string | null => {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
      for (const url of influencerImageUrls) {
        const rel = url
          .replace(appUrl, '')
          .replace(/^https?:\/\/localhost:\d+/, '')
          .replace(/^\//, '');
        if (fs.existsSync(nodePath.join(process.cwd(), 'public', rel))) return url;
      }
      return null;
    };

    if (scope === 'images') {
      hookImageUrl = await step.run('regenerate-hook', async () => {
        if (process.env.MOCK_VIDEO === 'true') return hookImageUrl;
        return findInfluencerOnDisk() ?? `https://placehold.co/576x1024/111111/00C27C?text=Hook+Frame`;
      });

      bRollUrls = await step.run('regenerate-broll', async () => {
        if (process.env.MOCK_VIDEO === 'true') return bRollUrls;
        const { generateAllBRollFrames } = await getReplicate();
        const buffers = await generateAllBRollFrames(engineeredPrompts, productScreenshotUrls, brief.script_beats, beforeProblemUrls);
        const urls: string[] = [];
        for (let i = 0; i < buffers.length; i++) {
          const buf = buffers[i];
          if (!buf) continue;
          urls.push(await saveFile(`images/${briefId}/broll_${i}.webp`, buf));
        }
        return urls;
      });

      outroImageUrl = await step.run('regenerate-outro', async () => {
        if (process.env.MOCK_VIDEO === 'true') return outroImageUrl;
        return findInfluencerOnDisk() ?? `https://placehold.co/576x1024/111111/00C27C?text=Outro+Frame`;
      });
    }

    // ── Re-render video ───────────────────────────────────────────────────────
    const newVideoUrl = await step.run('render-video', async () => {
      if (process.env.MOCK_VIDEO === 'true') {
        return `https://placehold.co/576x1024/0A0A0A/00C27C?text=Regenerated`;
      }

      try {
        const health = await fetch(`${RENDER_SERVER}/health`);
        if (!health.ok) throw new Error('down');
      } catch {
        logger.warn('[BriefRegenerationAgent] Render server not running — using hook image');
        return hookImageUrl;
      }

      // Detect uploaded video clips on disk for hook, outro, and b-roll slots
      const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv'];

      const findClip = (name: string): string => {
        for (const ext of VIDEO_EXTS) {
          const p = nodePath.join(process.cwd(), 'public', 'generated', 'images', briefId, `${name}.${ext}`);
          if (fs.existsSync(p)) return assetUrl(briefId, `${name}.${ext}`);
        }
        return '';
      };

      const hookClipUrl = findClip('hook') || undefined;
      const outroClipUrl = findClip('outro') || undefined;
      const bRollClipUrls = Array.from({ length: brollCount }, (_, i) => findClip(`broll_${i}`));

      const renderProps = {
        brief,
        videoConfig: config.video,
        voiceoverUrl,
        wordTimestamps: [],
        hookImageUrl,
        hookClipUrl,
        bRollUrls,
        bRollClipUrls,
        outroImageUrl,
        outroClipUrl,
        logoUrl: config.video.logoUrl,
        backgroundMusicUrl: config.video.backgroundMusicUrl,
      };

      const res = await fetch(`${RENDER_SERVER}/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ briefId, props: renderProps }),
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'unknown' })) as { error: string };
        logger.warn(`[BriefRegenerationAgent] Render failed: ${err.error}`);
        return hookImageUrl;
      }

      const { videoUrl } = await res.json() as { videoUrl: string };
      return videoUrl;
    });

    // Save + fire QC
    await step.run('save-and-fire-qc', async () => {
      await prisma.contentBrief.update({
        where: { id: briefId },
        data: {
          status: 'produced',
          videoUrl: newVideoUrl,
          videoUrl_1x1: newVideoUrl,
          videoUrl_16x9: newVideoUrl,
          thumbnailUrl: outroImageUrl,
        },
      });

      await inngest.send({
        name: 'video/production.completed',
        data: {
          productId,
          briefId,
          scheduleId,
          platform,
          videoUrl: newVideoUrl,
          thumbnailUrl: outroImageUrl,
          hookImageUrl,
          brollImageUrls: bRollUrls,
          outroImageUrl,
        } satisfies VideoProductionCompletedPayload,
      });
    });

    logger.info(`[BriefRegenerationAgent] Done — ${briefId} (scope=${scope})`);
    await step.run('notify-telegram', async () => {
      // notification suppressed
    });
    return { status: 'success', briefId, scope };
  }
);
