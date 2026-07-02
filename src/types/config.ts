// ─── Hook Pattern Types ───────────────────────────────────────────────────────
export type HookPattern =
  | 'bold_claim'
  | 'pattern_interrupt'
  | 'curiosity_gap'
  | 'identity'
  | 'against_the_grain'
  | 'number_list'
  | 'before_after'
  | 'trend_hijack';

export type EmojiStyle = 'minimal' | 'moderate' | 'heavy';

// ─── Platform Config ──────────────────────────────────────────────────────────
export interface PlatformConfig {
  readonly enabled: boolean;
  readonly accountHandle: string;
  readonly postingTimezone: string;
  readonly peakSlots: readonly string[];
}

// ─── Influencer Persona ──────────────────────────────────────────────────────
export interface InfluencerPersona {
  /** The persona's name — used in scripts: "Jordan explains..." */
  readonly name: string;
  /** One-paragraph backstory injected into Claude's system prompt */
  readonly backstory: string;
  /** Speaking style descriptor: "direct, warm, slightly sarcastic" */
  readonly speakingStyle: string;
  /** URL of the reference face photo (Supabase Storage or /assets/) */
  readonly referenceImageUrl: string;
  /** ElevenLabs voice ID for this persona */
  readonly elevenLabsVoiceId: string;
  readonly voiceSettings: {
    readonly stability: number;
    readonly similarity_boost: number;
    readonly style: number;
    readonly speaking_rate?: number;
  };
}

// ─── Content Pillar ───────────────────────────────────────────────────────────
export interface ContentPillar {
  readonly name: 'Education' | 'Social Proof' | 'Product Demo' | 'Trend Hijack';
  /** 0–1 weight for weighted-random pillar selection */
  readonly weight: number;
  readonly description: string;
}

// ─── Video Production Config ──────────────────────────────────────────────────
export interface VideoProductionConfig {
  readonly targetDurationSeconds: number;
  readonly aspectRatio: '9:16';
  readonly brandColors: {
    readonly primary: string;
    readonly accent: string;
    readonly text: string;
  };
  readonly fontDisplay: string;
  readonly overlayStyle: 'minimal-dark' | 'minimal-light' | 'bold';
  readonly captionStyle: {
    readonly position: 'bottom-20' | 'bottom-10' | 'center';
    readonly highlightCurrentWord: boolean;
    readonly highlightColor: string;
    readonly maxWordsPerLine: number;
  };
  readonly logoUrl: string;
  readonly backgroundMusicUrl?: string;
}

// ─── Main ProductConfig ───────────────────────────────────────────────────────
export interface ProductConfig {
  // Identity
  readonly productName: string;
  readonly tagline: string;
  readonly websiteUrl: string;
  readonly niche: string;
  readonly category: string;

  // Audience + Sales Angles
  readonly targetAudience: string;
  readonly painPoints: readonly string[];
  readonly uniqueValueProps: readonly string[];
  readonly sellingAngles: readonly string[];
  readonly ctaText: string;
  readonly pricingAnchor: string;

  // AI Influencer
  readonly influencer: InfluencerPersona;

  // Brand Voice
  readonly brandVoice: {
    readonly tone: string;
    readonly avoidPhrases: readonly string[];
    readonly signaturePhrases: readonly string[];
    readonly emojiStyle: EmojiStyle;
  };

  // Content Strategy
  readonly contentPillars: readonly ContentPillar[];
  readonly hookPreferences: {
    readonly preferred: readonly HookPattern[];
    readonly avoided: readonly HookPattern[];
  };

  // Video
  readonly video: VideoProductionConfig;

  // Platforms
  readonly platforms: {
    readonly tiktok: PlatformConfig;
    readonly instagram: PlatformConfig;
  };

  // Trend Scouting
  readonly trendKeywords: readonly string[];
  readonly trendRegion: string;
  readonly subredditSources: readonly string[];
  readonly competitors: readonly string[];
  readonly coreTags: readonly string[];
  readonly seedKeywords: readonly string[];

  // Cost guardrails
  readonly maxVideosPerDay?: number;
  readonly maxElevenLabsCharsPerDay?: number;
}
