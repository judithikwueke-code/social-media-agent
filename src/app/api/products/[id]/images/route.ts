import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

type Params = { params: { id: string } };

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

// ─── POST /api/products/[id]/images ──────────────────────
// Accepts multipart/form-data: { file: File, type: string, label?: string }
// Saves locally to public/generated/products/ (no Supabase needed)
export async function POST(req: NextRequest, { params }: Params) {
  const productId = params.id;

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const type = (formData.get('type') as string | null) ?? 'product_screenshot';
  const label = formData.get('label') as string | null;

  if (!file) return NextResponse.json({ error: 'file is required' }, { status: 400 });

  const validTypes = ['logo', 'influencer_reference', 'product_screenshot', 'brand_asset', 'before_problem'];
  if (!validTypes.includes(type)) {
    return NextResponse.json({ error: `type must be one of: ${validTypes.join(', ')}` }, { status: 400 });
  }

  const ext = file.name.split('.').pop() ?? 'jpg';
  const filename = `${productId}_${type}_${Date.now()}.${ext}`;
  const localDir = path.join(process.cwd(), 'public', 'generated', 'products');
  fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, filename), Buffer.from(await file.arrayBuffer()));

  const publicUrl = `${APP_URL}/api/generated/products/${filename}`;

  const image = await prisma.productImage.create({
    data: { productId, type, url: publicUrl, label: label ?? undefined },
  });

  if (type === 'logo') {
    await prisma.product.update({ where: { id: productId }, data: { logoUrl: publicUrl } });
  } else if (type === 'influencer_reference') {
    await prisma.product.update({ where: { id: productId }, data: { influencerReferenceImageUrl: publicUrl } });
  }

  return NextResponse.json({ url: publicUrl, image }, { status: 201 });
}

// ─── GET /api/products/[id]/images ───────────────────────
export async function GET(_req: NextRequest, { params }: Params) {
  const images = await prisma.productImage.findMany({
    where: { productId: params.id },
    orderBy: { createdAt: 'asc' },
  });
  return NextResponse.json(images);
}
