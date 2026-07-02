import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { analyzeReferenceVideo } from '@/lib/video-analysis';
import type { TrendDiscoveredPayload } from '@/types/content';

interface VideoReferenceAnalyzePayload {
  productId: string;
  referenceVideoUrl: string;
  signalIds: string[];
  sources: string[];
}

export const videoAnalysisAgent = inngest.createFunction(
  { id: 'video-analysis-agent', name: 'VideoAnalysisAgent', retries: 1 },
  { event: 'video/reference.analyze' },
  async ({ event, step, logger }) => {
    const { productId, referenceVideoUrl, signalIds, sources } =
      event.data as VideoReferenceAnalyzePayload;

    logger.info(`[VideoAnalysisAgent] Analysing reference: ${referenceVideoUrl}`);

    const styleAnalysis = await step.run('analyse-reference-video', async () => {
      const analysis = await analyzeReferenceVideo(referenceVideoUrl);
      logger.info(`[VideoAnalysisAgent] Style: ${analysis.hook_pattern} hook, ${analysis.scene_count} scenes, ${analysis.energy} energy`);
      return analysis;
    });

    // Store summary on the trend signal so it's auditable
    await step.run('store-style-note', async () => {
      if (!signalIds[0]) return;
      await prisma.trendSignal.update({
        where: { id: signalIds[0] },
        data: {
          rawData: {
            referenceVideoUrl,
            styleAnalysis,
          },
        },
      });
    });

    // Fire ContentBriefAgent with the style analysis attached
    await step.sendEvent('trigger-content-brief', {
      name: 'trend/signals.discovered',
      data: {
        productId,
        signalIds,
        batchSize: 1,
        sources,
        styleAnalysis: styleAnalysis.raw_summary,
        styleFingerprint: styleAnalysis,
      } satisfies TrendDiscoveredPayload,
    });

    logger.info(`[VideoAnalysisAgent] Done — style fingerprint passed to ContentBriefAgent`);
    return { status: 'success', hookPattern: styleAnalysis.hook_pattern, sceneCount: styleAnalysis.scene_count };
  }
);
