import { NextRequest, NextResponse } from 'next/server';
import { exchangeInstagramCode } from '@/lib/platforms/instagram';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const code = searchParams.get('code');
  const error = searchParams.get('error');
  const errorReason = searchParams.get('error_reason');

  // Meta sends `error` param on denial
  if (error) {
    console.error(`[Instagram OAuth] Denied: ${error} — ${errorReason}`);
    return NextResponse.redirect(
      new URL(`/settings?error=instagram_denied&message=${encodeURIComponent(errorReason ?? error)}`, request.url)
    );
  }

  if (!code) {
    return NextResponse.redirect(new URL('/settings?error=instagram_no_code', request.url));
  }

  try {
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/platforms/instagram/callback`;
    const tokens = await exchangeInstagramCode(code, redirectUri);

    // Upsert platform token — keyed by Instagram account ID
    await prisma.platformToken.upsert({
      where: {
        platform_accountId: {
          platform: 'instagram',
          accountId: tokens.instagramAccountId,
        },
      },
      create: {
        platform: 'instagram',
        accountId: tokens.instagramAccountId,
        accessToken: tokens.accessToken,
        expiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
        isActive: true,
        lastUsedAt: new Date(),
      },
      update: {
        accessToken: tokens.accessToken,
        expiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
        isActive: true,
        lastUsedAt: new Date(),
      },
    });

    console.info(`[Instagram OAuth] Connected account: ${tokens.instagramAccountId}`);
    return NextResponse.redirect(new URL('/settings?success=instagram_connected', request.url));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[Instagram OAuth] Token exchange failed: ${message}`);
    return NextResponse.redirect(
      new URL(`/settings?error=instagram_token_failed&message=${encodeURIComponent(message)}`, request.url)
    );
  }
}
