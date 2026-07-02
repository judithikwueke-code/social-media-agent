import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

type Params = { params: { id: string } };

// ─── GET /api/products/[id] ───────────────────────────────
export async function GET(_req: NextRequest, { params }: Params) {
  const product = await prisma.product.findUnique({
    where: { id: params.id },
    include: { images: true },
  });
  if (!product) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(product);
}

// ─── PATCH /api/products/[id] ─────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  const body = (await req.json()) as Record<string, unknown>;
  const product = await prisma.product.update({
    where: { id: params.id },
    data: body as Parameters<typeof prisma.product.update>[0]['data'],
    include: { images: true },
  });
  return NextResponse.json(product);
}

// ─── DELETE /api/products/[id] ────────────────────────────
export async function DELETE(_req: NextRequest, { params }: Params) {
  await prisma.product.update({
    where: { id: params.id },
    data: { isActive: false },
  });
  return NextResponse.json({ ok: true });
}
