import { prisma } from '@/lib/prisma';
import { cookies } from 'next/headers';
import { BriefDetail } from './BriefDetail';

type BriefRecord = {
  id: string;
  status: string;
  platform: string;
  hookPattern: string;
  pillar: string;
  createdAt: Date;
  brief: unknown;
  engineeredPrompts: unknown;
  seoMetadata: unknown;
  thumbnailUrl: string | null;
  videoUrl: string | null;
  qualityReport: unknown;
};

const PLATFORM_STYLE: Record<string, { bg: string; color: string }> = {
  tiktok: { bg: '#1A1A2E', color: '#7B93FF' },
  instagram: { bg: '#2A1A28', color: '#E879F9' },
};

const PILLAR_STYLE: Record<string, { bg: string; color: string }> = {
  Education:     { bg: '#1A2420', color: '#00C27C' },
  'Social Proof': { bg: '#1A2225', color: '#38BDF8' },
  'Product Demo': { bg: '#221A2E', color: '#C27BFF' },
  'Trend Hijack': { bg: '#2A1E0A', color: '#F5A623' },
};

export default async function ContentPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const platform = searchParams.platform ?? undefined;
  const status = searchParams.status ?? undefined;
  const pillar = searchParams.pillar ?? undefined;

  const cookieStore = cookies();
  const selectedProductId = cookieStore.get('selectedProductId')?.value ?? null;

  // Fall back to first active product if no cookie
  let productId: string | null = selectedProductId;
  if (!productId) {
    const first = await prisma.product.findFirst({
      where: { isActive: true },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    productId = first?.id ?? null;
  }

  const productFilter = productId ? { productId } : {};

  const briefs: BriefRecord[] = await prisma.contentBrief.findMany({
    where: {
      ...productFilter,
      ...(platform ? { platform } : {}),
      ...(status ? { status } : {}),
      ...(pillar ? { pillar } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      status: true,
      platform: true,
      hookPattern: true,
      pillar: true,
      createdAt: true,
      brief: true,
      engineeredPrompts: true,
      seoMetadata: true,
      thumbnailUrl: true,
      videoUrl: true,
      qualityReport: true,
    },
  });

  return (
    <div style={{ padding: '32px 40px', maxWidth: 1300 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Content</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
            {briefs.length} brief{briefs.length !== 1 ? 's' : ''} found
          </p>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 28, flexWrap: 'wrap' }}>
        <FilterLink label="All" href="/content" active={!platform && !status && !pillar} />
        <FilterLink label="TikTok" href="/content?platform=tiktok" active={platform === 'tiktok'} />
        <FilterLink label="Instagram" href="/content?platform=instagram" active={platform === 'instagram'} />
        <FilterLink label="Posted" href="/content?status=posted" active={status === 'posted'} />
        <FilterLink label="Quality Failed" href="/content?status=quality_failed" active={status === 'quality_failed'} />
        <FilterLink label="Education" href="/content?pillar=Education" active={pillar === 'Education'} />
        <FilterLink label="Social Proof" href="/content?pillar=Social+Proof" active={pillar === 'Social Proof'} />
        <FilterLink label="Product Demo" href="/content?pillar=Product+Demo" active={pillar === 'Product Demo'} />
        <FilterLink label="Trend Hijack" href="/content?pillar=Trend+Hijack" active={pillar === 'Trend Hijack'} />
      </div>

      {/* List */}
      {briefs.length === 0 ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
          No content found. Run the pipeline from the Dashboard to generate briefs.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {briefs.map((brief) => (
            <BriefCard key={brief.id} brief={brief} />
          ))}
        </div>
      )}
    </div>
  );
}

function BriefCard({ brief }: { brief: BriefRecord }) {
  const b = brief.brief as { title?: string; hook_spoken?: string } | null;
  const qr = brief.qualityReport as { overall_score?: number; decision?: string } | null;
  const platformStyle = PLATFORM_STYLE[brief.platform] ?? { bg: '#1A1A1A', color: '#888' };
  const pillarStyle = PILLAR_STYLE[brief.pillar] ?? { bg: '#1A1A1A', color: '#888' };

  const dateStr = brief.createdAt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div className="card" style={{ padding: '16px 20px' }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
        {/* Thumbnail */}
        <div style={{
          width: 56, height: 80, flexShrink: 0,
          background: 'var(--bg-floating)', borderRadius: 6, overflow: 'hidden',
          position: 'relative',
        }}>
          {brief.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brief.thumbnailUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 20, opacity: 0.3 }}>▶</span>
            </div>
          )}
        </div>

        {/* Main info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 5, lineHeight: 1.3 }}>
            {b?.title ?? 'Untitled'}
          </div>
          {b?.hook_spoken && (
            <div style={{ fontSize: 12, color: 'var(--accent)', fontStyle: 'italic', marginBottom: 8 }}>
              &ldquo;{b.hook_spoken}&rdquo;
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 10, fontWeight: 600, padding: '2px 7px', borderRadius: 4, background: platformStyle.bg, color: platformStyle.color, textTransform: 'uppercase' }}>
              {brief.platform}
            </span>
            <span style={{ fontSize: 10, fontWeight: 500, padding: '2px 7px', borderRadius: 4, background: pillarStyle.bg, color: pillarStyle.color }}>
              {brief.pillar}
            </span>
            <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 4, background: 'var(--bg-floating)', color: 'var(--text-muted)' }}>
              {brief.hookPattern.replace(/_/g, ' ')}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 4 }}>{dateStr}</span>
          </div>
        </div>

        {/* Right: QC + status */}
        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          {qr?.overall_score !== undefined && (
            <div style={{
              fontSize: 13, fontWeight: 700,
              padding: '3px 10px', borderRadius: 100,
              background: qr.overall_score >= 7 ? '#0A2A1A' : qr.overall_score >= 5 ? '#2A1E0A' : '#2A0A0A',
              color: qr.overall_score >= 7 ? '#00C27C' : qr.overall_score >= 5 ? '#F5A623' : '#FF4D4D',
            }}>
              {qr.overall_score.toFixed(1)}/10
            </div>
          )}
          <span style={{
            fontSize: 11, fontWeight: 500,
            padding: '2px 8px', borderRadius: 100,
            background: 'var(--bg-floating)',
            color: brief.status === 'posted' ? 'var(--accent)' :
                   brief.status === 'quality_failed' ? 'var(--danger)' :
                   'var(--text-secondary)',
            textTransform: 'capitalize',
          }}>
            {brief.status.replace(/_/g, ' ')}
          </span>
        </div>
      </div>

      {/* Expandable detail panel */}
      <BriefDetail
        briefId={brief.id}
        brief={brief.brief as Parameters<typeof BriefDetail>[0]['brief']}
        engineeredPrompts={brief.engineeredPrompts as Parameters<typeof BriefDetail>[0]['engineeredPrompts']}
        seoMetadata={brief.seoMetadata as Parameters<typeof BriefDetail>[0]['seoMetadata']}
        qualityReport={brief.qualityReport as Parameters<typeof BriefDetail>[0]['qualityReport']}
        videoUrl={brief.videoUrl}
        thumbnailUrl={brief.thumbnailUrl}
      />
    </div>
  );
}

function FilterLink({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <a
      href={href}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '5px 14px',
        borderRadius: 100,
        fontSize: 12,
        fontWeight: 500,
        textDecoration: 'none',
        background: active ? 'var(--accent)' : 'var(--bg-elevated)',
        color: active ? '#000' : 'var(--text-secondary)',
        border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        transition: 'all 0.15s ease',
      }}
    >
      {label}
    </a>
  );
}
