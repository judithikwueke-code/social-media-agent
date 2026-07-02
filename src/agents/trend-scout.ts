import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import type { TrendDiscoveredPayload } from '@/types/content';
import { notifyAdmin } from '@/lib/telegram';
import axios from 'axios';

// ─── Types ───────────────────────────────────────────────────────────────────
interface RedditPost {
  title: string;
  score: number;
  num_comments: number;
  url: string;
  created_utc: number;
  subreddit: string;
}

interface TrendSignalInput {
  source: string;
  keyword: string;
  topic: string;
  relevanceScore: number;
  urgency: 'breaking' | 'rising' | 'normal';
  rawData: Record<string, unknown>;
  expiresAt: Date;
}

// ─── Reddit Trend Fetcher ─────────────────────────────────────────────────────
async function fetchRedditTrends(
  subredditSources: string[],
  trendKeywords: string[],
  niche: string,
): Promise<TrendSignalInput[]> {
  const signals: TrendSignalInput[] = [];
  const oneDayAgo = Math.floor(Date.now() / 1000) - 86400;

  const redditId = process.env.REDDIT_CLIENT_ID;
  const redditSecret = process.env.REDDIT_CLIENT_SECRET;
  const userAgent = process.env.REDDIT_USER_AGENT ?? 'ContentPipeline/1.0';

  if (!redditId || !redditSecret) {
    console.warn('[TrendScout] Reddit credentials not set — skipping Reddit trends');
    return signals;
  }

  const tokenResponse = await axios.post(
    'https://www.reddit.com/api/v1/access_token',
    'grant_type=client_credentials',
    {
      auth: { username: redditId, password: redditSecret },
      headers: {
        'User-Agent': userAgent,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    }
  );
  const accessToken = tokenResponse.data.access_token as string;

  for (const subreddit of subredditSources) {
    try {
      const subName = subreddit.replace('r/', '');
      const response = await axios.get(
        `https://oauth.reddit.com/r/${subName}/hot?limit=25`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'User-Agent': userAgent,
          },
        }
      );

      const posts: RedditPost[] = (
        response.data.data.children as Array<{ data: RedditPost }>
      ).map((child) => child.data);

      const recentHighScorePosts = posts.filter(
        (post) => post.score > 100 && post.created_utc > oneDayAgo
      );

      for (const post of recentHighScorePosts) {
        const titleLower = post.title.toLowerCase();
        const isRelevant = trendKeywords.some((kw) =>
          titleLower.includes(kw.toLowerCase())
        );
        const relevanceScore = isRelevant
          ? Math.min(10, (post.score / 100) * 0.6 + 4)
          : Math.min(6, post.score / 500);

        if (relevanceScore < 2) continue;

        signals.push({
          source: 'reddit',
          keyword:
            trendKeywords.find((kw) => titleLower.includes(kw.toLowerCase())) ?? niche,
          topic: post.title,
          relevanceScore,
          urgency: post.score > 1000 ? 'rising' : 'normal',
          rawData: {
            subreddit: post.subreddit,
            score: post.score,
            num_comments: post.num_comments,
            url: post.url,
          },
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
        });
      }
    } catch (err) {
      console.error(`[TrendScout] Reddit fetch failed for ${subreddit}:`, err);
    }
  }

  return signals;
}

// ─── SerpAPI Google Trends Fetcher ───────────────────────────────────────────
async function fetchGoogleTrends(
  productId: string,
  trendKeywords: string[],
  trendRegion: string,
): Promise<TrendSignalInput[]> {
  const signals: TrendSignalInput[] = [];
  const serpApiKey = process.env.SERPAPI_KEY;
  if (!serpApiKey) {
    console.warn('[TrendScout] SERPAPI_KEY not set — skipping Google Trends');
    return signals;
  }

  // Cache per product: skip if we have Google Trends data from last 8h
  const recentGoogleTrend = await prisma.trendSignal.findFirst({
    where: {
      productId,
      source: 'google_trends',
      createdAt: { gte: new Date(Date.now() - 8 * 60 * 60 * 1000) },
    },
  });
  if (recentGoogleTrend) {
    console.info('[TrendScout] Using cached Google Trends (< 8h old) — skipping SerpAPI');
    return signals;
  }

  try {
    const keywords = trendKeywords.slice(0, 5).join(',');
    const response = await axios.get('https://serpapi.com/search', {
      params: {
        engine: 'google_trends',
        q: keywords,
        geo: trendRegion,
        api_key: serpApiKey,
        data_type: 'RELATED_QUERIES',
      },
    });

    const relatedQueries = response.data.related_queries as Record<
      string,
      {
        rising?: Array<{ query: string; value: string }>;
        top?: Array<{ query: string; value: string }>;
      }
    > | undefined;

    if (relatedQueries) {
      for (const [keyword, data] of Object.entries(relatedQueries)) {
        for (const item of (data.rising ?? []).slice(0, 3)) {
          signals.push({
            source: 'google_trends',
            keyword,
            topic: item.query,
            relevanceScore: 8,
            urgency: 'rising',
            rawData: { value: item.value, type: 'rising_query' },
            expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
          });
        }
      }
    }
  } catch (err) {
    console.error('[TrendScout] SerpAPI fetch failed:', err);
  }

  return signals;
}

// ─── Deduplication ───────────────────────────────────────────────────────────
async function deduplicateSignals(
  productId: string,
  signals: TrendSignalInput[],
): Promise<TrendSignalInput[]> {
  const recentTopics = await prisma.trendSignal.findMany({
    where: {
      productId,
      createdAt: { gte: new Date(Date.now() - 12 * 60 * 60 * 1000) },
    },
    select: { topic: true },
  });
  const recentTopicSet = new Set(
    recentTopics.map((t: { topic: string }) => t.topic.toLowerCase())
  );
  return signals.filter((s) => !recentTopicSet.has(s.topic.toLowerCase()));
}

// ─── TrendScoutAgent (cron — runs for ALL active products) ───────────────────
export const trendScoutAgent = inngest.createFunction(
  {
    id: 'trend-scout-agent',
    name: 'TrendScoutAgent',
    concurrency: { limit: 1 },
  },
  { cron: '0 */2 * * *' },
  async ({ step, logger }) => {
    logger.info('[TrendScoutAgent] Cron — fanning out to all active products');

    const products = await step.run('load-products', async () => {
      return prisma.product.findMany({
        where: { isActive: true },
        select: { id: true },
      });
    });

    if (products.length === 0) {
      logger.info('[TrendScoutAgent] No active products — nothing to do');
      return { status: 'no_products' };
    }

    // Fan-out: fire a per-product scouting event for each active product
    await step.sendEvent(
      'fan-out-to-products',
      products.map((p: { id: string }) => ({
        name: 'trend/scout.requested' as const,
        data: { productId: p.id },
      }))
    );

    logger.info(`[TrendScoutAgent] Fanned out to ${products.length} products`);
    return { status: 'fanned_out', count: products.length };
  }
);

// ─── TrendScoutPerProductAgent (event-driven — one product at a time) ────────
export const trendScoutPerProductAgent = inngest.createFunction(
  {
    id: 'trend-scout-per-product',
    name: 'TrendScoutPerProductAgent',
    concurrency: { limit: 3 },
  },
  { event: 'trend/scout.requested' },
  async ({ event, step, logger }) => {
    const { productId } = event.data as { productId: string };
    logger.info(`[TrendScoutPerProduct] Scouting trends for product ${productId}`);

    // Load product config
    const product = await step.run('load-product', async () => {
      return prisma.product.findUniqueOrThrow({
        where: { id: productId },
        select: {
          id: true,
          name: true,
          niche: true,
          trendKeywords: true,
          seedKeywords: true,
          trendRegion: true,
          subredditSources: true,
          maxVideosPerDay: true,
        },
      });
    });

    const redditSignals = await step.run('fetch-reddit-trends', async () => {
      const signals = await fetchRedditTrends(
        product.subredditSources,
        product.trendKeywords,
        product.niche,
      );
      logger.info(`[TrendScoutPerProduct] Reddit: found ${signals.length} signals`);
      return signals;
    });

    const googleSignals = await step.run('fetch-google-trends', async () => {
      const signals = await fetchGoogleTrends(
        productId,
        product.trendKeywords,
        product.trendRegion,
      );
      logger.info(`[TrendScoutPerProduct] Google Trends: found ${signals.length} signals`);
      return signals;
    });

    const savedIds = await step.run('save-and-trigger', async () => {
      type SerializedSignal = Omit<TrendSignalInput, 'expiresAt'> & { expiresAt: Date | string };
      const allSignals = [...redditSignals, ...googleSignals] as SerializedSignal[];
      let unique = await deduplicateSignals(
        productId,
        allSignals.map((s) => ({ ...s, expiresAt: new Date(s.expiresAt) }))
      );

      // ── Synthetic fallback ────────────────────────────────────────────────────
      // No external signals found — generate one from the product's own keywords
      // so the pipeline keeps running autonomously even without Reddit/SerpAPI.
      if (unique.length === 0) {
        logger.info('[TrendScoutPerProduct] No external signals — checking fallback');

        // Skip if daily video quota already reached
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const todayCount = await prisma.contentBrief.count({
          where: {
            productId,
            status: { in: ['producing', 'produced', 'quality_approved', 'posted'] },
            createdAt: { gte: startOfToday },
          },
        });

        if (todayCount >= (product.maxVideosPerDay ?? 6)) {
          logger.info(`[TrendScoutPerProduct] Daily limit reached (${todayCount}) — skipping fallback`);
          // notification suppressed
          return [];
        }

        // Rotate through keywords by hour for variety
        const allKeywords = [...product.trendKeywords, ...product.seedKeywords].filter(Boolean);
        if (allKeywords.length > 0) {
          const keyword = allKeywords[new Date().getHours() % allKeywords.length] as string;
          const topic = `${keyword} — evergreen content`;

          logger.info(`[TrendScoutPerProduct] Using synthetic fallback topic: "${topic}"`);

          const created = await prisma.trendSignal.create({
            data: {
              productId,
              source: 'synthetic_fallback',
              keyword,
              topic,
              relevanceScore: 6.0,
              urgency: 'normal',
              rawData: { note: 'Auto-generated — no external trend signals available' },
              expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            },
          });

          return [created.id];
        }

        // No keywords at all — alert and stop
        // notification suppressed
        return [];
      }
      // ── End synthetic fallback ────────────────────────────────────────────────

      await prisma.trendSignal.createMany({
        data: unique.map((s) => ({
          productId,
          source: s.source,
          keyword: s.keyword,
          topic: s.topic,
          relevanceScore: s.relevanceScore,
          urgency: s.urgency,
          rawData: s.rawData as never,
          expiresAt: s.expiresAt,
        })),
        skipDuplicates: true,
      });

      const savedSignals = await prisma.trendSignal.findMany({
        where: {
          productId,
          topic: { in: unique.map((s) => s.topic) },
          createdAt: { gte: new Date(Date.now() - 60 * 1000) },
        },
        select: { id: true },
      });

      logger.info(`[TrendScoutPerProduct] Saved ${savedSignals.length} new trend signals`);
      return savedSignals.map((s: { id: string }) => s.id);
    });

    if (savedIds.length === 0) {
      return { status: 'no_new_trends', productId };
    }

    await step.sendEvent('trigger-content-brief', {
      name: 'trend/signals.discovered',
      data: {
        productId,
        signalIds: savedIds,
        batchSize: savedIds.length,
        sources: ['reddit', 'google_trends'],
      } satisfies TrendDiscoveredPayload,
    });

    logger.info(`[TrendScoutPerProduct] Done — triggered ContentBriefAgent with ${savedIds.length} signals`);
    await step.run('notify-telegram', async () => {
      // notification suppressed
    });
    return { status: 'success', productId, signalsFound: savedIds.length };
  }
);
