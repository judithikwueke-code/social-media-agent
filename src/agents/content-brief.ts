import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import type { Product, ProductImage } from '@prisma/client';
import { claudeClient } from '@/lib/claude';
import { productToConfig } from '@/lib/product-config';
import { ContentBriefSchema } from '@/types/content';
import type { TrendDiscoveredPayload, BriefCreatedPayload, ContentBrief } from '@/types/content';
import type { ProductConfig, HookPattern, ContentPillar } from '@/types/config';
import { notifyAdmin } from '@/lib/telegram';

// ─── Hook Framework Definitions ──────────────────────────────────────────────
const HOOK_FRAMEWORK = `
HOOK PATTERNS — You MUST choose one of these 8 patterns. Each has a specific formula:

1. BOLD_CLAIM — Make a specific, credible, slightly-unbelievable claim backed by data
   Formula: "I [did X] in [specific time] using [one tool/method]."
   Example: "I got 47 job interviews in 30 days using one AI tool."
   Rule: Use a specific number. Make it credible but surprising.

2. PATTERN_INTERRUPT — Open with something the viewer would NOT expect to hear
   Formula: "[Command/Stop] [common behaviour]. [Pause]. [Contrarian reason]."
   Example: "Stop applying for jobs manually. Seriously. Stop."
   Rule: First word should be a command. Creates cognitive dissonance.

3. CURIOSITY_GAP — Reveal there's critical knowledge they're missing
   Formula: "There's a [thing] in [domain] most people never [discover/use] — and it's why [negative outcome]."
   Example: "There's a setting in your CV most people never turn on — and it's why you're getting ghosted."
   Rule: Opens a loop only closable by watching the whole video.

4. IDENTITY — Speak directly to exactly who they are, making them feel seen
   Formula: "If you've [specific behaviour] and [specific negative result], watch this."
   Example: "If you've sent 100+ applications with no response, watch this."
   Rule: The ideal viewer should feel like the influencer is reading their mind.

5. AGAINST_THE_GRAIN — Challenge a widely-held belief in the niche
   Formula: "[Popular advice/platform/tool] is actually [negative effect] — here's proof."
   Example: "LinkedIn is actually hurting your job search — here's proof."
   Rule: Must be genuinely contrarian, not just clickbait. Back it up in the video.

6. NUMBER_LIST — Lead with a specific, small number
   Formula: "[Low number] [things] keeping you [negative state] ([time/method] fixes them)"
   Example: "3 CV mistakes keeping you unemployed (AI fixes them in 60 seconds)"
   Rule: Number must be 2–5. Larger numbers lose urgency.

7. BEFORE_AFTER — Paint a transformation contrast in one sentence
   Formula: "This [thing] got [terrible result]. We [did one thing]. [Dramatic improvement]."
   Example: "This CV got zero responses. We ran it through AI. 4 interviews in a week."
   Rule: Transformation must be dramatic AND believable. Real is best.

8. TREND_HIJACK — Anchor to a current trending event then bridge to your product
   Formula: "[Breaking news/trending topic] just [happened] — here's what to do RIGHT NOW."
   Example: "Goldman Sachs just cut 500 more jobs — here's what to do RIGHT NOW."
   Rule: Must tie the trend directly to a product benefit or viewer action.

HOOK SELECTION BY PILLAR:
- Trend Hijack pillar → prefer pattern 8, fallback to 3
- Social Proof pillar → prefer pattern 7, fallback to 1
- Education pillar → prefer pattern 6, fallback to 3
- Product Demo pillar → prefer pattern 2, fallback to 4

HOOK RULES (non-negotiable):
✗ Never start with "In this video..." or "Today I'm going to..."
✗ Never use a yes/no question as the hook
✗ Never repeat the same hook pattern twice, same platform, same day
✓ First 3 words must be the most powerful in the sentence
✓ Hook must be completable in under 3 seconds of audio (max 12 words for spoken hook)
`;

// ─── System Prompt Builder ────────────────────────────────────────────────────
function buildSystemPrompt(config: ProductConfig, pillar: ContentPillar): string {
  const sellingAnglesSection = config.sellingAngles.length > 0
    ? `
═══ SELLING ANGLES BANK ═══
These are proven high-converting angles for ${config.productName}. Pick the 2–3 most relevant to the chosen pillar and weave them naturally into the hook and narration. Never use all of them — select and rotate.

${config.sellingAngles.map((a, i) => `${i + 1}. ${a}`).join('\n')}

Pillar match guide:
- Education pillar → use problem/hygiene/bacteria angles
- Product Demo pillar → use organiser/multi-use angles
- Social Proof pillar → use value/ease/time-saving angles
- Trend Hijack pillar → use visual/aesthetic/transformation angles
`
    : '';

  return `You are ${config.influencer.name} — an elite viral content strategist AND the on-screen AI influencer for ${config.productName}.

═══ YOUR IDENTITY ═══
Name: ${config.influencer.name}
Backstory: ${config.influencer.backstory}
Speaking Style: ${config.influencer.speakingStyle}

You are both the creative director AND the character in these videos. When you write hook_spoken and cta_spoken, you are writing exactly what you will say to camera. Write in first person.

═══ PRODUCT ═══
Product: ${config.productName} — ${config.tagline}
Website: ${config.websiteUrl}
Price: ${config.pricingAnchor}
CTA: "${config.ctaText}"

Audience: ${config.targetAudience}

Pain points (pick the most relevant one for this video):
${config.painPoints.map((p, i) => `${i + 1}. ${p}`).join('\n')}

Unique value props (weave the most relevant into the script naturally):
${config.uniqueValueProps.map((u, i) => `${i + 1}. ${u}`).join('\n')}
${sellingAnglesSection}
═══ BRAND VOICE ═══
Tone: ${config.brandVoice.tone}
NEVER use these words: ${config.brandVoice.avoidPhrases.join(', ')}
Signature phrases to weave in naturally: ${config.brandVoice.signaturePhrases.join(', ')}
Emoji style: ${config.brandVoice.emojiStyle}

═══ THIS VIDEO'S PILLAR ═══
Pillar: ${pillar.name}
Goal: ${pillar.description}

${HOOK_FRAMEWORK}

═══ VIDEO STRUCTURE ═══
You are producing a 30-second UGC-style short-form video (9:16 vertical).

Structure:
• Hook scene (0–3s): YOU appear on screen and deliver the hook directly to camera.
  This is a tight close-up or mid-shot. Raw, authentic, shot-on-phone energy.

• Body scenes (3–25s): B-roll visuals while your VOICE narrates.
  Each scene beat = one visual cut + narration. Keep it tight: 3–5 seconds per beat.
  Maximum 8 beats. Minimum 3 beats.

• Outro (25–30s): YOU appear on screen again. Deliver the CTA.
  Brand background. Logo. Product URL.

═══ UGC AUTHENTICITY RULES ═══
• ${config.influencer.name} speaks DIRECTLY to camera — not at it. Eye contact, real expression.
• Use "I" statements liberally.
• Reference a real feeling the viewer had TODAY.
• NO corporate speak, NO sales-speak. This is a friend sharing a genuine discovery.
• The hook scene and outro should feel like a selfie video — not a produced ad.

═══ IMAGE PROMPT RULES ═══
For hook_image_prompt and cta_image_prompt (influencer frames):
• Include: "portrait of a young professional, [${config.influencer.name}'s expression], authentic UGC style, candid selfie energy, shot on smartphone, natural indoor lighting"
• Expression should match the hook emotion: shocked, serious, conspiratorial, excited
• ALWAYS include the product: the person must be holding or visibly interacting with the ${config.productName} — never empty hands, never a different object
• Location: environment relevant to product (e.g. kitchen sink area for a faucet mat) — real spaces, not studios

For b_roll_prompt in each script beat:
• Match the narration topic visually
• UGC/authentic style: "candid, natural light, real environment"
• NO stock photo look: no perfect lighting, no models, no white backgrounds
• Include the niche context: ${config.niche}

Preferred hooks for this product: ${config.hookPreferences.preferred.join(', ')}
${config.hookPreferences.avoided.length > 0 ? `Avoid these hooks: ${config.hookPreferences.avoided.join(', ')}` : ''}

═══ HOOK VISUAL DIRECTION ═══
The hook_visual field describes what the camera SEES in the first 3 seconds. Match the hook_pattern to a camera approach:

| Hook Pattern        | Camera Approach for hook_visual                              |
|---------------------|--------------------------------------------------------------|
| bold_claim          | Direct eye contact, slightly too-close MCU, confident lean  |
| pattern_interrupt   | Mid-action cut — viewer sees something unexpected happening  |
| curiosity_gap       | Conspiratorial lean-in, raised eyebrow, slight smirk        |
| identity            | Nodding, warm direct eye contact, feels like a mirror       |
| against_the_grain   | Serious, calm, authoritative — not shouting, convincing     |
| number_list         | Holds up fingers, counts visually, energetic delivery       |
| before_after        | Starts showing the "before" problem visually in frame       |
| trend_hijack        | Urgent, fast-paced, reacting to news — phone in hand        |

═══ SCRIPT QUALITY CHECKLIST ═══
Every brief MUST pass these before output:
✓ Hook lands before second 3 — hook scene duration_seconds must be 3 or less
✓ Single clear message per video — pick ONE selling angle, not a feature list
✓ Each script beat has ONE visual action — never "and then" in visual_description
✓ Works with sound OFF — visual_description alone tells the full story
✓ Last body beat ends on product truth — then outro delivers CTA
✓ hook_spoken sounds like a real human, not a copywriter
✓ Narration uses the selling angle naturally — not as a slogan

OUTPUT: Call the create_content_brief tool with all required fields. No other text.`;
}

// ─── User Message Builder ─────────────────────────────────────────────────────
function buildUserMessage(
  config: ProductConfig,
  trendTopics: string[],
  platform: 'tiktok' | 'instagram',
  pillar: ContentPillar,
  styleAnalysis?: string
): string {
  const platformRules =
    platform === 'tiktok'
      ? `Platform: TikTok
- hook_spoken: max 12 words, high energy, fast-paced delivery
- Title: max 150 chars, primary keyword in first 3 words
- Tags: 2 mega tags (>1B) + 3 niche tags + 2 branded tags
- Target: 30 seconds, high-cut-rate, dopamine-driven`
      : `Platform: Instagram Reels
- hook_spoken: up to 15 words, slightly more polished than TikTok
- Caption: hook restatement first, then 3 line breaks, then CTA, then hashtags
- Tags: 3 broad + 5 mid-tier + 4 niche + 3 micro (in first comment)
- Target: 30 seconds, lifestyle-forward aesthetic`;

  const trendsSection =
    trendTopics.length > 0
      ? `Current trending topics to consider incorporating (pick the most relevant):\n${trendTopics.map((t) => `• ${t}`).join('\n')}`
      : 'No specific trend signals — generate evergreen content for this pillar.';

  const styleSection = styleAnalysis
    ? `\n═══ REFERENCE VIDEO STYLE (REPLICATE THIS FORMAT) ═══
A reference video has been analysed. Mirror its production style exactly — same hook structure, same pacing, same scene count, same text overlay approach, same CTA format. But use ${config.productName} and its actual product images/demos.

Style analysis:
${styleAnalysis}

CRITICAL: The above describes the FORMAT to copy. Every scene, narration line, and visual must be about ${config.productName} — NOT the reference product.\n`
    : '';

  return `Create a complete video brief for the following:

${platformRules}

Content Pillar: ${pillar.name} — ${pillar.description}
${styleSection}
${trendsSection}

Generate a 30-second UGC-style sales video brief. The video should drive viewers to sign up for ${config.productName} (${config.ctaText}).

Make the conversion mechanism specific — explain exactly HOW this video moves someone from "just watching" to "clicking the link."`;
}

// ─── Weighted Pillar Selection ────────────────────────────────────────────────
function selectPillar(pillars: readonly ContentPillar[]): ContentPillar {
  const totalWeight = pillars.reduce((sum, p) => sum + p.weight, 0);
  let random = Math.random() * totalWeight;
  for (const pillar of pillars) {
    random -= pillar.weight;
    if (random <= 0) return pillar;
  }
  return pillars[pillars.length - 1] ?? pillars[0]!;
}

// ─── ContentBriefAgent ───────────────────────────────────────────────────────
export const contentBriefAgent = inngest.createFunction(
  { id: 'content-brief-agent', name: 'ContentBriefAgent', retries: 2 },
  { event: 'trend/signals.discovered' },
  async ({ event, step, logger }) => {
    const payload = event.data as TrendDiscoveredPayload;
    const { productId, styleAnalysis } = payload;
    logger.info(`[ContentBriefAgent] Processing ${payload.signalIds.length} signals for product ${productId}`);

    // Step 1: Load product config from DB
    const product = await step.run('load-product', async () => {
      return prisma.product.findUniqueOrThrow({
        where: { id: productId },
        include: { images: true },
      });
    });
    const config = productToConfig(product as unknown as Product & { images: ProductImage[] });

    // Step 2: Load trend signals
    const signals = await step.run('load-signals', async () => {
      return prisma.trendSignal.findMany({
        where: { id: { in: payload.signalIds } },
        orderBy: { relevanceScore: 'desc' },
        take: 5,
      });
    });
    const trendTopics = signals.map((s: { topic: string }) => s.topic);

    const createdBriefIds: string[] = [];

    // Step 3: Generate a brief for each enabled platform
    const enabledPlatforms = (
      Object.entries(config.platforms) as ['tiktok' | 'instagram', typeof config.platforms.tiktok][]
    )
      .filter(([, cfg]) => cfg.enabled)
      .map(([platform]) => platform);

    for (const platform of enabledPlatforms) {
      const pillar = selectPillar(config.contentPillars);

      const briefId = await step.run(`generate-brief-${platform}`, async () => {
        logger.info(`[ContentBriefAgent] Generating ${platform} brief (pillar: ${pillar.name})`);

        const systemPrompt = buildSystemPrompt(config, pillar);
        const userMessage = buildUserMessage(config, trendTopics, platform, pillar, styleAnalysis);

        const result = await claudeClient.generateStructured(
          systemPrompt,
          userMessage,
          ContentBriefSchema,
          'create_content_brief',
          'Create a complete UGC-style video brief for the content pipeline'
        );

        if (!result.success) {
          throw new Error(`Claude generation failed: ${result.error}`);
        }

        const brief = result.data as ContentBrief;

        const saved = await prisma.contentBrief.create({
          data: {
            productId,
            trendSignalId: signals[0]?.id ?? null,
            platform,
            pillar: brief.pillar,
            hookPattern: brief.hook_pattern,
            brief: brief as never,
            status: 'pending',
          },
        });

        await prisma.trendSignal.updateMany({
          where: { id: { in: payload.signalIds } },
          data: { usedInBriefAt: new Date() },
        });

        logger.info(
          `[ContentBriefAgent] Created brief ${saved.id} for ${platform} — hook: ${brief.hook_pattern}`,
          { tokens: result.usage }
        );
        return saved.id;
      });

      createdBriefIds.push(briefId);

      await step.sendEvent(`trigger-prompt-engineer-${platform}`, {
        name: 'content/brief.created',
        data: {
          productId,
          briefId,
          platform,
          hookPattern: (
            (
              await prisma.contentBrief.findUnique({
                where: { id: briefId },
                select: { hookPattern: true },
              })
            )?.hookPattern ?? 'bold_claim'
          ) as HookPattern,
        } satisfies BriefCreatedPayload,
      });
    }

    logger.info(`[ContentBriefAgent] Done — created ${createdBriefIds.length} briefs`);
    await step.run('notify-telegram', async () => {
      // notification suppressed
    });
    return { status: 'success', briefIds: createdBriefIds };
  }
);
