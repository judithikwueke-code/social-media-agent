import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { inngest } from '@/inngest/client';

type Params = { params: { id: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const { scope } = await req.json() as { scope: 'voiceover' | 'images' | 'video' | 'all' };

  if (!['voiceover', 'images', 'video', 'all'].includes(scope)) {
    return NextResponse.json({ error: 'Invalid scope' }, { status: 400 });
  }

  const brief = await prisma.contentBrief.findUnique({
    where: { id: params.id },
    include: { schedules: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!brief) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const scheduleId = brief.schedules[0]?.id ?? 'manual-regen';

  await inngest.send({
    name: 'brief/regenerate.requested',
    data: {
      briefId: params.id,
      productId: brief.productId ?? '',
      scheduleId,
      platform: brief.platform as 'tiktok' | 'instagram',
      scope,
    },
  });

  return NextResponse.json({ ok: true, scope });
}
