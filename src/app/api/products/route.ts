import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// ─── GET /api/products ────────────────────────────────────
export async function GET() {
  const products = await prisma.product.findMany({
    orderBy: { createdAt: 'desc' },
    include: { images: true },
    where: { isActive: true },
  });
  return NextResponse.json(products);
}

// ─── POST /api/products ───────────────────────────────────
export async function POST(req: NextRequest) {
  const body = (await req.json()) as Record<string, unknown>;

  // Validate required fields
  const required = [
    'name', 'tagline', 'websiteUrl', 'niche', 'category',
    'targetAudience', 'ctaText', 'pricingAnchor',
    'influencerName', 'influencerBackstory', 'influencerSpeakingStyle',
    'influencerVoiceId', 'brandTone',
  ];
  for (const field of required) {
    if (!body[field]) {
      return NextResponse.json({ error: `Missing required field: ${field}` }, { status: 400 });
    }
  }

  const product = await prisma.product.create({
    data: {
      name: body.name as string,
      tagline: body.tagline as string,
      websiteUrl: body.websiteUrl as string,
      niche: body.niche as string,
      category: body.category as string,

      targetAudience: body.targetAudience as string,
      painPoints: (body.painPoints as string[]) ?? [],
      uniqueValueProps: (body.uniqueValueProps as string[]) ?? [],
      ctaText: body.ctaText as string,
      pricingAnchor: body.pricingAnchor as string,

      influencerName: body.influencerName as string,
      influencerBackstory: body.influencerBackstory as string,
      influencerSpeakingStyle: body.influencerSpeakingStyle as string,
      influencerReferenceImageUrl: (body.influencerReferenceImageUrl as string) ?? null,
      influencerVoiceId: body.influencerVoiceId as string,
      influencerVoiceSettings: (body.influencerVoiceSettings as object) ?? {
        stability: 0.5,
        similarity_boost: 0.8,
        style: 0.3,
      },

      brandTone: body.brandTone as string,
      avoidPhrases: (body.avoidPhrases as string[]) ?? [],
      signaturePhrases: (body.signaturePhrases as string[]) ?? [],
      emojiStyle: (body.emojiStyle as string) ?? 'minimal',

      contentPillars: (body.contentPillars as object) ?? [
        { name: 'Education',     weight: 0.35, description: 'How the market actually works' },
        { name: 'Social Proof',  weight: 0.25, description: 'Real results and transformations' },
        { name: 'Product Demo',  weight: 0.20, description: 'Show the product solving the pain live' },
        { name: 'Trend Hijack',  weight: 0.20, description: 'React to news and trends' },
      ],
      hookPreferences: (body.hookPreferences as object) ?? {
        preferred: ['bold_claim', 'before_after', 'number_list', 'trend_hijack'],
        avoided: [],
      },

      videoConfig: (body.videoConfig as object) ?? {
        targetDurationSeconds: 30,
        aspectRatio: '9:16',
        brandColors: { primary: '#0A0A0A', accent: '#00C27C', text: '#FFFFFF' },
        fontDisplay: 'Syne',
        overlayStyle: 'minimal-dark',
        captionStyle: {
          position: 'bottom-20',
          highlightCurrentWord: true,
          highlightColor: '#00C27C',
          maxWordsPerLine: 6,
        },
      },
      logoUrl: (body.logoUrl as string) ?? null,
      backgroundMusicUrl: (body.backgroundMusicUrl as string) ?? null,

      tiktokEnabled: (body.tiktokEnabled as boolean) ?? true,
      tiktokHandle: (body.tiktokHandle as string) ?? null,
      tiktokTimezone: (body.tiktokTimezone as string) ?? 'Europe/London',
      tiktokPeakSlots: (body.tiktokPeakSlots as string[]) ?? ['07:00', '12:00', '19:00', '21:00'],
      instagramEnabled: (body.instagramEnabled as boolean) ?? true,
      instagramHandle: (body.instagramHandle as string) ?? null,
      instagramTimezone: (body.instagramTimezone as string) ?? 'Europe/London',
      instagramPeakSlots: (body.instagramPeakSlots as string[]) ?? ['08:00', '12:00', '17:00', '20:00'],

      trendKeywords: (body.trendKeywords as string[]) ?? [],
      trendRegion: (body.trendRegion as string) ?? 'GB',
      subredditSources: (body.subredditSources as string[]) ?? [],
      competitors: (body.competitors as string[]) ?? [],
      coreTags: (body.coreTags as string[]) ?? [],
      seedKeywords: (body.seedKeywords as string[]) ?? [],

      maxVideosPerDay: (body.maxVideosPerDay as number) ?? 6,
      maxElevenLabsCharsPerDay: (body.maxElevenLabsCharsPerDay as number) ?? 5000,
    },
    include: { images: true },
  });

  return NextResponse.json(product, { status: 201 });
}
