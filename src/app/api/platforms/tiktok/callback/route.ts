import { NextRequest, NextResponse } from 'next/server';
import { exchangeTikTokCode } from '@/lib/platforms/tiktok';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const code = searchParams.get('code');
  const error = searchParams.get('error');
  const errorDescription = searchParams.get('error_description');

  // TikTok sends `error` param on denial
  if (error) {
    console.error(`[TikTok OAuth] Denied: ${error} — ${errorDescription}`);
    return NextResponse.redirect(
      new URL(`/settings?error=tiktok_denied&message=${encodeURIComponent(errorDescription ?? error)}`, request.url)
    );
  }

  if (!code) {
    return NextResponse.redirect(new URL('/settings?error=tiktok_no_code', request.url));
  }

  try {
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/platforms/tiktok/callback`;
    const tokens = await exchangeTikTokCode(code, redirectUri);

    // Upsert platform token
    await prisma.platformToken.upsert({
      where: { platform_accountId: { platform: 'tiktok', accountId: tokens.openId } },
      create: {
        platform: 'tiktok',
        accountId: tokens.openId,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
        isActive: true,
        lastUsedAt: new Date(),
      },
      update: {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
        isActive: true,
        lastUsedAt: new Date(),
      },
    });

    console.info(`[TikTok OAuth] Connected account: ${tokens.openId}`);
    return NextResponse.redirect(new URL('/settings?success=tiktok_connected', request.url));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[TikTok OAuth] Token exchange failed: ${message}`);
    return NextResponse.redirect(
      new URL(`/settings?error=tiktok_token_failed&message=${encodeURIComponent(message)}`, request.url)
    );
  }
}
