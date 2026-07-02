import type { Product, ProductImage } from '@prisma/client';
import type { ProductConfig, EmojiStyle, HookPattern, ContentPillar } from '@/types/config';

/**
 * Converts a Prisma Product row (with its images) into the ProductConfig shape
 * that all agents and dashboard components expect. This is the bridge between
 * the DB-backed product model and the existing pipeline logic.
 */
export function productToConfig(
  product: Product & { images: ProductImage[] },
): ProductConfig {
  const logo = product.images.find((i) => i.type === 'logo');
  const influencerRefs = product.images.filter((i) => i.type === 'influencer_reference');
  // Pick a random reference photo each call — gives pose variety while keeping face consistent
  const influencerRef = influencerRefs.length > 0
    ? influencerRefs[Math.floor(Math.random() * influencerRefs.length)]
    : undefined;

  // videoConfig is stored as a Json blob — cast it
  const vc = product.videoConfig as {
    targetDurationSeconds: number;
    aspectRatio: '9:16';
    brandColors: { primary: string; accent: string; text: string };
    fontDisplay: string;
    overlayStyle: 'minimal-dark' | 'minimal-light' | 'bold';
    captionStyle: {
      position: 'bottom-20' | 'bottom-10' | 'center';
      highlightCurrentWord: boolean;
      highlightColor: string;
      maxWordsPerLine: number;
    };
  };

  const voiceSettings = product.influencerVoiceSettings as {
    stability: number;
    similarity_boost: number;
    style: number;
    speaking_rate?: number;
  };

  return {
    productName: product.name,
    tagline: product.tagline,
    websiteUrl: product.websiteUrl,
    niche: product.niche,
    category: product.category,

    targetAudience: product.targetAudience,
    painPoints: product.painPoints,
    uniqueValueProps: product.uniqueValueProps,
    sellingAngles: (product as unknown as { sellingAngles?: string[] }).sellingAngles ?? [],
    ctaText: product.ctaText,
    pricingAnchor: product.pricingAnchor,

    influencer: {
      name: product.influencerName,
      backstory: product.influencerBackstory,
      speakingStyle: product.influencerSpeakingStyle,
      referenceImageUrl:
        influencerRef?.url ?? product.influencerReferenceImageUrl ?? '',
      elevenLabsVoiceId: product.influencerVoiceId,
      voiceSettings,
    },

    brandVoice: {
      tone: product.brandTone,
      avoidPhrases: product.avoidPhrases,
      signaturePhrases: product.signaturePhrases,
      emojiStyle: product.emojiStyle as EmojiStyle,
    },

    contentPillars: product.contentPillars as unknown as ContentPillar[],
    hookPreferences: product.hookPreferences as {
      preferred: HookPattern[];
      avoided: HookPattern[];
    },

    video: {
      ...vc,
      logoUrl: logo?.url ?? product.logoUrl ?? '',
      backgroundMusicUrl: product.backgroundMusicUrl ?? undefined,
    },

    platforms: {
      tiktok: {
        enabled: product.tiktokEnabled,
        accountHandle: product.tiktokHandle ?? '',
        postingTimezone: product.tiktokTimezone,
        peakSlots: product.tiktokPeakSlots,
      },
      instagram: {
        enabled: product.instagramEnabled,
        accountHandle: product.instagramHandle ?? '',
        postingTimezone: product.instagramTimezone,
        peakSlots: product.instagramPeakSlots,
      },
    },

    trendKeywords: product.trendKeywords,
    trendRegion: product.trendRegion,
    subredditSources: product.subredditSources,
    competitors: product.competitors,
    coreTags: product.coreTags,
    seedKeywords: product.seedKeywords,

    maxVideosPerDay: product.maxVideosPerDay,
    maxElevenLabsCharsPerDay: product.maxElevenLabsCharsPerDay,
  };
}

/** Default ProductConfig used when no product is found (never shown in UI — safety net). */
export const EMPTY_CONFIG_FALLBACK = {
  productName: 'Unknown Product',
  tagline: '',
  websiteUrl: '',
  niche: '',
  category: '',
  targetAudience: '',
  painPoints: [],
  uniqueValueProps: [],
  ctaText: '',
  pricingAnchor: '',
} as const;
