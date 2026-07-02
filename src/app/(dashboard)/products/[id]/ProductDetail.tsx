'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Product, ProductImage } from '@prisma/client';

type ProductWithImages = Product & { images: ProductImage[] };

export function ProductDetail({ product }: { product: ProductWithImages }) {
  const router = useRouter();
  const [uploading, setUploading] = useState<string | null>(null);
  const [triggerState, setTriggerState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [triggerMsg, setTriggerMsg] = useState('');

  const logo = product.images.find((i) => i.type === 'logo');
  const influencerRefs = product.images.filter((i) => i.type === 'influencer_reference');
  const screenshots = product.images.filter((i) => i.type === 'product_screenshot');
  const beforeProblems = product.images.filter((i) => i.type === 'before_problem');

  async function handleImageUpload(files: FileList | File[], type: string) {
    setUploading(type);
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('type', type);
      await fetch(`/api/products/${product.id}/images`, { method: 'POST', body: fd });
    }
    router.refresh();
    setUploading(null);
  }

  async function handleDeleteImage(imageId: string) {
    await fetch(`/api/products/${product.id}/images/${imageId}`, { method: 'DELETE' });
    router.refresh();
  }

  async function selectProduct() {
    document.cookie = `selectedProductId=${product.id}; path=/; max-age=31536000`;
    router.push('/dashboard');
  }

  async function handleRunPipeline() {
    setTriggerState('loading');
    setTriggerMsg('');
    const res = await fetch('/api/pipeline/trigger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id }),
    });
    const data = await res.json() as { ok: boolean; message: string; note?: string };
    setTriggerState(data.ok ? 'success' : 'error');
    setTriggerMsg(data.message);
    if (data.ok) setTimeout(() => router.push('/dashboard'), 2000);
  }

  return (
    <div style={{ padding: '32px 40px', maxWidth: 900 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>{product.name}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{product.niche} · {product.tagline}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={selectProduct}
            style={{
              padding: '9px 18px', borderRadius: 8,
              background: 'var(--bg-elevated)', color: 'var(--text-secondary)',
              border: '1px solid var(--border)', fontSize: 13, fontWeight: 500, cursor: 'pointer',
            }}
          >
            Select as Active
          </button>
          <button
            onClick={handleRunPipeline}
            disabled={triggerState === 'loading'}
            style={{
              padding: '9px 18px', borderRadius: 8,
              background: 'var(--accent)', color: '#000',
              border: 'none', fontSize: 13, fontWeight: 700,
              cursor: triggerState === 'loading' ? 'not-allowed' : 'pointer',
              opacity: triggerState === 'loading' ? 0.7 : 1,
            }}
          >
            {triggerState === 'loading' ? 'Triggering…' : '▶ Run Pipeline'}
          </button>
        </div>
      </div>

      {/* Pipeline trigger feedback */}
      {triggerMsg && (
        <div style={{
          padding: '10px 14px', borderRadius: 8, marginBottom: 20,
          background: triggerState === 'success' ? '#0A2A1A' : '#2A0A0A',
          border: `1px solid ${triggerState === 'success' ? 'var(--accent)' : 'var(--danger)'}`,
          fontSize: 13,
          color: triggerState === 'success' ? 'var(--accent)' : 'var(--danger)',
        }}>
          {triggerMsg}
        </div>
      )}

      {/* Images section */}
      <SectionTitle>Assets</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 28 }}>
        <ImageUploadCard
          label="Brand Logo"
          hint="Square, transparent background ideal"
          current={logo?.url}
          type="logo"
          uploading={uploading === 'logo'}
          onUpload={(f) => handleImageUpload([f], 'logo')}
        />
        {/* Influencer reference photos — multiple allowed */}
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600 }}>Influencer Reference Photos</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Upload multiple poses — one is picked randomly per video for variety</div>
          {influencerRefs.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {influencerRefs.map((img) => (
                <div key={img.id} style={{ position: 'relative', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg-elevated)' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button
                    onClick={() => handleDeleteImage(img.id)}
                    style={{
                      position: 'absolute', top: 4, right: 4,
                      width: 20, height: 20, borderRadius: '50%',
                      background: 'rgba(0,0,0,0.7)', border: 'none',
                      color: '#fff', fontSize: 10, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >✕</button>
                </div>
              ))}
            </div>
          )}
          {influencerRefs.length === 0 && (
            <div style={{ width: '100%', aspectRatio: '2', background: 'var(--bg-elevated)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 28, opacity: 0.2 }}>👤</span>
            </div>
          )}
          <label style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '6px 0', borderRadius: 6,
            background: uploading === 'influencer_reference' ? 'var(--bg-elevated)' : 'var(--accent)',
            color: uploading === 'influencer_reference' ? 'var(--text-muted)' : '#000',
            fontSize: 12, fontWeight: 600,
            cursor: uploading === 'influencer_reference' ? 'not-allowed' : 'pointer',
          }}>
            {uploading === 'influencer_reference' ? 'Uploading…' : influencerRefs.length > 0 ? '+ Add More' : 'Upload Photos'}
            <input
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              disabled={uploading === 'influencer_reference'}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0)
                  handleImageUpload(e.target.files, 'influencer_reference');
              }}
            />
          </label>
        </div>
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600 }}>Product Screenshots</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Used in Product Demo b-roll scenes — upload up to 8</div>
          {/* Gallery grid */}
          {screenshots.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {screenshots.map((img) => (
                <div key={img.id} style={{ position: 'relative', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg-elevated)' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button
                    onClick={() => handleDeleteImage(img.id)}
                    style={{
                      position: 'absolute', top: 4, right: 4,
                      width: 20, height: 20, borderRadius: '50%',
                      background: 'rgba(0,0,0,0.7)', border: 'none',
                      color: '#fff', fontSize: 10, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >✕</button>
                </div>
              ))}
            </div>
          )}
          {screenshots.length === 0 && (
            <div style={{ width: '100%', aspectRatio: '2', background: 'var(--bg-elevated)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 28, opacity: 0.2 }}>🖼</span>
            </div>
          )}
          <label style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '6px 0', borderRadius: 6,
            background: uploading === 'product_screenshot' ? 'var(--bg-elevated)' : 'var(--accent)',
            color: uploading === 'product_screenshot' ? 'var(--text-muted)' : '#000',
            fontSize: 12, fontWeight: 600,
            cursor: uploading === 'product_screenshot' ? 'not-allowed' : 'pointer',
          }}>
            {uploading === 'product_screenshot' ? 'Uploading…' : screenshots.length > 0 ? '+ Add More' : 'Upload Screenshots'}
            <input
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              disabled={uploading === 'product_screenshot'}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0)
                  handleImageUpload(e.target.files, 'product_screenshot');
              }}
            />
          </label>
        </div>
      </div>

      {/* Before/Problem Photos */}
      <SectionTitle>Before / Problem Photos</SectionTitle>
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Upload photos showing the problem — mouldy sink, water mess, dirty tap. These are automatically picked when the script narration describes the problem, so the viewer sees the right image at the right moment.
        </div>
        {beforeProblems.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
            {beforeProblems.map((img) => (
              <div key={img.id} style={{ position: 'relative', aspectRatio: '9/16', borderRadius: 6, overflow: 'hidden', background: 'var(--bg-elevated)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.label ?? ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button
                  onClick={() => handleDeleteImage(img.id)}
                  style={{
                    position: 'absolute', top: 4, right: 4,
                    width: 20, height: 20, borderRadius: '50%',
                    background: 'rgba(0,0,0,0.7)', border: 'none',
                    color: '#fff', fontSize: 10, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >✕</button>
              </div>
            ))}
          </div>
        )}
        {beforeProblems.length === 0 && (
          <div style={{ width: '100%', height: 80, background: 'var(--bg-elevated)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span style={{ fontSize: 24, opacity: 0.2 }}>🦠</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', opacity: 0.5 }}>No before/problem photos yet</span>
          </div>
        )}
        <label style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '6px 0', borderRadius: 6,
          background: uploading === 'before_problem' ? 'var(--bg-elevated)' : 'var(--accent)',
          color: uploading === 'before_problem' ? 'var(--text-muted)' : '#000',
          fontSize: 12, fontWeight: 600,
          cursor: uploading === 'before_problem' ? 'not-allowed' : 'pointer',
        }}>
          {uploading === 'before_problem' ? 'Uploading…' : beforeProblems.length > 0 ? '+ Add More Problem Photos' : 'Upload Problem Photos'}
          <input
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            disabled={uploading === 'before_problem'}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0)
                handleImageUpload(e.target.files, 'before_problem');
            }}
          />
        </label>
      </div>

      {/* Config summary */}
      <SectionTitle>Configuration</SectionTitle>
      <div className="card" style={{ padding: '8px 0', marginBottom: 28 }}>
        {[
          { k: 'Product',          v: product.name },
          { k: 'Niche',            v: product.niche },
          { k: 'Target audience',  v: product.targetAudience },
          { k: 'CTA',              v: product.ctaText },
          { k: 'Influencer',       v: product.influencerName },
          { k: 'Voice ID',         v: product.influencerVoiceId },
          { k: 'Brand tone',       v: product.brandTone },
          { k: 'TikTok',           v: product.tiktokEnabled ? (product.tiktokHandle ?? 'Enabled') : 'Disabled' },
          { k: 'Instagram',        v: product.instagramEnabled ? (product.instagramHandle ?? 'Enabled') : 'Disabled' },
          { k: 'Max videos/day',   v: String(product.maxVideosPerDay) },
        ].map(({ k, v }) => (
          <div key={k} style={{
            display: 'flex', justifyContent: 'space-between',
            padding: '8px 20px', borderBottom: '1px solid var(--border)',
          }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{k}</span>
            <span style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 500, maxWidth: 400, textAlign: 'right' as const }}>{v}</span>
          </div>
        ))}
      </div>

      {/* Pain points */}
      {product.painPoints.length > 0 && (
        <>
          <SectionTitle>Pain Points</SectionTitle>
          <div className="card" style={{ padding: '12px 20px', marginBottom: 28 }}>
            {product.painPoints.map((p, i) => (
              <div key={i} style={{ fontSize: 13, color: 'var(--text-secondary)', padding: '4px 0', borderBottom: i < product.painPoints.length - 1 ? '1px solid var(--border)' : 'none' }}>
                {i + 1}. {p}
              </div>
            ))}
          </div>
        </>
      )}

      {/* Trend keywords */}
      {product.trendKeywords.length > 0 && (
        <>
          <SectionTitle>Trend Keywords</SectionTitle>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 28 }}>
            {product.trendKeywords.map((kw) => (
              <span key={kw} style={{
                padding: '4px 10px', borderRadius: 100,
                background: 'var(--bg-elevated)', border: '1px solid var(--border)',
                fontSize: 12, color: 'var(--text-secondary)',
              }}>
                {kw}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 11, fontWeight: 700, letterSpacing: '0.07em',
      textTransform: 'uppercase' as const,
      color: 'var(--text-muted)',
      borderBottom: '1px solid var(--border)',
      paddingBottom: 8,
      marginBottom: 12,
    }}>
      {children}
    </div>
  );
}

function ImageUploadCard({
  label, hint, current, type, uploading, onUpload,
}: {
  label: string;
  hint: string;
  current?: string;
  type: string;
  uploading: boolean;
  onUpload: (file: File) => void;
}) {
  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 600 }}>{label}</div>
      <div style={{
        width: '100%', aspectRatio: '1',
        background: 'var(--bg-elevated)', borderRadius: 8,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        overflow: 'hidden',
      }}>
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span style={{ fontSize: 28, opacity: 0.2 }}>🖼</span>
        )}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{hint}</div>
      <label style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '6px 0', borderRadius: 6,
        background: uploading ? 'var(--bg-elevated)' : 'var(--accent)',
        color: uploading ? 'var(--text-muted)' : '#000',
        fontSize: 12, fontWeight: 600,
        cursor: uploading ? 'not-allowed' : 'pointer',
      }}>
        {uploading ? 'Uploading…' : current ? 'Replace' : 'Upload'}
        <input
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          disabled={uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUpload(file);
          }}
        />
      </label>
    </div>
  );
}
