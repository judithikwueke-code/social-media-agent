import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { claudeClient } from '@/lib/claude';
import { productToConfig } from '@/lib/product-config';
import { SEOMetadataSchema } from '@/types/content';
import type { PromptsEngineeredPayload, BriefSEOReadyPayload, ContentBrief, SEOMetadata } from '@/types/content';
import type { ProductConfig } from '@/types/config';

// ─── Platform SEO Rules ───────────────────────────────────────────────────────
const PLATFORM_RULES = {
  tiktok: `
TIKTOK SEO RULES:
- Title: max 150 chars. Primary keyword MUST be in first 3 words.
- Description: max 150 chars (that's what shows before "more"). Hook restatement + CTA + 3 inline hashtags.
- Hashtag count: 5–7 total
- Hashtag mix: 1 mega (>500M views) + 2 ultra-niche (1M–50M) + 2 niche (50M–200M) + 1 branded + 1 trend
- CTA placement: final line only
- Avoid: "link in bio" (penalised), "follow for more" (spammy signal)
- TikTok rewards: hooks in captions, questions that drive comments, emojis (sparingly)`,

  instagram: `
INSTAGRAM REELS SEO RULES:
- Caption: first 125 chars MUST be the hook (visible before "more"). NO hashtags in caption body.
- After hook: 2 line breaks, then 2-3 sentences of value, then 2 line breaks, then CTA.
- Hashtags: place in FIRST COMMENT (algo penalises caption hashtag stuffing since 2023)
- Hashtag count in first comment: 10–15 total
- Hashtag mix: 3 broad (100k–1M) + 5 mid-tier (10k–100k) + 4 niche (1k–10k) + 3 micro (<1k)
- Alt text: write custom alt text describing the video content (accessibility + SEO signal)
- Avoid mega hashtags (#instagood etc) — too competitive, zero reach benefit
- Instagram rewards: saves (strong signal), shares to story, direct message triggers`,
};

// ─── System Prompt ────────────────────────────────────────────────────────────
function buildSEOSystemPrompt(platform: 'tiktok' | 'instagram', config: ProductConfig): string {
  return `You are an expert social media SEO strategist specialising in short-form video discoverability.

Your job: Take a content brief and create platform-optimised metadata that maximises organic reach.

Product: ${config.productName} — ${config.tagline}
Niche: ${config.niche}
Core seed keywords: ${config.seedKeywords.join(', ')}
Core brand tags: ${config.coreTags.join(', ')}
Competitors: ${config.competitors.join(', ')}

${PLATFORM_RULES[platform]}

═══ UNIVERSAL SEO PRINCIPLES ═══
Title formula: [Primary Keyword] + [Specific Outcome] + [Emotional Trigger]
Example: "AI CV Builder — Land Interviews in 7 Days (No Manual Applying)"

Keyword placement:
- Primary keyword: first 3 words of title
- Secondary keyword: first sentence of description
- LSI keywords: woven naturally into description body

Quality signals to optimise for:
- Watch time: first sentence of description should tease the video's payoff
- Saves: include something "save-worthy" (a tip, a statistic, a framework)
- Shares: include something shareable (surprising stat, relatable frustration)
- Comments: include a question or polarising statement

4-Tier hashtag system:
- Tier 1 MEGA: extremely broad, massive volume (use sparingly — highly competitive)
- Tier 2 NICHE: targeted to the exact audience (best for discovery)
- Tier 3 LONG-TAIL: high-intent, lower competition (drives qualified views)
- Tier 4 TREND: time-sensitive, breaking news adjacent (use when relevant)

OUTPUT: Call the optimise_seo tool with all required fields.`;
}

// ─── SEOOptimiserAgent ───────────────────────────────────────────────────────
export const seoOptimiserAgent = inngest.createFunction(
  { id: 'seo-optimiser-agent', name: 'SEOOptimiserAgent', retries: 2 },
  { event: 'content/prompts.engineered' },
  async ({ event, step, logger }) => {
    const payload = event.data as PromptsEngineeredPayload;
    const { productId } = payload;
    logger.info(`[SEOOptimiserAgent] Optimising brief ${payload.briefId} for ${payload.platform}`);

    // Step 1: Load product + brief
    const { brief, config } = await step.run('load-brief', async () => {
      const record = await prisma.contentBrief.findUniqueOrThrow({
        where: { id: payload.briefId },
      });
      const product = await prisma.product.findUniqueOrThrow({
        where: { id: productId },
        include: { images: true },
      });
      return { brief: record, config: productToConfig(product) };
    });

    // Step 2: Generate SEO metadata
    const seoData = await step.run('generate-seo', async () => {
      const rawBrief = brief.brief as unknown as ContentBrief;

      const userMessage = `Optimise SEO metadata for this ${payload.platform} video:

Title (raw): "${rawBrief.title}"
Description (raw): "${rawBrief.description}"
Tags (raw): ${rawBrief.tags.join(', ')}
Hook pattern: ${rawBrief.hook_pattern}
Hook spoken: "${rawBrief.hook_spoken}"
Pillar: ${rawBrief.pillar}
Pain point addressed: ${rawBrief.pain_point_addressed}
CTA: "${rawBrief.cta_spoken}"

Platform: ${payload.platform}

Create fully-optimised metadata following all platform rules. Make every character count.`;

      const result = await claudeClient.generateStructured(
        buildSEOSystemPrompt(payload.platform, config),
        userMessage,
        SEOMetadataSchema,
        'optimise_seo',
        'Create platform-optimised SEO metadata for a short-form video'
      );

      if (!result.success) {
        throw new Error(`SEO Claude call failed: ${result.error}`);
      }

      logger.info(
        `[SEOOptimiserAgent] SEO complete. Reach score: ${result.data.keyword_density_score}/10`,
        { tokens: result.usage }
      );

      return result.data as SEOMetadata;
    });

    // Step 3: Save SEO metadata and update status
    await step.run('save-seo', async () => {
      await prisma.contentBrief.update({
        where: { id: payload.briefId },
        data: {
          seoMetadata: seoData as never,
          seoOptimisedAt: new Date(),
          status: 'seo_ready',
        },
      });
    });

    // Step 4: Fire event to SchedulerAgent
    await step.sendEvent('trigger-scheduler', {
      name: 'content/brief.seo_optimised',
      data: {
        productId,
        briefId: payload.briefId,
        platform: payload.platform,
      } satisfies BriefSEOReadyPayload,
    });

    logger.info(`[SEOOptimiserAgent] Done — brief ${payload.briefId} SEO-ready`);
    return { status: 'success', briefId: payload.briefId };
  }
);
