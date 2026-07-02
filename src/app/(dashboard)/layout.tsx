import Link from 'next/link';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';

const NAV = [
  { href: '/dashboard',  label: 'Pipeline',  icon: '▶' },
  { href: '/content',    label: 'Content',   icon: '⊞' },
  { href: '/analytics',  label: 'Analytics', icon: '↗' },
  { href: '/products',   label: 'Products',  icon: '📦' },
  { href: '/settings',   label: 'Settings',  icon: '⊙' },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Read selected product from cookie
  const cookieStore = cookies();
  const selectedProductId = cookieStore.get('selectedProductId')?.value ?? null;

  // Load selected product for sidebar display
  const selectedProduct = selectedProductId
    ? await prisma.product.findUnique({
        where: { id: selectedProductId },
        select: { name: true, niche: true, tiktokHandle: true, instagramHandle: true },
      })
    : null;

  // Fall back: use first active product if no cookie set
  const displayProduct = selectedProduct
    ?? await prisma.product.findFirst({
        where: { isActive: true },
        select: { name: true, niche: true, tiktokHandle: true, instagramHandle: true },
        orderBy: { createdAt: 'asc' },
      });

  const productName = displayProduct?.name ?? 'No Product';
  const tiktokHandle = displayProduct?.tiktokHandle ?? '';
  const igHandle = displayProduct?.instagramHandle ?? '';

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-base)' }}>
      {/* Sidebar */}
      <aside style={{
        width: 220,
        flexShrink: 0,
        background: 'var(--bg-elevated)',
        borderRight: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px 0',
        position: 'fixed',
        top: 0,
        left: 0,
        height: '100vh',
        zIndex: 50,
      }}>
        {/* Product header */}
        <div style={{ padding: '0 20px 24px' }}>
          <Link
            href="/products"
            style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}
          >
            <div style={{
              width: 32, height: 32,
              background: 'var(--accent)',
              borderRadius: 8,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 800, fontSize: 14, color: '#000', flexShrink: 0,
            }}>
              {productName.slice(0, 1).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{
                fontWeight: 700, fontSize: 13, color: 'var(--text-primary)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {productName}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Content Pipeline</div>
            </div>
          </Link>
        </div>

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--border)', margin: '0 20px 20px' }} />

        {/* Nav */}
        <nav style={{ flex: 1, padding: '0 12px' }}>
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 12px',
                borderRadius: 8,
                color: 'var(--text-secondary)',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 500,
                marginBottom: 2,
                transition: 'background 0.15s ease, color 0.15s ease',
              }}
              className="nav-item"
            >
              <span style={{ fontSize: 14, opacity: 0.7 }}>{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Footer — platform handles */}
        <div style={{ padding: '0 20px' }}>
          {displayProduct ? (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              {tiktokHandle && <div>TikTok: {tiktokHandle}</div>}
              {igHandle && <div>IG: {igHandle}</div>}
              {!tiktokHandle && !igHandle && (
                <Link href="/settings" style={{ color: 'var(--accent)', textDecoration: 'none', fontSize: 11 }}>
                  Connect platforms →
                </Link>
              )}
            </div>
          ) : (
            <Link href="/products/new" style={{ color: 'var(--accent)', textDecoration: 'none', fontSize: 11 }}>
              + Create first product
            </Link>
          )}
        </div>
      </aside>

      {/* Main content */}
      <main style={{
        flex: 1,
        marginLeft: 220,
        minHeight: '100vh',
        background: 'var(--bg-base)',
      }}>
        {children}
      </main>

      <style>{`
        .nav-item:hover {
          background: var(--bg-floating);
          color: var(--text-primary);
        }
      `}</style>
    </div>
  );
}
