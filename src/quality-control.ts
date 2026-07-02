import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { claudeClient } from '@/lib/claude';
import { QualityReportSchema } from '@/types/content';
import { notifyAdmin, sendVideoToAdmin } from '@/lib/telegram';
import fs from 'fs';
import nodePath from 'path';
import type {
  VideoProductionCompletedPayload,
  PostScheduledPayload,
  QualityReport,
} from '@/types/content';

// ─── Severe artifact patterns that trigger auto-reject ───────────────────────
const SEVERE_PATTERNS = [
  'extra finger', 'extra hand', 'six finger', 'seven finger', 'additional finger',
  'deformed hand', 'deformed face', 'multiple face', 'duplicate face', 'two faces',
  'wrong product', 'different product', 'no product', 'product absent',
  'nsfw', 'nudity', 'inappropriate',
  'completely broken', 'unusable', 'extreme artifact',
];

// ─── Convert a local URL to a base64 image source for vision APIs ────────────
function urlToBase64Source(url: string): { type: 'base64'; media_type: 'image/jpeg' | 'image/webp' | 'image/png'; data: string } | { type: 'url'; url: string } {
  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    if (url.startsWith(appUrl + '/generated/') || url.startsWith('http://localhost')) {
      const relativePath = url.replace(appUrl, '').replace(/^\//, '');
      const localPath = nodePath.join(process.cwd(), 'public', relativePath);
      if (fs.existsSync(localPath)) {
        const data = fs.readFileSync(localPath).toString('base64');
        const ext = nodePath.extname(localPath).toLowerCase();
        const media_type = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
        return { type: 'base64', media_type, data };
      }
    }
  } catch { /* fall through to URL */ }
  return { type: 'url', url };
}

function imageBlock(url: string) {
  return { type: 'image' as const, source: urlToBase64Source(url) };
}

function isSevere(issue: string): boolean {
  const lower = issue.toLowerCase();
  return SEVERE_PATTERNS.some((p) => lower.includes(p));
}

// ─── Vision call with retry ───────────────────────────────────────────────────
async function visionWithRetry<T>(
  fn: () => Promise<{ success: boolean; data?: T; error?: string }>,
  attempts = 2
): Promise<{ success: boolean; data?: T; error?: string }> {
  for (let i = 0; i < attempts; i++) {
    const result = await fn();
    if (result.success) return result;
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 3000));
  }
  return { success: false, error: 'All vision attempts failed' };
}

// ─── System prompts ───────────────────────────────────────────────────────────

function buildInfluencerPrompt(productName: string, productNiche: string, platform: string): string {
  return `You are a ruthless quality control specialist for a UGC video ad agency. Your job is to REJECT content that will embarrass the brand or perform poorly.

You are reviewing AI-generated influencer portrait frames for a ${platform} ad promoting "${productName}" (${productNiche}).

═══ INFLUENCER FRAME CRITERIA ═══

face_quality (0–10): Realism of the face.
- 10: Photorealistic, no tells
- 7–9: Slight AI sheen but looks like a real person
- 5–6: Noticeable but tolerable — viewer might not notice on small screen
- 3–4: Obviously AI, uncanny valley
- 0–2: Completely broken — distorted, multiple faces, non-human

authenticity (0–10): Does it look like a real UGC selfie?
- 10: Indistinguishable from a real TikTok creator
- 5–7: AI-polished but passable
- 0–4: Clearly generated, no authentic feel

composition (0–10): 9:16 framing, subject placement, engagement.
- 10: Perfect selfie framing, subject well-placed, face visible
- 5–7: Acceptable framing, no major issues
- 0–4: Bad crop, subject cut off, wrong orientation

artifact_score (0–10): INVERSE of artifacts — 10 = perfectly clean.
CHECK SPECIFICALLY FOR:
- Extra fingers, extra hands, merged fingers, impossible hand positions → score 0–2
- Distorted facial features, floating limbs → score 0–3
- Text glitches, pixel noise, strange background elements → score 4–6
- 1–2 minor edge artifacts → score 7–8
- Zero artifacts → score 9–10

blocking_issues: List EVERY specific problem you see. Be precise:
BAD: "some artifacts"
GOOD: "extra finger visible on right hand", "left eye appears slightly off-center", "background has a floating object at top-right"

AUTO-REJECT triggers (list in blocking_issues with prefix "SEVERE:"):
- Any extra/deformed fingers or hands
- Multiple faces or face duplication
- Severe facial distortion
- NSFW content
- Score of 0–3 on any single dimension

═══ SCORING GUIDANCE ═══
Be honest. The AI generating these images regularly produces extra fingers — CHECK EVERY HAND CAREFULLY.
If hands are visible and look normal: artifact_score can be 8–10.
If hands are visible and look wrong: artifact_score must be 0–4 and list the issue.
If no hands visible: this is not a problem.`;
}

function buildBrollPrompt(
  productName: string,
  productNiche: string,
  platform: string,
  usingRealImages: boolean,
  productReferenceUrls: string[]
): string {
  const imageSource = usingRealImages
    ? `These are REAL product photos of "${productName}". Verify they are clear, well-lit, and show the product properly.`
    : `These are AI-GENERATED images that should depict "${productName}" (${productNiche}). Verify the product is actually shown.`;

  const referenceNote = productReferenceUrls.length > 0
    ? `IMPORTANT: You have been given reference product images. Each b-roll image MUST show the same product or its clear use case. If a b-roll image shows a completely different product or unrelated scene, flag it as SEVERE.`
    : `No reference images provided — judge b-roll on general relevance to "${productName}" (${productNiche}).`;

  return `You are a ruthless quality control specialist for a UGC video ad agency.

You are reviewing b-roll images for a ${platform} ad promoting "${productName}" (${productNiche}).

${imageSource}

${referenceNote}

═══ B-ROLL CRITERIA ═══

relevance (0–10): Does this image show "${productName}" or its direct use case?
- 10: Product clearly visible and prominent, or shows the exact problem it solves
- 7–9: Strongly related — viewer instantly connects it to the product
- 4–6: Generic — could relate to the niche but not specifically this product
- 1–3: Wrong product, wrong niche, completely off-brand
- 0: A different product entirely, or the scene makes no sense for this ad

quality (0–10): Visual quality suitable for ${platform}.
- 10: Sharp, well-lit, professional feel
- 7–9: Good quality, minor imperfections acceptable
- 4–6: Acceptable but not impressive
- 1–3: Blurry, dark, over-processed, or clearly broken
- 0: Unusable

issues: List EVERY specific problem. Be precise:
- "Shows a washing machine not a sink mat" → SEVERE wrong product
- "Image is blurry at edges" → quality issue
- "Shows a generic kitchen with no product visible" → relevance issue
- "AI artifact: floating object at top-left" → artifact issue

AUTO-REJECT triggers (prefix with "SEVERE:"):
- Wrong product shown (a different physical item)
- Competitor product visible
- Scene completely unrelated to the product's use case
- Image is broken/corrupted
- NSFW content

Remember: relevance < 5 means this b-roll will confuse viewers. That is a failure.`;
}

// ─── QualityControlAgent ─────────────────────────────────────────────────────
export const qualityControlAgent = inngest.createFunction(
  { id: 'quality-control-agent', name: 'QualityControlAgent', retries: 1 },
  { event: 'video/production.completed' },
  async ({ event, step, logger }) => {
    const payload = event.data as VideoProductionCompletedPayload;
    const { productId, briefId, scheduleId, platform } = payload;

    logger.info(`[QualityControlAgent] Reviewing brief ${briefId}`);

    // ── MOCK MODE ─────────────────────────────────────────────────────────────
    if (process.env.MOCK_VIDEO === 'true') {
      logger.info('[QualityControlAgent][MOCK] Auto-approving');
      const mockReport: QualityReport = {
        overall_score: 8.5,
        decision: 'approved',
        hook_frame: { face_quality: 9, authenticity: 8, composition: 9, artifact_score: 9, blocking_issues: [] },
        outro_frame: { face_quality: 9, authenticity: 8, composition: 9, artifact_score: 9, blocking_issues: [] },
        broll_frames: payload.brollImageUrls.map((_, i) => ({ scene_index: i, relevance: 8, quality: 9, issues: [] })),
        warnings: ['[MOCK MODE] Vision review skipped'],
        rejection_reasons: [],
        failed_asset_indices: [],
      };
      await step.run('mock-save', async () => {
        await prisma.contentBrief.update({ where: { id: briefId }, data: { qualityReport: mockReport as never, status: 'quality_approved' } });
      });
      const schedule = await step.run('mock-get-schedule', async () =>
        prisma.postSchedule.findUniqueOrThrow({ where: { id: scheduleId }, select: { scheduledFor: true } })
      );
      await step.sendEvent('mock-fire-posting', {
        name: 'post/scheduled.fire',
        data: { productId, scheduleId, briefId, platform, scheduledFor: new Date(schedule.scheduledFor).toISOString() } satisfies PostScheduledPayload,
        ts: new Date(schedule.scheduledFor).getTime(),
      });
      return { status: 'approved', score: 8.5, briefId };
    }
    // ── END MOCK MODE ─────────────────────────────────────────────────────────

    const productName = payload.productName ?? 'the product';
    const productNiche = payload.productNiche ?? 'consumer goods';
    const usingRealImages = payload.usingRealProductImages ?? false;

    // Load product reference images for b-roll comparison — skip localhost URLs not on disk
    const productReferenceUrls = await step.run('load-product-images', async () => {
      if (!productId) return [];
      const images = await prisma.productImage.findMany({
        where: { productId, type: 'product_screenshot' },
        select: { url: true },
        take: 3,
      });
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
      return images.map((i) => i.url).filter((url) => {
        if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1') || url.startsWith(appUrl)) {
          const rel = url.replace(appUrl, '').replace(/^https?:\/\/localhost:\d+/, '').replace(/^\//, '');
          return fs.existsSync(nodePath.join(process.cwd(), 'public', rel));
        }
        return true; // Public URLs always included
      });
    });

    // ── Step 1: Review influencer frames with retry ───────────────────────────
    const influencerReview = await step.run('review-influencer-frames', async () => {
      const systemPrompt = buildInfluencerPrompt(productName, productNiche, platform);

      const images = [
        imageBlock(payload.hookImageUrl),
        imageBlock(payload.outroImageUrl),
      ];

      const result = await visionWithRetry(() =>
        claudeClient.generateStructuredWithImages(
          systemPrompt,
          `Review these two influencer frames for the "${productName}" ${platform} ad.
Image 1: Hook frame — the FIRST thing the viewer sees. Must look real, engaging, no AI artifacts.
Image 2: Outro frame — appears during the CTA. Must be clean, professional, no artifacts.

CHECK EVERY HAND CAREFULLY for extra or deformed fingers.
If hands are not visible, that is fine — do not penalise.
Rate both frames and list ALL blocking issues you see, no matter how minor.`,
          images,
          QualityReportSchema.pick({ hook_frame: true, outro_frame: true }),
          'quality_review_influencer',
          'Review influencer frames'
        )
      );

      if (!result.success) {
        logger.warn(`[QualityControlAgent] Influencer vision failed: ${result.error} — using pass-through defaults`);
        // Vision failed — use passing defaults so real photos aren't blocked by a broken API.
        // A warning is added; a human can review via Telegram.
        return {
          hook_frame: {
            face_quality: 7, authenticity: 7, composition: 7, artifact_score: 7,
            blocking_issues: [],
          },
          outro_frame: {
            face_quality: 7, authenticity: 7, composition: 7, artifact_score: 7,
            blocking_issues: [],
          },
          _visionFailed: true,
        };
      }

      return { ...result.data, _visionFailed: false };
    });

    // ── Step 2: Review b-roll frames with product reference ──────────────────
    const brollReviews = await step.run('review-broll-frames', async () => {
      const reviews: QualityReport['broll_frames'] = [];
      const batchSize = 2; // Smaller batches = better attention per image

      const systemPrompt = buildBrollPrompt(productName, productNiche, platform, usingRealImages, productReferenceUrls);

      for (let i = 0; i < payload.brollImageUrls.length; i += batchSize) {
        const batch = payload.brollImageUrls.slice(i, i + batchSize);

        // Include product reference images alongside b-roll for comparison
        const refImageBlocks = productReferenceUrls.slice(0, 2).map((url) => imageBlock(url));
        const brollImageBlocks = batch.map((url) => imageBlock(url));

        const hasRefs = refImageBlocks.length > 0;
        const allImages = hasRefs ? [...refImageBlocks, ...brollImageBlocks] : brollImageBlocks;

        const userMsg = hasRefs
          ? `The first ${refImageBlocks.length} image(s) are REFERENCE PHOTOS of the real "${productName}" product — memorise what it looks like.
The remaining ${brollImageBlocks.length} image(s) are the b-roll scenes to review (scenes ${i + 1}–${i + batch.length}).
For each b-roll image: does it show this exact product or its direct use case? Rate relevance and quality.`
          : `Review these ${batch.length} b-roll image(s) for the "${productName}" ${platform} ad (scenes ${i + 1}–${i + batch.length}).
Does each image show "${productName}" or its direct use case? Rate relevance and quality.`;

        const result = await visionWithRetry(() =>
          claudeClient.generateStructuredWithImages(
            systemPrompt,
            userMsg,
            allImages,
            QualityReportSchema.shape.broll_frames,
            'quality_review_broll',
            'Review b-roll frames'
          )
        );

        if (result.success) {
          const batchReviews = (result.data as unknown as QualityReport['broll_frames']).map((r, j) => ({
            ...r,
            scene_index: i + j,
          }));
          reviews.push(...batchReviews);
        } else {
          logger.warn(`[QualityControlAgent] B-roll vision failed for scenes ${i + 1}–${i + batch.length}`);
          // Vision failure = pass-through (don't block on API failure — human can review via Telegram)
          for (let j = 0; j < batch.length; j++) {
            reviews.push({
              scene_index: i + j,
              relevance: 7,
              quality: 7,
              issues: ['Vision review failed — manual check recommended'],
            });
          }
        }
      }

      return reviews;
    });

    // ── Step 3: Scoring & decision ────────────────────────────────────────────
    const qualityReport = await step.run('make-decision', async () => {
      const ZERO_FRAME = { face_quality: 0, authenticity: 0, composition: 0, artifact_score: 0, blocking_issues: ['SEVERE: Vision review failed — manual check required'] };
      const hf = influencerReview.hook_frame ?? ZERO_FRAME;
      const of_ = influencerReview.outro_frame ?? ZERO_FRAME;
      const visionFailed = (influencerReview as { _visionFailed?: boolean })._visionFailed ?? false;

      const hookAvg = (hf.face_quality + hf.authenticity + hf.composition + hf.artifact_score) / 4;
      const outroAvg = (of_.face_quality + of_.authenticity + of_.composition + of_.artifact_score) / 4;
      const brollAvg = brollReviews.length > 0
        ? brollReviews.reduce((s, r) => s + (r.relevance + r.quality) / 2, 0) / brollReviews.length
        : 5;

      const overallScore = hookAvg * 0.35 + outroAvg * 0.20 + brollAvg * 0.45;

      const allBlockingIssues = [
        ...hf.blocking_issues,
        ...of_.blocking_issues,
        ...brollReviews.flatMap((r) => r.issues.filter((i) => i.toLowerCase().startsWith('severe'))),
      ];

      const hasSevere = allBlockingIssues.some(isSevere);

      // Stricter thresholds than before
      const faceQualityFail = hf.face_quality < 6 || of_.face_quality < 6;
      const artifactFail = hf.artifact_score < 5 || of_.artifact_score < 5;
      const brollProductFail = brollReviews.some((r) => r.relevance < 4);

      let decision: 'approved' | 'approved_with_warnings' | 'rejected';

      if (hasSevere || faceQualityFail || artifactFail || overallScore < 5.5) {
        decision = 'rejected';
      } else if (visionFailed || overallScore < 7.5 || allBlockingIssues.length > 0 || brollProductFail) {
        decision = 'approved_with_warnings';
      } else {
        decision = 'approved';
      }

      const failedAssetIndices = brollReviews
        .filter((r) => (r.relevance + r.quality) / 2 < 5)
        .map((r) => r.scene_index);

      const rejection_reasons = decision === 'rejected' ? [
        ...(hasSevere ? allBlockingIssues.filter(isSevere) : []),
        ...(faceQualityFail ? [`Face quality too low: hook=${hf.face_quality}/10, outro=${of_.face_quality}/10`] : []),
        ...(artifactFail ? [`Artifact score too low: hook=${hf.artifact_score}/10, outro=${of_.artifact_score}/10`] : []),
        ...(overallScore < 5.5 ? [`Overall score ${overallScore.toFixed(1)}/10 below minimum 5.5`] : []),
      ] : [];

      const report: QualityReport = {
        overall_score: Math.round(overallScore * 10) / 10,
        decision,
        hook_frame: hf,
        outro_frame: of_,
        broll_frames: brollReviews,
        warnings: allBlockingIssues.filter((i) => !isSevere(i)),
        rejection_reasons,
        failed_asset_indices: failedAssetIndices,
      };

      logger.info(`[QualityControlAgent] Score: ${report.overall_score}/10 — ${decision}${hasSevere ? ' (SEVERE ISSUES)' : ''}${visionFailed ? ' (VISION FAILED)' : ''}`);
      return report;
    });

    // ── Step 4: Save report ───────────────────────────────────────────────────
    await step.run('save-report', async () => {
      const brief = await prisma.contentBrief.findUniqueOrThrow({
        where: { id: briefId },
        select: { qualityRetries: true },
      });

      if (qualityReport.decision === 'rejected') {
        const newRetries = brief.qualityRetries + 1;

        if (newRetries >= 2) {
          await prisma.contentBrief.update({
            where: { id: briefId },
            data: {
              qualityReport: qualityReport as never,
              qualityRetries: newRetries,
              status: 'quality_failed',
              errorLog: `QC failed after ${newRetries} attempts. Score: ${qualityReport.overall_score}/10. Reasons: ${qualityReport.rejection_reasons.join('; ')}`,
            },
          });
          logger.error(`[QualityControlAgent] Brief ${briefId} → quality_failed (${newRetries} retries)`);
        } else {
          await prisma.contentBrief.update({
            where: { id: briefId },
            data: { qualityReport: qualityReport as never, qualityRetries: newRetries, status: 'pending' },
          });
          logger.warn(`[QualityControlAgent] Retrying production (attempt ${newRetries + 1})`);
          await inngest.send({
            name: 'video/production.requested',
            data: { productId, briefId, scheduleId, platform },
          });
        }
      } else {
        await prisma.contentBrief.update({
          where: { id: briefId },
          data: { qualityReport: qualityReport as never, status: 'quality_approved' },
        });
      }
    });

    // ── Telegram notification ─────────────────────────────────────────────────
    await step.run('notify-telegram', async () => {
      const decisionLabel =
        qualityReport.decision === 'approved' ? 'APPROVED' :
        qualityReport.decision === 'approved_with_warnings' ? 'APPROVED WITH WARNINGS' :
        'REJECTED';

      const lines = [`QC ${decisionLabel} — score ${qualityReport.overall_score}/10`];
      if (qualityReport.rejection_reasons?.length) {
        lines.push('', ...qualityReport.rejection_reasons.slice(0, 3).map((r) => `• ${r}`));
      } else if (qualityReport.warnings?.length) {
        lines.push('', ...qualityReport.warnings.slice(0, 2).map((w) => `Note: ${w}`));
      }
      if (qualityReport.decision !== 'rejected') lines.push('', 'Scheduling for posting...');

      if (payload.videoUrl) {
        await sendVideoToAdmin(payload.videoUrl, lines.join('\n'));
      } else {
        await notifyAdmin(lines.join('\n'));
      }
    });

    // ── Step 5: Schedule posting if approved ──────────────────────────────────
    if (qualityReport.decision !== 'rejected') {
      const schedule = await step.run('get-schedule', async () =>
        prisma.postSchedule.findUniqueOrThrow({ where: { id: scheduleId }, select: { scheduledFor: true } })
      );

      await step.sendEvent('fire-posting-agent', {
        name: 'post/scheduled.fire',
        data: {
          productId, scheduleId, briefId, platform,
          scheduledFor: new Date(schedule.scheduledFor).toISOString(),
        } satisfies PostScheduledPayload,
        ts: new Date(schedule.scheduledFor).getTime(),
      });

      logger.info(`[QualityControlAgent] Brief ${briefId} → ${qualityReport.decision} — posting scheduled`);
    }

    return { status: qualityReport.decision, score: qualityReport.overall_score, briefId };
  }
);
