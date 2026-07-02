import { NextRequest, NextResponse } from 'next/server';
import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { notifyAdmin } from '@/lib/telegram';
import type { TrendDiscoveredPayload } from '@/types/content';

/**
 * POST /api/pipeline/trigger
 *
 * Manually kicks off the full pipeline for a specific product.
 * Creates a synthetic trend signal and fires the event chain.
 *
 * Body (JSON):
 *   { productId: string, topic?: string }
 *
 * Query params (legacy fallback):
 *   ?topic=<custom topic>
 *
 * Env requirements:
 *   MOCK_VIDEO=true   — skip ElevenLabs / Replicate / Remotion
 *   DRY_RUN=true      — skip platform posting
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as Record<string, string>;
  const { searchParams } = new URL(request.url);

  const customTopic = body.topic ?? searchParams.get('topic') ?? undefined;
  const referenceVideoUrl = body.referenceVideoUrl?.trim() || undefined;
  const mockVideo = process.env.MOCK_VIDEO === 'true';
  const dryRun = process.env.DRY_RUN === 'true';

  // Resolve productId — use provided, or fall back to first active product
  let productId: string = body.productId ?? '';

  if (!productId) {
    const firstProduct = await prisma.product.findFirst({
      where: { isActive: true },
      select: { id: true, trendKeywords: true },
      orderBy: { createdAt: 'asc' },
    });

    if (!firstProduct) {
      return NextResponse.json(
        { ok: false, message: 'No active products found. Create a product first at /products/new.' },
        { status: 400 }
      );
    }
    productId = firstProduct.id;
  }

  // Load product for keyword context
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { name: true, trendKeywords: true },
  });

  const keyword = customTopic ?? product.trendKeywords[0] ?? product.name;
  const topic = customTopic ?? `${keyword} — manual trigger`;

  // Save synthetic trend signal linked to product
  const signal = await prisma.trendSignal.create({
    data: {
      productId,
      source: 'manual_trigger',
      keyword,
      topic,
      relevanceScore: 9.0,
      urgency: 'rising',
      rawData: {
        triggered_at: new Date().toISOString(),
        mock_video: mockVideo,
        dry_run: dryRun,
        note: 'Manually triggered from dashboard',
      },
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    },
  });

  // Fire event — if reference video provided, analyse it first; otherwise go straight to ContentBrief
  let inngestStatus = 'sent';
  try {
    if (referenceVideoUrl) {
      await inngest.send({
        name: 'video/reference.analyze',
        data: {
          productId,
          referenceVideoUrl,
          signalIds: [signal.id],
          sources: ['manual_trigger'],
        },
      });
    } else {
      await inngest.send({
        name: 'trend/signals.discovered',
        data: {
          productId,
          signalIds: [signal.id],
          batchSize: 1,
          sources: ['manual_trigger'],
        } satisfies TrendDiscoveredPayload,
      });
    }
  } catch (err) {
    // Inngest dev server not running — log but don't fail the request
    inngestStatus = `warning: ${err instanceof Error ? err.message : String(err)}`;
    console.warn('[pipeline/trigger] inngest.send failed:', inngestStatus);
  }

  // Notify Telegram regardless of inngest status
  const modeTag = mockVideo ? '[MOCK]' : '[LIVE]';
  const inngestOk = inngestStatus === 'sent';
  await notifyAdmin(
    inngestOk
      ? `${modeTag} Pipeline started for ${product.name}\nTopic: ${topic}`
      : `${modeTag} Pipeline trigger attempted for ${product.name} but Inngest is not running.\nStart it: npx inngest-cli@latest dev -u http://localhost:3000/api/inngest`
  );

  return NextResponse.json({
    ok: true,
    message: mockVideo
      ? 'Pipeline triggered in MOCK mode — Claude runs fully, video assets are placeholders'
      : 'Pipeline triggered — all APIs will be called',
    productId,
    productName: product.name,
    signalId: signal.id,
    topic,
    mockVideo,
    dryRun,
    inngestStatus,
    referenceVideoUrl: referenceVideoUrl ?? null,
    note: referenceVideoUrl
      ? 'VideoAnalysisAgent will analyse the reference video first (~1 min), then ContentBriefAgent runs with the style fingerprint'
      : inngestStatus === 'sent'
        ? 'Watch progress in the Inngest dashboard at http://localhost:8288 or check /dashboard'
        : 'Inngest dev server not running — start it with: npx inngest-cli@latest dev -u http://localhost:3000/api/inngest',
  });
}
