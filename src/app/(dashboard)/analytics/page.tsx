import { prisma } from '@/lib/prisma';
import { getISOWeek, getYear } from 'date-fns';

export default async function AnalyticsPage() {
  const now = new Date();
  const weekKey = `${getYear(now)}-W${String(getISOWeek(now)).padStart(2, '0')}`;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [analytics, strategyMemory, hookStats, platformStats] = await Promise.all([
    // Last 30 days analytics
    prisma.postAnalytics.findMany({
      where: { fetchedAt: { gte: thirtyDaysAgo } },
      include: {
        schedule: {
          include: { brief: { select: { hookPattern: true, pillar: true } } },
        },
      },
      orderBy: { fetchedAt: 'desc' },
      take: 100,
    }),

    // Current week strategy memory
    prisma.strategyMemory.findFirst({ where: { weekKey } }),

    // Hook pattern performance
    prisma.postAnalytics.groupBy({
      by: ['platform'],
      _avg: { engagementRate: true },
      _sum: { views: true },
      _count: { id: true },
      where: { fetchedAt: { gte: thirtyDaysAgo } },
    }),

    // Platform breakdown
    prisma.postSchedule.groupBy({
      by: ['platform', 'status'],
      _count: true,
      where: { createdAt: { gte: thirtyDaysAgo } },
    }),
  ]);

  // Aggregate hook pattern performance
  const hookEngagement: Record<string, { totalEng: number; count: number; totalViews: number }> = {};
  for (const a of analytics) {
    const hook = a.schedule.brief.hookPattern;
    hookEngagement[hook] ??= { totalEng: 0, count: 0, totalViews: 0 };
    hookEngagement[hook].totalEng += a.engagementRate;
    hookEngagement[hook].count += 1;
    hookEngagement[hook].totalViews += Number(a.views);
  }

  const hookRows = Object.entries(hookEngagement)
    .map(([hook, data]) => ({
      hook,
      avgEng: data.totalEng / data.count,
      avgViews: Math.round(data.totalViews / data.count),
      posts: data.count,
    }))
    .sort((a, b) => b.avgEng - a.avgEng);

  // Platform stats
  const platformData: Record<string, { avgEng: number; totalViews: bigint; count: number }> = {};
  for (const row of hookStats) {
    platformData[row.platform] = {
      avgEng: row._avg.engagementRate ?? 0,
      totalViews: row._sum.views ?? BigInt(0),
      count: row._count.id,
    };
  }

  const postedByPlatform: Record<string, number> = {};
  for (const row of platformStats) {
    if (row.status === 'posted') {
      postedByPlatform[row.platform] = (postedByPlatform[row.platform] ?? 0) + row._count;
    }
  }

  const overallAvgEng =
    analytics.length > 0
      ? analytics.reduce((s: number, a: { engagementRate: number }) => s + a.engagementRate, 0) / analytics.length
      : 0;

  const totalViews = analytics.reduce((s: number, a: { views: bigint }) => s + Number(a.views), 0);

  return (
    <div style={{ padding: '32px 40px', maxWidth: 1100 }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Analytics</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Last 30 days · {analytics.length} data points</p>
      </div>

      {/* Top metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 32 }}>
        {[
          { label: 'Total Views (30d)', value: formatNum(totalViews) },
          { label: 'Avg Engagement Rate', value: `${overallAvgEng.toFixed(2)}%` },
          { label: 'TikTok Posts', value: String(postedByPlatform.tiktok ?? 0) },
          { label: 'Instagram Posts', value: String(postedByPlatform.instagram ?? 0) },
        ].map((s) => (
          <div key={s.label} className="card" style={{ padding: '20px 24px' }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{s.value}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 32 }}>
        {/* Hook Pattern Performance */}
        <div>
          <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Hook Pattern Performance
          </h2>
          <div className="card" style={{ padding: '8px 0' }}>
            {hookRows.length === 0 ? (
              <div style={{ padding: '24px', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
                No data yet — post more content to see patterns
              </div>
            ) : (
              hookRows.map((row, i) => (
                <div key={row.hook} style={{
                  display: 'grid',
                  gridTemplateColumns: '24px 1fr auto auto',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 20px',
                  borderBottom: '1px solid var(--border)',
                }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{i + 1}</span>
                  <span style={{ fontSize: 13, color: 'var(--text-primary)', textTransform: 'capitalize' }}>
                    {row.hook.replace(/_/g, ' ')}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'right' }}>
                    {formatNum(row.avgViews)} views
                  </span>
                  <span style={{
                    fontSize: 12, fontWeight: 600, color: 'var(--accent)',
                    minWidth: 52, textAlign: 'right',
                  }}>
                    {row.avgEng.toFixed(2)}%
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Platform Comparison */}
        <div>
          <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Platform Comparison
          </h2>
          <div className="card" style={{ padding: '20px' }}>
            {['tiktok', 'instagram'].map((platform) => {
              const d = platformData[platform];
              return (
                <div key={platform} style={{
                  marginBottom: 20,
                  paddingBottom: 20,
                  borderBottom: platform === 'tiktok' ? '1px solid var(--border)' : 'none',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <span style={{
                      fontSize: 12, fontWeight: 600,
                      padding: '3px 10px', borderRadius: 100,
                      background: platform === 'tiktok' ? '#1A1A2E' : '#2A1A28',
                      color: platform === 'tiktok' ? '#7B93FF' : '#E879F9',
                      textTransform: 'capitalize',
                    }}>
                      {platform}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {d?.count ?? 0} data points
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <MetricBlock label="Avg Engagement" value={d ? `${d.avgEng.toFixed(2)}%` : '—'} />
                    <MetricBlock label="Total Views" value={d ? formatNum(Number(d.totalViews)) : '—'} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Strategy Memory */}
      <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        Strategy Memory — {weekKey}
      </h2>
      <div className="card" style={{ padding: '24px' }}>
        {!strategyMemory ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: '12px 0' }}>
            Strategy memory will be generated after your first 7-day window of data.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 32 }}>
            <div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 20 }}>
                {strategyMemory.insights}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Top Hooks</div>
                  {strategyMemory.topHooks.slice(0, 4).map((h: string) => (
                    <div key={h} style={{ fontSize: 12, color: 'var(--text-primary)', padding: '4px 0', borderBottom: '1px solid var(--border)', textTransform: 'capitalize' }}>
                      {h.replace(/_/g, ' ')}
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Top Pillars</div>
                  {strategyMemory.topPillars.slice(0, 3).map((p: string) => (
                    <div key={p} style={{ fontSize: 12, color: 'var(--text-primary)', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                      {p}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Weekly Stats</div>
              {[
                { k: 'Posts Published', v: String(strategyMemory.totalVideosPosted) },
                { k: 'Avg Engagement', v: `${strategyMemory.avgEngagementRate.toFixed(2)}%` },
                { k: 'Avg TikTok Views', v: formatNum(Math.round(strategyMemory.avgViewsTikTok)) },
                { k: 'Avg IG Views', v: formatNum(Math.round(strategyMemory.avgViewsInstagram)) },
                { k: 'Best TikTok Slots', v: strategyMemory.bestTiktokSlots.slice(0, 2).join(', ') || '—' },
                { k: 'Best IG Slots', v: strategyMemory.bestIgSlots.slice(0, 2).join(', ') || '—' },
              ].map(({ k, v }) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{k}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 500 }}>{v}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MetricBlock({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: 'var(--bg-floating)', borderRadius: 8, padding: '10px 12px' }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
    </div>
  );
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
