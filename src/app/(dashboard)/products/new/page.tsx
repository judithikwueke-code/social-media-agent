'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

// ─── Step Types ───────────────────────────────────────────────────────────────

interface FormData {
  // Step 1: Basics
  name: string;
  tagline: string;
  websiteUrl: string;
  niche: string;
  category: string;
  targetAudience: string;
  painPoints: string[];
  uniqueValueProps: string[];
  ctaText: string;
  pricingAnchor: string;

  // Step 2: Influencer
  influencerName: string;
  influencerBackstory: string;
  influencerSpeakingStyle: string;
  influencerVoiceId: string;

  // Step 3: Brand Voice
  brandTone: string;
  avoidPhrases: string[];
  signaturePhrases: string[];

  // Step 4: Content & Platforms
  trendKeywords: string[];
  subredditSources: string[];
  tiktokEnabled: boolean;
  tiktokHandle: string;
  instagramEnabled: boolean;
  instagramHandle: string;
}

const DEFAULTS: FormData = {
  name: '',
  tagline: '',
  websiteUrl: '',
  niche: '',
  category: '',
  targetAudience: '',
  painPoints: ['', '', ''],
  uniqueValueProps: ['', '', ''],
  ctaText: '',
  pricingAnchor: '',
  influencerName: '',
  influencerBackstory: '',
  influencerSpeakingStyle: 'direct, warm, conversational',
  influencerVoiceId: '',
  brandTone: 'bold, direct, no-BS',
  avoidPhrases: ['amazing', 'incredible', 'guru'],
  signaturePhrases: [],
  trendKeywords: [''],
  subredditSources: [''],
  tiktokEnabled: true,
  tiktokHandle: '',
  instagramEnabled: true,
  instagramHandle: '',
};

const STEPS = ['Product Basics', 'AI Influencer', 'Brand Voice', 'Platforms & Trends'];

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function NewProductPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormData>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function set<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function setListItem(key: 'painPoints' | 'uniqueValueProps' | 'trendKeywords' | 'subredditSources' | 'avoidPhrases' | 'signaturePhrases', index: number, value: string) {
    setForm((f) => {
      const arr = [...(f[key] as string[])];
      arr[index] = value;
      return { ...f, [key]: arr };
    });
  }

  function addListItem(key: 'painPoints' | 'uniqueValueProps' | 'trendKeywords' | 'subredditSources' | 'avoidPhrases' | 'signaturePhrases') {
    setForm((f) => ({ ...f, [key]: [...(f[key] as string[]), ''] }));
  }

  function removeListItem(key: 'painPoints' | 'uniqueValueProps' | 'trendKeywords' | 'subredditSources' | 'avoidPhrases' | 'signaturePhrases', index: number) {
    setForm((f) => {
      const arr = (f[key] as string[]).filter((_, i) => i !== index);
      return { ...f, [key]: arr };
    });
  }

  async function handleSubmit() {
    setSaving(true);
    setError('');

    const payload = {
      ...form,
      painPoints: form.painPoints.filter(Boolean),
      uniqueValueProps: form.uniqueValueProps.filter(Boolean),
      trendKeywords: form.trendKeywords.filter(Boolean),
      subredditSources: form.subredditSources.filter(Boolean),
      avoidPhrases: form.avoidPhrases.filter(Boolean),
      signaturePhrases: form.signaturePhrases.filter(Boolean),
      influencerVoiceSettings: { stability: 0.5, similarity_boost: 0.8, style: 0.3 },
      contentPillars: [
        { name: 'Education',    weight: 0.35, description: 'How the market actually works' },
        { name: 'Social Proof', weight: 0.25, description: 'Real results and transformations' },
        { name: 'Product Demo', weight: 0.20, description: 'Show the product solving the pain live' },
        { name: 'Trend Hijack', weight: 0.20, description: 'React to news and trends' },
      ],
      hookPreferences: {
        preferred: ['bold_claim', 'before_after', 'number_list', 'trend_hijack'],
        avoided: [],
      },
      videoConfig: {
        targetDurationSeconds: 30,
        aspectRatio: '9:16',
        brandColors: { primary: '#0A0A0A', accent: '#00C27C', text: '#FFFFFF' },
        fontDisplay: 'Syne',
        overlayStyle: 'minimal-dark',
        captionStyle: {
          position: 'bottom-20',
          highlightCurrentWord: true,
          highlightColor: '#00C27C',
          maxWordsPerLine: 6,
        },
      },
      tiktokPeakSlots: ['07:00', '12:00', '19:00', '21:00'],
      tiktokTimezone: 'Europe/London',
      instagramPeakSlots: ['08:00', '12:00', '17:00', '20:00'],
      instagramTimezone: 'Europe/London',
      coreTags: [`#${form.name.toLowerCase().replace(/\s+/g, '')}`],
      seedKeywords: form.trendKeywords.filter(Boolean),
      competitors: [],
      trendRegion: 'GB',
    };

    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json() as { id?: string; error?: string };

      if (!res.ok) {
        setError(data.error ?? 'Failed to create product');
        setSaving(false);
        return;
      }

      // Set this as the selected product cookie and go to product page
      document.cookie = `selectedProductId=${data.id ?? ''}; path=/; max-age=31536000`;
      router.push(`/products/${data.id ?? ''}`);
    } catch {
      setError('Network error — please try again');
      setSaving(false);
    }
  }

  const isLastStep = step === STEPS.length - 1;

  return (
    <div style={{ padding: '32px 40px', maxWidth: 760 }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>New Product</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
          Set up your product once — the pipeline generates and posts videos automatically every day.
        </p>
      </div>

      {/* Step indicators */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
        {STEPS.map((label, i) => (
          <div
            key={label}
            style={{
              flex: 1,
              padding: '6px 0',
              borderRadius: 6,
              background: i === step ? 'var(--accent)' : i < step ? 'rgba(0,194,124,0.2)' : 'var(--bg-elevated)',
              color: i === step ? '#000' : i < step ? 'var(--accent)' : 'var(--text-muted)',
              fontSize: 11,
              fontWeight: 600,
              textAlign: 'center' as const,
              cursor: i < step ? 'pointer' : 'default',
              transition: 'all 0.15s ease',
            }}
            onClick={() => { if (i < step) setStep(i); }}
          >
            {i + 1}. {label}
          </div>
        ))}
      </div>

      {/* Step content */}
      <div className="card" style={{ padding: '28px 32px', marginBottom: 24 }}>
        {step === 0 && <StepBasics form={form} set={set} setListItem={setListItem} addListItem={addListItem} removeListItem={removeListItem} />}
        {step === 1 && <StepInfluencer form={form} set={set} />}
        {step === 2 && <StepBrandVoice form={form} set={set} setListItem={setListItem} addListItem={addListItem} removeListItem={removeListItem} />}
        {step === 3 && <StepPlatforms form={form} set={set} setListItem={setListItem} addListItem={addListItem} removeListItem={removeListItem} />}
      </div>

      {/* Error */}
      {error && (
        <div style={{
          padding: '10px 14px', borderRadius: 8, marginBottom: 16,
          background: '#2A0A0A', border: '1px solid var(--danger)',
          fontSize: 13, color: 'var(--danger)',
        }}>
          {error}
        </div>
      )}

      {/* Navigation */}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        {step > 0 && (
          <button
            onClick={() => setStep((s) => s - 1)}
            style={{
              padding: '9px 20px', borderRadius: 8,
              background: 'var(--bg-elevated)', color: 'var(--text-secondary)',
              border: '1px solid var(--border)', fontSize: 13, fontWeight: 500, cursor: 'pointer',
            }}
          >
            Back
          </button>
        )}
        <button
          onClick={() => isLastStep ? handleSubmit() : setStep((s) => s + 1)}
          disabled={saving}
          style={{
            padding: '9px 24px', borderRadius: 8,
            background: 'var(--accent)', color: '#000',
            border: 'none', fontSize: 13, fontWeight: 700,
            cursor: saving ? 'not-allowed' : 'pointer',
            opacity: saving ? 0.7 : 1,
          }}
        >
          {saving ? 'Creating…' : isLastStep ? 'Create Product' : 'Next →'}
        </button>
      </div>
    </div>
  );
}

// ─── Step 1: Product Basics ───────────────────────────────────────────────────

function StepBasics({
  form, set, setListItem, addListItem, removeListItem,
}: {
  form: FormData;
  set: <K extends keyof FormData>(key: K, value: FormData[K]) => void;
  setListItem: (key: 'painPoints' | 'uniqueValueProps', index: number, value: string) => void;
  addListItem: (key: 'painPoints' | 'uniqueValueProps') => void;
  removeListItem: (key: 'painPoints' | 'uniqueValueProps', index: number) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SectionTitle>Product Identity</SectionTitle>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <Field label="Product Name *" hint="e.g. HireFlow">
          <Input value={form.name} onChange={(v) => set('name', v)} placeholder="HireFlow" />
        </Field>
        <Field label="Niche *" hint="e.g. career tech, fitness, SaaS">
          <Input value={form.niche} onChange={(v) => set('niche', v)} placeholder="career tech" />
        </Field>
      </div>

      <Field label="Tagline *" hint="One sentence — what you do and for whom">
        <Input value={form.tagline} onChange={(v) => set('tagline', v)} placeholder="Land your dream job in 30 days with AI" />
      </Field>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <Field label="Website URL *">
          <Input value={form.websiteUrl} onChange={(v) => set('websiteUrl', v)} placeholder="https://yourproduct.com" />
        </Field>
        <Field label="Category">
          <Input value={form.category} onChange={(v) => set('category', v)} placeholder="SaaS | AI Tools" />
        </Field>
      </div>

      <Field label="Target Audience *" hint="Be specific — age, situation, frustration">
        <Input value={form.targetAudience} onChange={(v) => set('targetAudience', v)} placeholder="Job seekers aged 22–45 frustrated with manual applications" />
      </Field>

      <SectionTitle>Sales Angles</SectionTitle>

      <Field label="CTA Text *" hint="What you want viewers to do">
        <Input value={form.ctaText} onChange={(v) => set('ctaText', v)} placeholder="Start Free — 3 tailored CVs on us" />
      </Field>

      <Field label="Pricing Anchor" hint="Shown in scripts to anchor value">
        <Input value={form.pricingAnchor} onChange={(v) => set('pricingAnchor', v)} placeholder="From £19/month" />
      </Field>

      <DynamicList
        label="Pain Points *"
        hint="What problems does your audience have? (3–5)"
        items={form.painPoints}
        onAdd={() => addListItem('painPoints')}
        onRemove={(i) => removeListItem('painPoints', i)}
        onChange={(i, v) => setListItem('painPoints', i, v)}
        placeholder="e.g. Getting ghosted after mass applying"
      />

      <DynamicList
        label="Unique Value Props *"
        hint="What makes your product special? (3–5)"
        items={form.uniqueValueProps}
        onAdd={() => addListItem('uniqueValueProps')}
        onRemove={(i) => removeListItem('uniqueValueProps', i)}
        onChange={(i, v) => setListItem('uniqueValueProps', i, v)}
        placeholder="e.g. AI tailors your CV to every job in 60 seconds"
      />
    </div>
  );
}

// ─── Step 2: AI Influencer ────────────────────────────────────────────────────

function StepInfluencer({
  form, set,
}: {
  form: FormData;
  set: <K extends keyof FormData>(key: K, value: FormData[K]) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SectionTitle>AI Influencer Persona</SectionTitle>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: -12 }}>
        This character will appear in every video hook and outro. Give them a name, a backstory, and a voice.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <Field label="Persona Name *" hint="e.g. Jordan, Alex, Maya">
          <Input value={form.influencerName} onChange={(v) => set('influencerName', v)} placeholder="Jordan" />
        </Field>
        <Field label="ElevenLabs Voice ID *" hint="Get from elevenlabs.io → Voices">
          <Input value={form.influencerVoiceId} onChange={(v) => set('influencerVoiceId', v)} placeholder="pNInz6obpgDQGcFmaJgB" />
        </Field>
      </div>

      <Field label="Backstory *" hint="1–2 sentences — their credibility story">
        <Textarea
          value={form.influencerBackstory}
          onChange={(v) => set('influencerBackstory', v)}
          placeholder="Career strategist who went from 200 rejections to a 6-figure offer using AI tools"
          rows={3}
        />
      </Field>

      <Field label="Speaking Style *" hint="Describe their communication style">
        <Input
          value={form.influencerSpeakingStyle}
          onChange={(v) => set('influencerSpeakingStyle', v)}
          placeholder="direct, warm, slightly sarcastic about corporate BS"
        />
      </Field>

      <div className="card" style={{ padding: '14px 16px', background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Reference Photo</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          After creating the product, upload a reference photo for the AI influencer on the product page.
          This photo defines the consistent face that appears in every video.
          Use a high-quality portrait — front-facing, good lighting.
        </div>
      </div>
    </div>
  );
}

// ─── Step 3: Brand Voice ──────────────────────────────────────────────────────

function StepBrandVoice({
  form, set, setListItem, addListItem, removeListItem,
}: {
  form: FormData;
  set: <K extends keyof FormData>(key: K, value: FormData[K]) => void;
  setListItem: (key: 'avoidPhrases' | 'signaturePhrases', index: number, value: string) => void;
  addListItem: (key: 'avoidPhrases' | 'signaturePhrases') => void;
  removeListItem: (key: 'avoidPhrases' | 'signaturePhrases', index: number) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SectionTitle>Brand Voice</SectionTitle>

      <Field label="Brand Tone *" hint="How should the content feel?">
        <Input value={form.brandTone} onChange={(v) => set('brandTone', v)} placeholder="bold, empowering, direct, no-BS" />
      </Field>

      <DynamicList
        label="Phrases to AVOID"
        hint="Words that feel off-brand or overused in your niche"
        items={form.avoidPhrases}
        onAdd={() => addListItem('avoidPhrases')}
        onRemove={(i) => removeListItem('avoidPhrases', i)}
        onChange={(i, v) => setListItem('avoidPhrases', i, v)}
        placeholder="e.g. hustle, grind, guru"
      />

      <DynamicList
        label="Signature Phrases"
        hint="Phrases unique to your brand that should appear naturally"
        items={form.signaturePhrases}
        onAdd={() => addListItem('signaturePhrases')}
        onRemove={(i) => removeListItem('signaturePhrases', i)}
        onChange={(i, v) => setListItem('signaturePhrases', i, v)}
        placeholder="e.g. work smarter, land the role"
      />
    </div>
  );
}

// ─── Step 4: Platforms & Trends ───────────────────────────────────────────────

function StepPlatforms({
  form, set, setListItem, addListItem, removeListItem,
}: {
  form: FormData;
  set: <K extends keyof FormData>(key: K, value: FormData[K]) => void;
  setListItem: (key: 'trendKeywords' | 'subredditSources', index: number, value: string) => void;
  addListItem: (key: 'trendKeywords' | 'subredditSources') => void;
  removeListItem: (key: 'trendKeywords' | 'subredditSources', index: number) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SectionTitle>Platforms</SectionTitle>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="card" style={{ padding: '14px 16px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={form.tiktokEnabled}
              onChange={(e) => set('tiktokEnabled', e.target.checked)}
              style={{ accentColor: 'var(--accent)', width: 15, height: 15 }}
            />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#7B93FF' }}>TikTok</span>
          </label>
          {form.tiktokEnabled && (
            <Input value={form.tiktokHandle} onChange={(v) => set('tiktokHandle', v)} placeholder="@yourhandle" />
          )}
        </div>

        <div className="card" style={{ padding: '14px 16px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={form.instagramEnabled}
              onChange={(e) => set('instagramEnabled', e.target.checked)}
              style={{ accentColor: 'var(--accent)', width: 15, height: 15 }}
            />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#E879F9' }}>Instagram</span>
          </label>
          {form.instagramEnabled && (
            <Input value={form.instagramHandle} onChange={(v) => set('instagramHandle', v)} placeholder="@yourhandle" />
          )}
        </div>
      </div>

      <SectionTitle>Trend Scouting</SectionTitle>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: -12 }}>
        The TrendScoutAgent scans Reddit and Google Trends every 4 hours for content ideas.
      </p>

      <DynamicList
        label="Trend Keywords *"
        hint="What topics should the agent watch for? (3–8 keywords)"
        items={form.trendKeywords}
        onAdd={() => addListItem('trendKeywords')}
        onRemove={(i) => removeListItem('trendKeywords', i)}
        onChange={(i, v) => setListItem('trendKeywords', i, v)}
        placeholder="e.g. AI job search, resume tips"
      />

      <DynamicList
        label="Subreddit Sources"
        hint="Where does your audience hang out? (e.g. r/jobs)"
        items={form.subredditSources}
        onAdd={() => addListItem('subredditSources')}
        onRemove={(i) => removeListItem('subredditSources', i)}
        onChange={(i, v) => setListItem('subredditSources', i, v)}
        placeholder="e.g. r/jobs"
      />
    </div>
  );
}

// ─── Shared UI Components ─────────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 11, fontWeight: 700, letterSpacing: '0.07em',
      textTransform: 'uppercase' as const,
      color: 'var(--text-muted)', borderBottom: '1px solid var(--border)',
      paddingBottom: 8,
    }}>
      {children}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
        {label}
        {hint && <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 6 }}>— {hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Input({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{
        width: '100%',
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        borderRadius: 6,
        padding: '7px 10px',
        color: 'var(--text-primary)',
        fontSize: 13,
        outline: 'none',
        boxSizing: 'border-box' as const,
      }}
      onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
      onBlur={(e) => (e.target.style.borderColor = 'var(--border)')}
    />
  );
}

function Textarea({ value, onChange, placeholder, rows = 3 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      style={{
        width: '100%',
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        borderRadius: 6,
        padding: '7px 10px',
        color: 'var(--text-primary)',
        fontSize: 13,
        outline: 'none',
        resize: 'vertical' as const,
        fontFamily: 'inherit',
        boxSizing: 'border-box' as const,
      }}
      onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
      onBlur={(e) => (e.target.style.borderColor = 'var(--border)')}
    />
  );
}

function DynamicList({
  label, hint, items, onAdd, onRemove, onChange, placeholder,
}: {
  label: string;
  hint?: string;
  items: string[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onChange: (index: number, value: string) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((item, i) => (
          <div key={i} style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              value={item}
              onChange={(e) => onChange(i, e.target.value)}
              placeholder={placeholder}
              style={{
                flex: 1,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: '7px 10px',
                color: 'var(--text-primary)',
                fontSize: 13,
                outline: 'none',
              }}
              onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
              onBlur={(e) => (e.target.style.borderColor = 'var(--border)')}
            />
            {items.length > 1 && (
              <button
                onClick={() => onRemove(i)}
                style={{
                  padding: '0 10px',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: 16,
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}
        <button
          onClick={onAdd}
          style={{
            alignSelf: 'flex-start',
            padding: '4px 12px',
            background: 'transparent',
            border: '1px dashed var(--border)',
            borderRadius: 6,
            color: 'var(--text-muted)',
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          + Add
        </button>
      </div>
    </Field>
  );
}
