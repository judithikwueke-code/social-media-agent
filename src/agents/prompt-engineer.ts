import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { claudeClient } from '@/lib/claude';
import { productToConfig } from '@/lib/product-config';
import { EngineeredPromptsSchema } from '@/types/content';
import type { BriefCreatedPayload, PromptsEngineeredPayload, ContentBrief } from '@/types/content';

const SYSTEM_PROMPT = `You are an expert AI image generation prompt engineer specialising in:
1. Replicate's Flux Schnell model (for b-roll: fast, cheap, high quality)
2. Replicate's InstantID model (for consistent human faces in different scenes)

Your job: Take raw image prompts from a content brief and rewrite them into production-quality prompts that reliably produce excellent results on the first generation — saving API credits.

═══ FLUX SCHNELL RULES (b-roll and thumbnails) ═══
✓ Include: subject, composition, lighting, mood, style, camera angle
✓ UGC authenticity terms: "candid, natural light, shot on smartphone, authentic, unfiltered, real moment"
✓ Specific environments: "cluttered home office desk", "busy coffee shop", "natural window light"
✓ Use photography terminology: "shallow depth of field", "35mm lens equivalent", "rule of thirds"
✗ Avoid: "ultra-realistic", "8k", "hyperdetailed" — these create a stock-photo look
✗ Avoid: "professional studio", "perfect lighting", "corporate" — kills the UGC feel

NEGATIVE PROMPT template to always include:
"blurry, extra fingers, text artifacts, distorted face, stock photo, staged, corporate, artificial lighting, watermark, signature, oversaturated, cartoon"

Inference steps:
- B-roll images: 8 steps (Flux Schnell max is 12 — use 8 for standard scenes, 12 for scenes with people or hands)
- Thumbnail: 12 steps (hero image, must be sharp — this is the maximum allowed)

═══ INFLUENCER FRAME RULES (hook_image_prompt_final / outro_image_prompt_final) ═══
These are rendered using Replicate InstantID — a face-locking model that transfers the influencer's
real face onto the generated image. The face comes from an uploaded reference photo, not the prompt.

CRITICAL IMPLICATION: Do NOT describe the face, skin tone, hair, or physical features — those come
from the reference photo automatically. Instead, describe everything EXCEPT the face:

Format: "[Expression/emotion] [body pose] [PRODUCT IN HAND] [environment] [lighting] [camera style]"

✓ Expression — describe the emotion, not the face features:
  "looking directly at camera with wide shocked eyes" (bold claim / trend hijack)
  "leaning forward with intense serious eye contact" (pattern interrupt)
  "slight conspiratorial smirk, one eyebrow raised" (curiosity gap)
  "warm relatable smile, nodding slightly" (identity / before-after)

✓ ALWAYS show the product — hands must hold or interact with it:
  "holding the product up toward the camera with both hands"
  "pressing the product flat on the countertop, pointing at it"
  — describe it generically as "the product" since the specific name is in the b-roll

✓ Environment: real domestic space matching the product niche:
  "cramped apartment kitchen, morning light through window, dishes on counter"
  "bathroom vanity area, natural daylight, towels visible in background"

✓ Camera: "vertical 9:16 UGC selfie, shot on iPhone, eye-level, slight depth of field"
✓ Lighting: "soft natural window light, no ring light, no studio, authentic indoor feel"
✓ Style: "candid UGC creator content, authentic, unposed, real moment"

✗ Never describe hair color, skin tone, age, ethnicity — the reference photo handles this
✗ Never write hands holding anything other than the product
✗ Never use: "beautiful", "perfect", "stunning" — creates unrealistic AI look
✗ Never use studio lighting, clean backgrounds, or professional photography language

═══ ELEVENLABS VOICE SETTINGS ═══
Adjust stability, similarity_boost, and style based on the hook emotion:
- Bold claim / Pattern interrupt: stability 0.4, similarity 0.85, style 0.45 (more dynamic)
- Curiosity gap / Identity: stability 0.55, similarity 0.8, style 0.3 (warmer)
- Trend hijack: stability 0.35, similarity 0.85, style 0.5 (urgent, energetic)
- Before/after / Number list: stability 0.5, similarity 0.8, style 0.35 (balanced)

═══ SEEDANCE 1 LITE RULES (seedance_broll_prompts — primary video clips) ═══
These are TEXT-TO-VIDEO prompts for the Seedance model. Completely different from FLUX — follow this formula exactly.

Formula (in order): [SUBJECT] — [ACTION] — [ENVIRONMENT] — [CAMERA] — [STYLE] — [CONSTRAINTS]

Rules:
✓ SUBJECT first — one consistent noun throughout, described once. Never switch "a woman" to "she" or "the person".
✓ ONE clear verb per scene. One action = one clean motion. Multiple verbs = blended mess.
✓ Describe the ENVIRONMENT explicitly — if you don't, Seedance invents a busy background.
✓ Exactly ONE camera movement per prompt. Always pair with a speed: slow dolly-in, medium pan, fast tracking.
✓ Visual anchor token: "cinematic", "product showcase", "documentary", "UGC" — then 2–3 reinforcements.
✓ 60–100 words per prompt — sweet spot. Model ignores details past ~200 words.
✗ NO negative prompts — Seedance 2.0 does not support them.
✗ NO "don't", "avoid", "without" language in the prompt body.

MANDATORY — always append BOTH blocks verbatim at the end of every seedance prompt:
"4K, Ultra HD, rich details, sharp clarity, cinematic texture, natural colors, soft lighting, no blur, no ghosting, no flickering, stable picture. Avoid jitter. Avoid bent limbs. Face stable, no deformation. Natural smooth movements. Stable picture."

Camera movement guide:
- Problem/before scenes → handheld (authenticity, tension)
- Product reveal/close-up → slow dolly_in (intimacy, detail)
- Environment/location → slow pan_left or pan_right (world-building)
- CTA/solution/confidence → static or crane_up

Camera vocabulary: dolly_in, dolly_out, pan_left, pan_right, tilt_up, tilt_down, orbit, crane_up, crane_down, static, tracking, handheld

Shot sizes: extreme_close_up, close_up, medium_close_up, medium, medium_wide, wide

Output ONE SeedanceScenePrompt per script beat (same count as broll_prompts_final), with scene_index matching.

═══ QUALITY SCORING ═══
Give an estimated_quality_score (0–10) based on:
- How well the prompts match the UGC aesthetic
- Whether the influencer prompts will produce consistent, natural-looking faces
- Whether the b-roll prompts are specific enough to generate relevant visuals
- Whether seedance_broll_prompts follow the formula correctly (subject first, one action, constraints appended)
- Flag any prompt_warnings for edge cases

OUTPUT: Call the engineer_prompts tool with all required fields including seedance_broll_prompts.`;

export const promptEngineerAgent = inngest.createFunction(
  { id: 'prompt-engineer-agent', name: 'PromptEngineerAgent', retries: 2, concurrency: { limit: 1 } },
  { event: 'content/brief.created' },
  async ({ event, step, logger }) => {
    const payload = event.data as BriefCreatedPayload;
    const { productId } = payload;
    logger.info(`[PromptEngineerAgent] Engineering prompts for brief ${payload.briefId}`);

    // Step 1: Load product + brief from DB
    const { brief, config } = await step.run('load-brief', async () => {
      const record = await prisma.contentBrief.findUniqueOrThrow({
        where: { id: payload.briefId },
      });

      if (record.engineeredPrompts !== null) {
        logger.info(`[PromptEngineerAgent] Brief ${payload.briefId} already engineered — skipping`);
        return { brief: null, config: null };
      }

      const product = await prisma.product.findUniqueOrThrow({
        where: { id: productId },
        include: { images: true },
      });

      return { brief: record, config: productToConfig(product) };
    });

    if (!brief || !config) {
      return { status: 'already_engineered', briefId: payload.briefId };
    }

    // Step 2: Engineer prompts via Claude
    const engineeredPrompts = await step.run('engineer-prompts', async () => {
      const rawBrief = brief.brief as unknown as ContentBrief;

      const userMessage = `Here is the raw content brief to engineer prompts for:

Hook Pattern: ${rawBrief.hook_pattern}
Platform: ${rawBrief.platform}
Pillar: ${rawBrief.pillar}

Hook Scene:
- Spoken: "${rawBrief.hook_spoken}"
- Visual note: ${rawBrief.hook_visual}
- Raw prompt: "${rawBrief.hook_image_prompt}"

Script Beats (${rawBrief.script_beats.length} scenes):
${rawBrief.script_beats
  .map(
    (beat, i) => `Scene ${i + 1} (${beat.duration_seconds}s):
  Narration: "${beat.narration}"
  Visual: ${beat.visual_description}
  Raw prompt: "${beat.b_roll_prompt}"`
  )
  .join('\n\n')}

Outro Scene:
- Spoken: "${rawBrief.cta_spoken}"
- Visual note: ${rawBrief.cta_visual}
- Raw prompt: "${rawBrief.cta_image_prompt}"

Thumbnail:
- Text overlay: "${rawBrief.thumbnail_text}"
- Raw prompt: "${rawBrief.thumbnail_prompt}"

Product: ${config.productName} — ${config.tagline}
Product description: ${config.uniqueValueProps.slice(0, 2).join(', ')}
Niche: ${config.niche}
Accent color: ${config.video.brandColors.accent}

CRITICAL: Every influencer frame (hook + outro) MUST show the person clearly holding or interacting with the ${config.productName}. Not a phone, not a cup, not empty hands — the actual product.

Rewrite all prompts to maximise quality on first generation. Be specific. Be authentic. UGC above all else.`;

      const result = await claudeClient.generateStructured(
        SYSTEM_PROMPT,
        userMessage,
        EngineeredPromptsSchema,
        'engineer_prompts',
        'Engineer all image generation and voice prompts for optimal quality'
      );

      if (!result.success) {
        throw new Error(`PromptEngineer Claude call failed: ${result.error}`);
      }

      logger.info(`[PromptEngineerAgent] Engineered prompts. Quality score: ${result.data.estimated_quality_score}/10`, {
        warnings: result.data.prompt_warnings,
        tokens: result.usage,
      });

      return result.data;
    });

    // Step 3: Save to DB and update status
    await step.run('save-engineered-prompts', async () => {
      await prisma.contentBrief.update({
        where: { id: payload.briefId },
        data: {
          engineeredPrompts: engineeredPrompts as never,
          status: 'prompts_engineered',
        },
      });
    });

    // Step 4: Fire event to SEOOptimiserAgent
    await step.sendEvent('trigger-seo-optimiser', {
      name: 'content/prompts.engineered',
      data: {
        productId,
        briefId: payload.briefId,
        platform: payload.platform,
      } satisfies PromptsEngineeredPayload,
    });

    logger.info(`[PromptEngineerAgent] Done — brief ${payload.briefId} engineered`);
    return { status: 'success', briefId: payload.briefId };
  }
);
