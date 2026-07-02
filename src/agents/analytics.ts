import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { claudeClient } from '@/lib/claude';
import { fetchTikTokVideoMetrics } from '@/lib/platforms/tiktok';
import { fetchInstagramVideoMetrics } from '@/lib/platforms/instagram';
import { getISOWeek, getYear } from 'date-fns';
import type { AnalyticsCollectPayload } from '@/types/content';
import { z } from 'zod';

// ─── Strategy Insights Schema ─────────────────────────────────────────────────

const StrategyInsightsSchema = z.object({
  top_hooks: z.array(z.string()).min(1).max(8),
  top_pillars: z.array(z.string()).min(1).max(4),
  best_tiktok_slots: z.array(z.string()),
  best_ig_slots: z.array(z.string()),
  narrative: z.string().min(50).max(1000),
  adjustments: z.object({
    increase_pillar: z.string().optional(),
    decrease_pillar: z.string().optional(),
    recommended_hook_patterns: z.array(z.string()),
    posting_frequency_change: z.enum(['increase', 'decrease', 'maintain']),
    content_angle_notes: z.string().max(500),
  }),
});

// ─── AnalyticsAgent ───────────────────────────────────────────────────────────
export const analyticsAgent = inngest.createFunction(
  { id: 'analytics-agent', name: 'AnalyticsAgent', retries: 2 },
  { event: 'analytics/collect.scheduled' },
  async ({ event, step, logger }) => {
    const payload = event.data as AnalyticsCollectPayload;
    const { productId, scheduleId, platform, platformPostId, windowHours } = payload;

    logger.info(
      `[AnalyticsAgent] Collecting ${windowHours}h metrics for ${platform} post ${platformPostId}`
    );

    // Step 1: Fetch metrics from platform API
    const metrics = await step.run('fetch-platform-metrics', async () => {
      const token = await prisma.platformToken.findFirst({
        where: { platform, isActive: true },
        orderBy: { lastUsedAt: 'desc' },
      });

      if (!token) {
        logger.warn(`[AnalyticsAgent] No active ${platform} token — using zero metrics`);
        return {
          views: 0, likes: 0, comments: 0, shares: 0, saves: 0, reach: 0, impressions: 0,
        };
      }

      if (platform === 'tiktok') {
        const m = await fetchTikTokVideoMetrics(token.accessToken, platformPostId);
        return {
          views: m.views,
          likes: m.likes,
          comments: m.comments,
          shares: m.shares,
          saves: 0,
          reach: 0,
          impressions: 0,
        };
      } else {
        const m = await fetchInstagramVideoMetrics(token.accessToken, platformPostId);
        return {
          views: m.views,
          likes: m.likes,
          comments: m.comments,
          shares: m.shares,
          saves: m.saves,
          reach: m.reach,
          impressions: m.impressions,
        };
      }
    });

    // Step 2: Calculate engagement rate + save to DB
    const savedAnalytics = await step.run('save-analytics', async () => {
      const engagementRate =
        metrics.views > 0
          ? ((metrics.likes + metrics.comments + metrics.shares + metrics.saves) / metrics.views) * 100
          : 0;

      return prisma.postAnalytics.create({
        data: {
          scheduleId,
          platform,
          platformPostId,
          windowHours,
          views: BigInt(metrics.views),
          likes: BigInt(metrics.likes),
          comments: BigInt(metrics.comments),
          shares: BigInt(metrics.shares),
          saves: BigInt(metrics.saves),
          reach: BigInt(metrics.reach),
          impressions: BigInt(metrics.impressions),
          engagementRate,
        },
      });
    });

    logger.info(
      `[AnalyticsAgent] Saved ${windowHours}h analytics — ${metrics.views} views, ${savedAnalytics.engagementRate.toFixed(2)}% engagement`
    );

    // Step 3: After 7-day window, update strategy memory
    if (windowHours === 168) {
      await step.run('update-strategy-memory', async () => {
        await updateStrategyMemory(productId, logger);
      });
    }

    return {
      status: 'collected',
      scheduleId,
      platform,
      windowHours,
      views: metrics.views,
      engagementRate: Number(savedAnalytics.engagementRate.toFixed(2)),
    };
  }
);

// ─── Strategy Memory Update ───────────────────────────────────────────────────

async function updateStrategyMemory(
  productId: string,
  logger: { info: (msg: string) => void; warn: (msg: string) => void }
) {
  const now = new Date();
  const weekKey = `${getYear(now)}-W${String(getISOWeek(now)).padStart(2, '0')}`;

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const analytics = await prisma.postAnalytics.findMany({
    where: {
      fetchedAt: { gte: sevenDaysAgo },
      windowHours: { in: [24, 168] },
      schedule: { productId },
    },
    include: {
      schedule: {
        include: { brief: true },
      },
    },
    orderBy: { engagementRate: 'desc' },
  });

  if (analytics.length === 0) {
    logger.warn('[AnalyticsAgent] No analytics data for strategy update — skipping');
    return;
  }

  // Aggregate by hook pattern
  const hookEngagement: Record<string, number[]> = {};
  const pillarEngagement: Record<string, number[]> = {};
  const tiktokSlotEngagement: Record<string, number[]> = {};
  const igSlotEngagement: Record<string, number[]> = {};

  for (const a of analytics) {
    const brief = a.schedule.brief.brief as { pillar?: string } | null;
    const hookPattern = a.schedule.brief.hookPattern;
    const pillar = brief?.pillar ?? 'unknown';
    const slot = a.schedule.slot ?? '';
    const engRate = a.engagementRate;

    // Hook patterns
    if (hookPattern) {
      hookEngagement[hookPattern] ??= [];
      hookEngagement[hookPattern].push(engRate);
    }

    // Pillars
    pillarEngagement[pillar] ??= [];
    pillarEngagement[pillar].push(engRate);

    // Platform slots
    if (a.platform === 'tiktok' && slot) {
      tiktokSlotEngagement[slot] ??= [];
      tiktokSlotEngagement[slot].push(engRate);
    } else if (a.platform === 'instagram' && slot) {
      igSlotEngagement[slot] ??= [];
      igSlotEngagement[slot].push(engRate);
    }
  }

  const topHooks = rankByAvgEngagement(hookEngagement).slice(0, 4);
  const topPillars = rankByAvgEngagement(pillarEngagement).slice(0, 3);
  const bestTikTokSlots = rankByAvgEngagement(tiktokSlotEngagement).slice(0, 3);
  const bestIgSlots = rankByAvgEngagement(igSlotEngagement).slice(0, 3);

  const avgEngagementRate =
    analytics.reduce((sum: number, a: { engagementRate: number }) => sum + a.engagementRate, 0) / analytics.length;

  const avgViewsTikTok = avgViews(analytics.filter((a: { platform: string }) => a.platform === 'tiktok'));
  const avgViewsInstagram = avgViews(analytics.filter((a: { platform: string }) => a.platform === 'instagram'));

  // Generate Claude narrative + adjustments
  const insightResult = await claudeClient.generateStructured(
    `You are a social media strategy analyst. Your job is to review weekly performance data and generate
actionable insights for an AI-driven content pipeline.

The pipeline produces UGC-style short-form sales videos for a product.
Your insights will directly influence what content gets created next week.`,
    `Weekly performance summary for ${weekKey}:

Total posts analysed: ${analytics.length}
Average engagement rate: ${avgEngagementRate.toFixed(2)}%
Average TikTok views: ${Math.round(avgViewsTikTok)}
Average Instagram views: ${Math.round(avgViewsInstagram)}

Top-performing hook patterns (by avg engagement): ${topHooks.join(', ')}
Top-performing content pillars: ${topPillars.join(', ')}
Best TikTok posting slots: ${bestTikTokSlots.join(', ')}
Best Instagram posting slots: ${bestIgSlots.join(', ')}

Hook pattern engagement breakdown:
${formatEngagementMap(hookEngagement)}

Pillar engagement breakdown:
${formatEngagementMap(pillarEngagement)}

Analyse this data and provide:
1. A brief narrative (2-3 sentences) explaining what worked and why
2. Concrete adjustments for next week (which pillars to increase/decrease, hook patterns to prioritise)
3. Any content angle notes based on performance patterns`,
    StrategyInsightsSchema,
    'strategy_insights',
    'Generate weekly strategy insights from performance data'
  );

  const adjustments = insightResult.success
    ? {
        increase_pillar: insightResult.data.adjustments.increase_pillar,
        decrease_pillar: insightResult.data.adjustments.decrease_pillar,
        recommended_hook_patterns: insightResult.data.adjustments.recommended_hook_patterns,
        posting_frequency_change: insightResult.data.adjustments.posting_frequency_change,
        content_angle_notes: insightResult.data.adjustments.content_angle_notes,
      }
    : {};

  const narrative = insightResult.success
    ? insightResult.data.narrative
    : `Week ${weekKey}: ${analytics.length} posts analysed. Avg engagement: ${avgEngagementRate.toFixed(2)}%. Top hooks: ${topHooks.join(', ')}.`;

  // Upsert strategy memory for this product + week
  await prisma.strategyMemory.upsert({
    where: { productId_weekKey: { productId, weekKey } },
    create: {
      productId,
      weekKey,
      topHooks,
      topPillars,
      bestTiktokSlots: bestTikTokSlots,
      bestIgSlots: bestIgSlots,
      avgEngagementRate,
      avgViewsTikTok,
      avgViewsInstagram,
      totalVideosPosted: analytics.length,
      insights: narrative,
      adjustments,
    },
    update: {
      topHooks,
      topPillars,
      bestTiktokSlots: bestTikTokSlots,
      bestIgSlots: bestIgSlots,
      avgEngagementRate,
      avgViewsTikTok,
      avgViewsInstagram,
      totalVideosPosted: analytics.length,
      insights: narrative,
      adjustments,
    },
  });

  logger.info(`[AnalyticsAgent] Strategy memory updated for ${weekKey}`);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function rankByAvgEngagement(map: Record<string, number[]>): string[] {
  return Object.entries(map)
    .map(([key, values]) => ({
      key,
      avg: values.reduce((s, v) => s + v, 0) / values.length,
    }))
    .sort((a, b) => b.avg - a.avg)
    .map((e) => e.key);
}

function avgViews(analytics: Array<{ views: bigint }>): number {
  if (analytics.length === 0) return 0;
  return analytics.reduce((sum, a) => sum + Number(a.views), 0) / analytics.length;
}

function formatEngagementMap(map: Record<string, number[]>): string {
  return Object.entries(map)
    .map(([key, vals]) => {
      const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
      return `  ${key}: ${avg.toFixed(2)}% avg (${vals.length} posts)`;
    })
    .join('\n');
}
