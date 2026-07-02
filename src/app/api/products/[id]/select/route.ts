import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

type Params = { params: { id: string } };

// POST /api/products/[id]/select — set the selected product cookie
export async function POST(_req: NextRequest, { params }: Params) {
  const cookieStore = cookies();
  cookieStore.set('selectedProductId', params.id, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365, // 1 year
    httpOnly: false, // needs to be readable client-side for TriggerButton
    sameSite: 'lax',
  });

  return NextResponse.redirect(new URL('/dashboard', _req.url));
}
