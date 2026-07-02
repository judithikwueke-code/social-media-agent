import { NextRequest, NextResponse } from 'next/server';

export async function POST(
  _req: NextRequest,
  _ctx: { params: { id: string } }
) {
  // AI image generation (fal.ai / Replicate) is disabled — all images come from uploaded photos.
  // To update b-roll for a brief, upload new product_screenshot or before_problem images
  // via /api/products/[id]/images and re-run the pipeline.
  return NextResponse.json(
    { ok: false, error: 'AI image regeneration is disabled. Upload photos via the product page instead.' },
    { status: 503 }
  );
}
