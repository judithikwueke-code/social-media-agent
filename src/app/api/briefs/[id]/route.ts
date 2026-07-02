import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

type Params = { params: { id: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const body = await req.json() as { brief?: unknown; engineeredPrompts?: unknown };

  const brief = await prisma.contentBrief.findUnique({ where: { id: params.id } });
  if (!brief) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await prisma.contentBrief.update({
    where: { id: params.id },
    data: {
      ...(body.brief !== undefined ? { brief: body.brief as never } : {}),
      ...(body.engineeredPrompts !== undefined ? { engineeredPrompts: body.engineeredPrompts as never } : {}),
    },
  });

  return NextResponse.json({ ok: true });
}
