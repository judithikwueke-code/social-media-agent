import { prisma } from '@/lib/prisma';
import { cookies } from 'next/headers';
import { buildTikTokAuthUrl } from '@/lib/platforms/tiktok';
import { buildInstagramAuthUrl } from '@/lib/platforms/instagram';
import { productToConfig } from '@/lib/product-config';
import Link from 'next/link';

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  // Resolve selected product
  const cookieStore = cookies();
  const selectedProductId = cookieStore.get('selectedProductId')?.value ?? null;

  const product = selectedProductId
    ? await prisma.product.findUnique({ where: { id: selectedProductId }, include: { images: true } })
    : await prisma.product.findFirst({ where: { isActive: true }, include: { images: true }, orderBy: { createdAt: 'asc' } });

  const config = product ? productToConfig(product) : null;

  const [tiktokToken, instagramToken] = await Promise.all([
    prisma.platformToken.findFirst({ where: { platform: 'tiktok', isActive: true } }),
    prisma.platformToken.findFirst({ where: { platform: 'instagram', isActive: true } }),
  ]);

  const tiktokAuthUrl = buildTikTokAuthUrl(`${appUrl}/api/platforms/tiktok/callback`, 'tiktok_connect');
  const instagramAuthUrl = buildInstagramAuthUrl(`${appUrl}/api/platforms/instagram/callback`, 'instagram_connect');

  const successMsg = searchParams.success;
  const errorMsg = searchParams.error;

  return (
    <div style={{ padding: '32px 40px', maxWidth: 860 }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Settings</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Manage platform connections and pipeline configuration</p>
      </div>

      {/* Toast */}
      {(successMsg ?? errorMsg) && (
        <div style={{
          padding: '12px 16px', borderRadius: 8, marginBottom: 24,
          background: successMsg ? '#0A2A1A' : '#2A0A0A',
          border: `1px solid ${successMsg ? 'var(--accent)' : 'var(--danger)'}`,
          color: successMsg ? 'var(--accent)' : 'var(--danger)', fontSize: 13,
        }}>
          {successMsg === 'tiktok_connected' && '✓ TikTok account connected successfully'}
          {successMsg === 'instagram_connected' && '✓ Instagram account connected successfully'}
          {errorMsg && `Error: ${errorMsg.replace(/_/g, ' ')} — ${searchParams.message ?? ''}`}
        </div>
      )}

      {/* Platform Connections */}
      <SectionHeader title="Platform Connections" />
      <div className="card" style={{ padding: '0', marginBottom: 32, overflow: 'hidden' }}>
        {/* TikTok */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '20px 24px', borderBottom: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: '#1A1A2E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>♪</div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>TikTok</div>
              {tiktokToken ? (
                <div style={{ fontSize: 12, color: 'var(--accent)' }}>
                  ✓ Connected{config?.platforms.tiktok.accountHandle ? ` · ${config.platforms.tiktok.accountHandle}` : ''}
                  {tiktokToken.expiresAt && (
                    <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>Expires {tiktokToken.expiresAt.toLocaleDateString('en-GB')}</span>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Not connected</div>
              )}
            </div>
          </div>
          <a href={tiktokAuthUrl} style={{
            padding: '7px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600, textDecoration: 'none',
            background: tiktokToken ? 'var(--bg-floating)' : 'var(--accent)',
            color: tiktokToken ? 'var(--text-secondary)' : '#000',
            border: `1px solid ${tiktokToken ? 'var(--border)' : 'var(--accent)'}`,
          }}>
            {tiktokToken ? 'Reconnect' : 'Connect TikTok'}
          </a>
        </div>

        {/* Instagram */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: '#2A1A28', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>◎</div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>Instagram</div>
              {instagramToken ? (
                <div style={{ fontSize: 12, color: 'var(--accent)' }}>
                  ✓ Connected{config?.platforms.instagram.accountHandle ? ` · ${config.platforms.instagram.accountHandle}` : ''}
                  {instagramToken.expiresAt && (
                    <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>Expires {instagramToken.expiresAt.toLocaleDateString('en-GB')}</span>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Not connected</div>
              )}
            </div>
          </div>
          <a href={instagramAuthUrl} style={{
            padding: '7px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600, textDecoration: 'none',
            background: instagramToken ? 'var(--bg-floating)' : 'var(--accent)',
            color: instagramToken ? 'var(--text-secondary)' : '#000',
            border: `1px solid ${instagramToken ? 'var(--border)' : 'var(--accent)'}`,
          }}>
            {instagramToken ? 'Reconnect' : 'Connect Instagram'}
          </a>
        </div>
      </div>

      {/* Influencer Persona */}
      {config ? (
        <>
          <SectionHeader title="Influencer Persona" />
          <div className="card" style={{ padding: '24px', marginBottom: 32 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
              <div>
                {[
                  { k: 'Name', v: config.influencer.name },
                  { k: 'Speaking Style', v: config.influencer.speakingStyle },
                  { k: 'ElevenLabs Voice ID', v: config.influencer.elevenLabsVoiceId },
                ].map(({ k, v }) => (
                  <div key={k} style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>{k}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{v}</div>
                  </div>
                ))}
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>Backstory</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{config.influencer.backstory}</div>
              </div>
            </div>
            <div style={{ marginTop: 16, padding: '10px 14px', background: 'var(--bg-floating)', borderRadius: 8, fontSize: 12, color: 'var(--text-muted)' }}>
              Edit from the{' '}
              <Link href={`/products/${product?.id}`} style={{ color: 'var(--accent)', textDecoration: 'none' }}>
                product page →
              </Link>
            </div>
          </div>

          {/* Pipeline Config */}
          <SectionHeader title="Pipeline Configuration" />
          <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
            {[
              { k: 'Max Videos / Day', v: String(config.maxVideosPerDay) },
              { k: 'Max ElevenLabs Chars / Day', v: String(config.maxElevenLabsCharsPerDay) },
              { k: 'Video Duration Target', v: `${config.video.targetDurationSeconds}s` },
              { k: 'Video Aspect Ratio', v: config.video.aspectRatio },
              { k: 'Accent Color', v: config.video.brandColors.accent },
              { k: 'Display Font', v: config.video.fontDisplay },
              { k: 'TikTok Peak Slots', v: config.platforms.tiktok.peakSlots.join(', ') },
              { k: 'Instagram Peak Slots', v: config.platforms.instagram.peakSlots.join(', ') },
              { k: 'Trend Keywords', v: config.trendKeywords.slice(0, 3).join(', ') + (config.trendKeywords.length > 3 ? '…' : '') },
              { k: 'DRY_RUN Mode', v: process.env.DRY_RUN === 'true' ? 'ENABLED' : 'Disabled' },
            ].map(({ k, v }, i, arr) => (
              <div key={k} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '12px 24px',
                borderBottom: i < arr.length - 1 ? '1px solid var(--border)' : 'none',
              }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{k}</span>
                <span style={{ fontSize: 13, fontWeight: 500, color: v === 'ENABLED' ? '#F5A623' : 'var(--text-primary)' }}>
                  {k === 'Accent Color' ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 14, height: 14, borderRadius: 3, background: v, display: 'inline-block' }} />
                      {v}
                    </span>
                  ) : v}
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="card" style={{ padding: '32px', textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
            No product selected. Create a product to configure the pipeline.
          </div>
          <Link href="/products/new" style={{ color: 'var(--accent)', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
            Create your first product →
          </Link>
        </div>
      )}
    </div>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <h2 style={{
      fontSize: 14, fontWeight: 600, marginBottom: 16,
      color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em',
    }}>
      {title}
    </h2>
  );
}
