'use client';

import { useState } from 'react';

interface TriggerResult {
  ok: boolean;
  message: string;
  topic: string;
  mockVideo: boolean;
  dryRun: boolean;
  signalId: string;
  note: string;
  productName?: string;
}

export function TriggerButton({ productId }: { productId?: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [result, setResult] = useState<TriggerResult | null>(null);
  const [topic, setTopic] = useState('');
  const [referenceVideoUrl, setReferenceVideoUrl] = useState('');
  const [open, setOpen] = useState(false);

  async function handleTrigger() {
    setState('loading');
    setResult(null);
    try {
      const res = await fetch('/api/pipeline/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: productId ?? undefined,
          topic: topic.trim() || undefined,
          referenceVideoUrl: referenceVideoUrl.trim() || undefined,
        }),
      });
      const data = (await res.json()) as TriggerResult;

      if (!res.ok) {
        setState('error');
        setResult(data);
      } else {
        setState('success');
        setResult(data);
        setOpen(false);
        // Refresh the page after 2s to show updated pipeline
        setTimeout(() => window.location.reload(), 2000);
      }
    } catch {
      setState('error');
      setResult({ ok: false, message: 'Network error — is the server running?', topic: '', mockVideo: false, dryRun: false, signalId: '', note: '' });
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '9px 18px',
          background: 'var(--accent)', color: '#000',
          fontWeight: 700, fontSize: 13,
          borderRadius: 8, border: 'none', cursor: 'pointer',
          transition: 'opacity 0.15s ease',
        }}
        onMouseOver={(e) => (e.currentTarget.style.opacity = '0.88')}
        onMouseOut={(e) => (e.currentTarget.style.opacity = '1')}
      >
        <span style={{ fontSize: 16 }}>▶</span>
        Run Pipeline
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 8px)', right: 0,
          width: 340,
          background: 'var(--bg-floating)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 20,
          zIndex: 100,
          boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
        }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>Run Full Pipeline</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.5 }}>
            Fires TrendScout → ContentBrief → PromptEngineer → SEO → Scheduler → VideoProduction → QC
          </div>

          {/* Mode indicators */}
          <ModeRow label="MOCK_VIDEO" active={true} description="Placeholder assets — no Replicate/ElevenLabs/Remotion spend" />
          <ModeRow label="DRY_RUN" active={true} description="No posting — marks schedule as posted without platform API" />

          {/* Reference video URL */}
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Reference video URL <span style={{ color: 'var(--accent)', fontWeight: 700 }}>optional</span>
            </label>
            <input
              type="url"
              value={referenceVideoUrl}
              onChange={(e) => setReferenceVideoUrl(e.target.value)}
              placeholder="TikTok / Instagram / YouTube URL"
              style={{
                width: '100%',
                background: 'var(--bg-elevated)',
                border: `1px solid ${referenceVideoUrl ? 'var(--accent)' : 'var(--border)'}`,
                borderRadius: 6,
                padding: '8px 10px',
                color: 'var(--text-primary)',
                fontSize: 12,
                outline: 'none',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
              onBlur={(e) => (e.target.style.borderColor = referenceVideoUrl ? 'var(--accent)' : 'var(--border)')}
            />
            {referenceVideoUrl && (
              <div style={{ fontSize: 11, color: 'var(--accent)', marginTop: 5, lineHeight: 1.4 }}>
                ✓ VideoAnalysisAgent will mirror this video&apos;s style using your product
              </div>
            )}
          </div>

          {/* Topic override */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Topic override (optional)
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={`e.g. "sink staying clean for months"`}
              style={{
                width: '100%',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: '8px 10px',
                color: 'var(--text-primary)',
                fontSize: 12,
                outline: 'none',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
              onBlur={(e) => (e.target.style.borderColor = 'var(--border)')}
            />
          </div>

          {/* Result feedback */}
          {result && (
            <div style={{
              padding: '10px 12px', borderRadius: 8, marginBottom: 12,
              background: result.ok ? '#0A2A1A' : '#2A0A0A',
              border: `1px solid ${result.ok ? 'var(--accent)' : 'var(--danger)'}`,
              fontSize: 12,
              color: result.ok ? 'var(--accent)' : 'var(--danger)',
            }}>
              {result.message}
              {result.ok && (
                <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>{result.note}</div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={handleTrigger}
              disabled={state === 'loading'}
              style={{
                flex: 1, padding: '9px 0',
                background: 'var(--accent)', color: '#000',
                fontWeight: 700, fontSize: 13,
                borderRadius: 8, border: 'none', cursor: state === 'loading' ? 'not-allowed' : 'pointer',
                opacity: state === 'loading' ? 0.7 : 1,
              }}
            >
              {state === 'loading' ? 'Triggering…' : 'Confirm & Trigger'}
            </button>
            <button
              onClick={() => { setOpen(false); setState('idle'); setResult(null); }}
              style={{
                padding: '9px 16px',
                background: 'var(--bg-elevated)', color: 'var(--text-secondary)',
                fontWeight: 500, fontSize: 13,
                borderRadius: 8, border: '1px solid var(--border)', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ModeRow({ label, active, description }: { label: string; active: boolean; description: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
      <div style={{
        marginTop: 1, flexShrink: 0,
        padding: '2px 7px', borderRadius: 4,
        background: active ? '#0A2A1A' : '#2A0A0A',
        color: active ? 'var(--accent)' : 'var(--danger)',
        fontSize: 10, fontWeight: 700,
        fontFamily: 'monospace',
      }}>
        {label}={active ? 'true' : 'false'}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>{description}</div>
    </div>
  );
}
