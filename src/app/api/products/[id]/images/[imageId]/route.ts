import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

type Params = { params: { id: string; imageId: string } };

export async function DELETE(_req: NextRequest, { params }: Params) {
  const image = await prisma.productImage.findUnique({ where: { id: params.imageId } });
  if (!image || image.productId !== params.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // Remove local file if stored in public/generated/
  try {
    const urlPath = new URL(image.url).pathname;
    const localPath = path.join(process.cwd(), 'public', urlPath);
    if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
  } catch {
    // ignore — file may not exist locally
  }

  await prisma.productImage.delete({ where: { id: params.imageId } });

  // Clear derived URL fields on Product if this was a logo or influencer ref
  if (image.type === 'logo') {
    await prisma.product.update({ where: { id: params.id }, data: { logoUrl: null } });
  } else if (image.type === 'influencer_reference') {
    await prisma.product.update({ where: { id: params.id }, data: { influencerReferenceImageUrl: null } });
  }

  return NextResponse.json({ ok: true });
}
