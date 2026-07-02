import { prisma } from '@/lib/prisma';
import Link from 'next/link';

export default async function ProductsPage() {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'desc' },
    include: {
      images: true,
      _count: {
        select: { contentBriefs: true },
      },
    },
  });

  // For each product, get brief count this week + last post date
  const productStats = await Promise.all(
    products.map(async (p) => {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const [briefsThisWeek, lastSchedule] = await Promise.all([
        prisma.contentBrief.count({
          where: { productId: p.id, createdAt: { gte: sevenDaysAgo } },
        }),
        prisma.postSchedule.findFirst({
          where: { productId: p.id, status: 'posted' },
          orderBy: { postedAt: 'desc' },
          select: { postedAt: true },
        }),
      ]);
      return { briefsThisWeek, lastPostedAt: lastSchedule?.postedAt ?? null };
    })
  );

  return (
    <div style={{ padding: '32px 40px', maxWidth: 1100 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Products</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
            {products.length} product{products.length !== 1 ? 's' : ''} — each runs its own pipeline independently
          </p>
        </div>
        <Link
          href="/products/new"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '9px 18px',
            background: 'var(--accent)', color: '#000',
            fontWeight: 700, fontSize: 13,
            borderRadius: 8, textDecoration: 'none',
          }}
        >
          + New Product
        </Link>
      </div>

      {products.length === 0 ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📦</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>No products yet</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
            Create a product to start generating and posting videos automatically.
          </div>
          <Link
            href="/products/new"
            style={{
              display: 'inline-flex', padding: '9px 20px',
              background: 'var(--accent)', color: '#000',
              fontWeight: 700, fontSize: 13, borderRadius: 8, textDecoration: 'none',
            }}
          >
            Create your first product
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {products.map((product, i) => {
            const stats = productStats[i]!;
            const logo = product.images.find((img) => img.type === 'logo');
            const lastPost = stats.lastPostedAt
              ? stats.lastPostedAt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
              : 'Never';

            return (
              <div key={product.id} className="card" style={{ padding: '16px 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  {/* Logo / Initial */}
                  <div style={{
                    width: 48, height: 48, borderRadius: 10, flexShrink: 0,
                    background: 'var(--bg-floating)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    overflow: 'hidden',
                  }}>
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logo.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent)' }}>
                        {product.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>
                      {product.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {product.niche} · {product.tagline}
                    </div>
                  </div>

                  {/* Stats */}
                  <div style={{ display: 'flex', gap: 24, flexShrink: 0 }}>
                    <Stat label="Briefs / 7d" value={String(stats.briefsThisWeek)} />
                    <Stat label="Total Briefs" value={String(product._count.contentBriefs)} />
                    <Stat label="Last Posted" value={lastPost} />
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <SelectProductButton productId={product.id} />
                    <Link
                      href={`/products/${product.id}`}
                      style={{
                        padding: '6px 14px', borderRadius: 6,
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-secondary)',
                        fontSize: 12, fontWeight: 500,
                        textDecoration: 'none',
                      }}
                    >
                      Edit
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ textAlign: 'center' as const }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
    </div>
  );
}

function SelectProductButton({ productId }: { productId: string }) {
  return (
    <form action={`/api/products/${productId}/select`} method="POST">
      <button
        type="submit"
        style={{
          padding: '6px 14px', borderRadius: 6,
          background: 'var(--accent)', color: '#000',
          border: 'none',
          fontSize: 12, fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        Select
      </button>
    </form>
  );
}
