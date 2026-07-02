import { z } from 'zod';
import type { HookPattern } from './config';

// ─── Script Beat (one visual/audio scene) ────────────────────────────────────
export const SceneBeatSchema = z.object({
  narration: z.string().min(1),
  visual_description: z.string().min(1),
  b_roll_prompt: z.string().min(1),
  duration_seconds: z.number().int().min(1).max(30),
  on_screen_text: z.string().optional(),
});

export type SceneBeat = z.infer<typeof SceneBeatSchema>;

// ─── Content Brief Schema (Claude returns this) ───────────────────────────────
export const ContentBriefSchema = z.object({
  hook_pattern: z.enum([
    'bold_claim',
    'pattern_interrupt',
    'curiosity_gap',
    'identity',
    'against_the_grain',
    'number_list',
    'before_after',
    'trend_hijack',
  ]),

  // Hook scene (0–3s) — influencer face on screen
  hook_spoken: z.string().min(1),
  hook_visual: z.string().min(1),
  hook_image_prompt: z.string().min(1),

  // Body scenes (3–25s) — b-roll + voiceover
  script_beats: z.array(SceneBeatSchema).min(2).max(10),

  // Outro scene (25–30s) — influencer face + CTA
  cta_spoken: z.string().min(1),
  cta_visual: z.string().min(1),
  cta_image_prompt: z.string().min(1),

  // Metadata
  title: z.string().min(1),
  description: z.string().min(1),
  tags: z.array(z.string().min(1)).min(3).max(50),
  thumbnail_text: z.string().min(1),
  thumbnail_prompt: z.string().min(1),
  platform: z.enum(['tiktok', 'instagram']),
  estimated_duration_seconds: z.number().int().min(10).max(120),

  // Sales metadata
  pillar: z.enum(['Education', 'Social Proof', 'Product Demo', 'Trend Hijack']),
  pain_point_addressed: z.string().min(1),
  conversion_mechanism: z.string().min(1),
});

export type ContentBrief = z.infer<typeof ContentBriefSchema>;

// ─── Engineered Prompts Schema (PromptEngineerAgent outputs) ─────────────────
export const EngineeredBRollPromptSchema = z.object({
  scene_index: z.number().int().min(0),
  prompt: z.string().min(1).max(600),
  negative_prompt: z.string().max(300),
  aspect_ratio: z.literal('9:16'),
  num_inference_steps: z.number().int().min(4).max(50),
});

// ─── Seedance Scene Prompt (video-native formula) ─────────────────────────────
export const SeedanceScenePromptSchema = z.object({
  scene_index: z.number().int().min(0),
  prompt: z.string().min(60).max(600),      // SUBJECT→ACTION→ENVIRONMENT→CAMERA→STYLE→CONSTRAINTS
  camera_movement: z.enum([
    'dolly_in', 'dolly_out', 'pan_left', 'pan_right',
    'tilt_up', 'tilt_down', 'orbit', 'crane_up', 'crane_down',
    'static', 'tracking', 'handheld',
  ]),
  camera_speed: z.enum(['slow', 'medium', 'fast']),
  shot_size: z.string(),                    // e.g. "medium_close_up"
  visual_anchor: z.string(),               // e.g. "cinematic", "UGC", "product"
  duration_seconds: z.literal(5),
});

export const EngineeredPromptsSchema = z.object({
  hook_image_prompt_final: z.string().min(1).max(600),
  outro_image_prompt_final: z.string().min(1).max(600),
  broll_prompts_final: z.array(EngineeredBRollPromptSchema).min(1).max(10),
  seedance_broll_prompts: z.array(SeedanceScenePromptSchema).min(1).max(10).optional(),
  thumbnail_prompt_final: z.string().min(1).max(600),
  elevenlabs_settings_override: z.object({
    stability: z.number().min(0).max(1),
    similarity_boost: z.number().min(0).max(1),
    style: z.number().min(0).max(1),
    speaking_rate: z.number().min(0.5).max(2).optional(),
  }).optional(),
  estimated_quality_score: z.number().min(0).max(10),
  prompt_warnings: z.array(z.string()),
});

export type EngineeredBRollPrompt = z.infer<typeof EngineeredBRollPromptSchema>;
export type SeedanceScenePrompt = z.infer<typeof SeedanceScenePromptSchema>;
export type EngineeredPrompts = z.infer<typeof EngineeredPromptsSchema>;

// ─── SEO Metadata Schema ──────────────────────────────────────────────────────
export const SEOMetadataSchema = z.object({
  title_optimised: z.string().min(1).max(150),
  description_optimised: z.string().min(1).max(2200),
  hashtags: z.array(z.string()).max(30),
  first_comment_hashtags: z.array(z.string()).max(15).optional(),
  alt_text: z.string().max(500).optional(),
  thumbnail_alt_text: z.string().max(200).optional(),
  keyword_density_score: z.number().min(0).max(10),
  predicted_reach_score: z.number().min(0).max(10),
});

export type SEOMetadata = z.infer<typeof SEOMetadataSchema>;

// ─── Quality Report Schema ────────────────────────────────────────────────────
export const FrameReviewSchema = z.object({
  face_quality: z.number().min(0).max(10),
  authenticity: z.number().min(0).max(10),
  composition: z.number().min(0).max(10),
  artifact_score: z.number().min(0).max(10),
  blocking_issues: z.array(z.string()),
});

export const BRollFrameReviewSchema = z.object({
  scene_index: z.number().int(),
  relevance: z.number().min(0).max(10),
  quality: z.number().min(0).max(10),
  issues: z.array(z.string()),
});

export const QualityReportSchema = z.object({
  overall_score: z.number().min(0).max(10),
  decision: z.enum(['approved', 'approved_with_warnings', 'rejected']),
  hook_frame: FrameReviewSchema,
  outro_frame: FrameReviewSchema,
  broll_frames: z.array(BRollFrameReviewSchema),
  warnings: z.array(z.string()),
  rejection_reasons: z.array(z.string()),
  failed_asset_indices: z.array(z.number().int()).optional(),
});

export type QualityReport = z.infer<typeof QualityReportSchema>;

// ─── Platform Event Payloads ──────────────────────────────────────────────────
export interface TrendDiscoveredPayload {
  productId: string;
  signalIds: string[];
  batchSize: number;
  sources: string[];
  styleAnalysis?: string;       // Plain-English summary injected into ContentBriefAgent
  styleFingerprint?: Record<string, unknown>; // Full structured analysis for reference
}

export interface BriefCreatedPayload {
  productId: string;
  briefId: string;
  platform: 'tiktok' | 'instagram';
  hookPattern: HookPattern;
}

export interface PromptsEngineeredPayload {
  productId: string;
  briefId: string;
  platform: 'tiktok' | 'instagram';
}

export interface BriefSEOReadyPayload {
  productId: string;
  briefId: string;
  platform: 'tiktok' | 'instagram';
}

export interface VideoProductionRequestedPayload {
  productId: string;
  briefId: string;
  scheduleId: string;
  platform: 'tiktok' | 'instagram';
}

export interface VideoProductionCompletedPayload {
  productId: string;
  briefId: string;
  scheduleId: string;
  platform: 'tiktok' | 'instagram';
  videoUrl: string;
  thumbnailUrl: string;
  hookImageUrl: string;
  brollImageUrls: string[];
  outroImageUrl: string;
  productName?: string;
  productNiche?: string;
  usingRealProductImages?: boolean;
}

export interface PostScheduledPayload {
  productId: string;
  scheduleId: string;
  briefId: string;
  platform: 'tiktok' | 'instagram';
  scheduledFor: string;
}

export interface AnalyticsCollectPayload {
  productId: string;
  scheduleId: string;
  platform: 'tiktok' | 'instagram';
  platformPostId: string;
  windowHours: 24 | 168;
}
