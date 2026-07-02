import { prisma } from '@/lib/prisma';
import { cookies } from 'next/headers';
import { TriggerButton } from './TriggerButton';

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  pending:          { bg: '#1A1A2E', text: '#7B93FF', dot: '#7B93FF' },
  prompts_engineered: { bg: '#1A2420', text: '#00C27C', dot: '#00C27C' },
  seo_ready:        { bg: '#1A2420', text: '#00C27C', dot: '#00C27C' },
  scheduled:        { bg: '#221A2E', text: '#C27BFF', dot: '#C27BFF' },
  producing:        { bg: '#2A1E0A', text: '#F5A623', dot: '#F5A623' },
  produced:         { bg: '#2A1E0A', text: '#F5A623', dot: '#F5A623' },
  quality_approved: { bg: '#0A2A1A', text: '#00C27C', dot: '#00C27C' },
  posted:           { bg: '#0A2A1A', text: '#00C27C', dot: '#00C27C' },
  quality_failed:   { bg: '#2A0A0A', text: '#FF4D4D', dot: '#FF4D4D' },
  failed:           { bg: '#2A0A0A', text: '#FF4D4D', dot: '#FF4D4D' },
};

const STATUS_ORDER = [
  'pending', 'prompts_engineered', 'seo_ready', 'scheduled',
  'producing', 'produced', 'quality_approved', 'posted', 'quality_failed', 'failed',
];

export default async function DashboardPage() {
  // Resolve selected product from cookie
  const cookieStore = cookies();
  const selectedProductId = cookieStore.get('selectedProductId')?.value ?? null;

  // Resolve the active product (cookie value, or first active)
  let productId: string | null = selectedProductId;
  let productName = '';
  let productNiche = '';

  if (!productId) {
    const first = await prisma.product.findFirst({
      where: { isActive: true },
      select: { id: true, name: true, niche: true },
      orderBy: { createdAt: 'asc' },
    });
    if (first) {
      productId = first.id;
      productName = first.name;
      productNiche = first.niche;
    }
  } else {
    const p = await prisma.product.findUnique({
      where: { id: productId },
      select: { name: true, niche: true },
    });
    productName = p?.name ?? '';
    productNiche = p?.niche ?? '';
  }

  const productFilter = productId ? { productId } : {};

  // Fetch data in parallel
  const [statusCounts, recentBriefs, todaySchedules, weeklyStats] = await Promise.all([
    prisma.contentBrief.groupBy({
      by: ['status'],
      where: productFilter,
      _count: true,
    }),

    prisma.contentBrief.findMany({
      where: productFilter,
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        status: true,
        platform: true,
        hookPattern: true,
        pillar: true,
        createdAt: true,
        brief: true,
      },
    }),

    prisma.postSchedule.findMany({
      where: {
        ...productFilter,
        scheduledFor: { gte: startOfToday(), lt: endOfToday() },
      },
      include: {
        brief: { select: { brief: true, platform: true, status: true } },
      },
      orderBy: { scheduledFor: 'asc' },
    }),

    prisma.contentBrief.aggregate({
      where: { ...productFilter, createdAt: { gte: sevenDaysAgo() } },
      _count: { id: true },
    }),
  ]);

  const postedThisWeek = await prisma.postSchedule.count({
    where: { ...productFilter, status: 'posted', postedAt: { gte: sevenDaysAgo() } },
  });

  const statusMap: Record<string, number> = {};
  for (const row of statusCounts) {
    statusMap[row.status] = row._count;
  }

  const activeCount =
    (statusMap['pending'] ?? 0) +
    (statusMap['prompts_engineered'] ?? 0) +
    (statusMap['seo_ready'] ?? 0) +
    (statusMap['scheduled'] ?? 0) +
    (statusMap['producing'] ?? 0) +
    (statusMap['produced'] ?? 0);

  return (
    <div style={{ padding: '32px 40px', maxWidth: 1200 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Pipeline Overview</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
            {productName || 'No product selected'}{productNiche ? ` · ${productNiche}` : ''}
            {process.env.MOCK_VIDEO === 'true' && (
              <span style={{
                marginLeft: 10, fontSize: 10, fontWeight: 700,
                padding: '2px 8px', borderRadius: 4,
                background: '#2A1E0A', color: '#F5A623',
                fontFamily: 'monospace', textTransform: 'uppercase',
              }}>
                MOCK MODE
              </span>
            )}
            {process.env.DRY_RUN === 'true' && (
              <span style={{
                marginLeft: 6, fontSize: 10, fontWeight: 700,
                padding: '2px 8px', borderRadius: 4,
                background: '#1A2420', color: '#00C27C',
                fontFamily: 'monospace', textTransform: 'uppercase',
              }}>
                DRY RUN
              </span>
            )}
          </p>
        </div>
        <TriggerButton productId={productId ?? undefined} />
      </div>

      {/* Stats Row */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: 16,
        marginBottom: 32,
      }}>
        {[
          { label: 'Active In Pipeline', value: activeCount, accent: true },
          { label: 'Posted This Week', value: postedThisWeek, accent: false },
          { label: 'Briefs Created (7d)', value: weeklyStats._count.id, accent: false },
          { label: "Today's Posts", value: todaySchedules.length, accent: false },
        ].map((stat) => (
          <div key={stat.label} className="card" style={{ padding: '20px 24px' }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: stat.accent ? 'var(--accent)' : 'var(--text-primary)', marginBottom: 4 }}>
              {stat.value}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{stat.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 24 }}>
        {/* Status Pipeline */}
        <div>
          <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Status Pipeline
          </h2>
          <div className="card" style={{ padding: '8px 0' }}>
            {STATUS_ORDER.filter((s) => (statusMap[s] ?? 0) > 0).map((status) => {
              const colors = STATUS_COLORS[status] ?? { bg: '#1A1A1A', text: '#888', dot: '#888' };
              const count = statusMap[status] ?? 0;
              return (
                <div key={status} style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 20px',
                  borderBottom: '1px solid var(--border)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: colors.dot, flexShrink: 0 }} />
                    <span style={{ fontSize: 13, color: 'var(--text-primary)', textTransform: 'capitalize' }}>
                      {status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <span style={{
                    fontSize: 12, fontWeight: 600,
                    padding: '2px 10px', borderRadius: 100,
                    background: colors.bg, color: colors.text,
                  }}>
                    {count}
                  </span>
                </div>
              );
            })}
            {STATUS_ORDER.every((s) => (statusMap[s] ?? 0) === 0) && (
              <div style={{ padding: '24px 20px', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
                No briefs yet — trigger TrendScoutAgent to start
              </div>
            )}
          </div>

          {/* Recent Briefs */}
          <h2 style={{ fontSize: 14, fontWeight: 600, margin: '28px 0 16px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Recent Briefs
          </h2>
          <div className="card" style={{ padding: '8px 0' }}>
            {recentBriefs.length === 0 ? (
              <div style={{ padding: '24px 20px', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
                No briefs created yet
              </div>
            ) : (
              recentBriefs.map((brief: { id: string; status: string; platform: string; pillar: string; hookPattern: string; brief: unknown }) => {
                const b = brief.brief as { title?: string } | null;
                const colors = STATUS_COLORS[brief.status] ?? { bg: '#1A1A1A', text: '#888', dot: '#888' };
                return (
                  <div key={brief.id} style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 20px',
                    borderBottom: '1px solid var(--border)',
                  }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{
                        fontSize: 13, fontWeight: 500,
                        color: 'var(--text-primary)',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        maxWidth: 380,
                      }}>
                        {b?.title ?? 'Untitled'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {brief.platform} · {brief.pillar} · {brief.hookPattern.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <span style={{
                      fontSize: 11, fontWeight: 500,
                      padding: '2px 8px', borderRadius: 100,
                      background: colors.bg, color: colors.text,
                      flexShrink: 0, marginLeft: 12,
                    }}>
                      {brief.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Today's Schedule */}
        <div>
          <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Today&apos;s Schedule
          </h2>
          <div className="card" style={{ padding: '8px 0' }}>
            {todaySchedules.length === 0 ? (
              <div style={{ padding: '24px 16px', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
                Nothing scheduled today
              </div>
            ) : (
              todaySchedules.map((s: { id: string; scheduledFor: Date; status: string; brief: { platform: string; brief: unknown; status: string } }) => {
                const timeStr = s.scheduledFor.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
                const b = s.brief.brief as { title?: string } | null;
                const isPosted = s.status === 'posted';
                return (
                  <div key={s.id} style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{
                        fontSize: 13, fontWeight: 700,
                        color: isPosted ? 'var(--text-muted)' : 'var(--accent)',
                        fontVariantNumeric: 'tabular-nums',
                      }}>
                        {timeStr}
                      </span>
                      <span style={{
                        fontSize: 10, fontWeight: 600,
                        padding: '1px 6px', borderRadius: 4,
                        background: s.brief.platform === 'tiktok' ? '#1A1A2E' : '#2A1A28',
                        color: s.brief.platform === 'tiktok' ? '#7B93FF' : '#E879F9',
                        textTransform: 'uppercase',
                      }}>
                        {s.brief.platform}
                      </span>
                    </div>
                    <div style={{
                      fontSize: 12,
                      color: isPosted ? 'var(--text-muted)' : 'var(--text-primary)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {b?.title ?? 'Untitled'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {isPosted ? '✓ Posted' : s.status}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Quick link to product config */}
          <h2 style={{ fontSize: 14, fontWeight: 600, margin: '24px 0 16px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Active Product
          </h2>
          <div className="card" style={{ padding: '16px' }}>
            {productId ? (
              <a
                href={`/products/${productId}`}
                style={{ display: 'block', fontSize: 13, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600, marginBottom: 6 }}
              >
                {productName} →
              </a>
            ) : null}
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              {productId
                ? 'Edit product config, upload images, or switch products from the Products page.'
                : 'No product selected. Create one at /products/new.'}
            </div>
            {!productId && (
              <a
                href="/products/new"
                style={{ display: 'inline-block', marginTop: 10, fontSize: 12, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}
              >
                + Create product →
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfToday(): Date {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

function sevenDaysAgo(): Date {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
}
