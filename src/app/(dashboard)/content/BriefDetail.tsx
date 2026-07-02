'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

interface SceneBeat {
  narration: string;
  visual_description: string;
  b_roll_prompt: string;
  duration_seconds: number;
  on_screen_text?: string;
}

interface Brief {
  title?: string;
  hook_spoken?: string;
  hook_visual?: string;
  hook_image_prompt?: string;
  script_beats?: SceneBeat[];
  cta_spoken?: string;
  cta_visual?: string;
  description?: string;
  tags?: string[];
  pillar?: string;
  pain_point_addressed?: string;
  conversion_mechanism?: string;
  estimated_duration_seconds?: number;
  thumbnail_text?: string;
}

interface BRollPrompt {
  scene_index: number;
  prompt: string;
  negative_prompt: string;
}

interface EngineeredPrompts {
  hook_image_prompt_final?: string;
  outro_image_prompt_final?: string;
  broll_prompts_final?: BRollPrompt[];
  thumbnail_prompt_final?: string;
  estimated_quality_score?: number;
  prompt_warnings?: string[];
  elevenlabs_settings_override?: Record<string, number>;
}

interface SEOMetadata {
  title_optimised?: string;
  description_optimised?: string;
  hashtags?: string[];
  first_comment_hashtags?: string[];
  keyword_density_score?: number;
  predicted_reach_score?: number;
}

interface QualityReport {
  overall_score?: number;
  decision?: string;
  hook_frame?: { face_quality: number; authenticity: number; composition: number; artifact_score: number; blocking_issues: string[] };
  outro_frame?: { face_quality: number; authenticity: number; composition: number; artifact_score: number; blocking_issues: string[] };
  broll_frames?: Array<{ scene_index: number; relevance: number; quality: number; issues: string[] }>;
  warnings?: string[];
}

interface Props {
  briefId: string;
  brief: Brief;
  engineeredPrompts: EngineeredPrompts | null;
  seoMetadata: SEOMetadata | null;
  qualityReport: QualityReport | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
}

type RegenerationScope = 'voiceover' | 'images' | 'video' | 'all';

interface ImageSlot {
  key: string;
  label: string;
  imageType: 'hook' | 'outro' | 'broll';
  sceneIndex?: number;
  prompt: string;
  url: string;
}

export function BriefDetail({ briefId, brief, engineeredPrompts, seoMetadata, qualityReport, videoUrl, thumbnailUrl }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<'script' | 'prompts' | 'images' | 'seo' | 'qc' | 'video'>('script');
  const [editing, setEditing] = useState(false);
  const [editedBrief, setEditedBrief] = useState<Brief>({ ...brief });
  const [editedPrompts, setEditedPrompts] = useState<EngineeredPrompts>(engineeredPrompts ? { ...engineeredPrompts } : {});
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState<RegenerationScope | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [regenImageKey, setRegenImageKey] = useState<string | null>(null);
  const [pollingForVideo, setPollingForVideo] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Auto-refresh page every 5s while waiting for render to complete
  useEffect(() => {
    if (!pollingForVideo) { if (pollRef.current) clearInterval(pollRef.current); return; }
    pollRef.current = setInterval(() => router.refresh(), 5000);
    // Stop after 5 minutes max
    const timeout = setTimeout(() => setPollingForVideo(false), 5 * 60 * 1000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); clearTimeout(timeout); };
  }, [pollingForVideo, router]);

  // Stop polling when video URL arrives
  useEffect(() => {
    if (videoUrl && pollingForVideo) setPollingForVideo(false);
  }, [videoUrl, pollingForVideo]);

  // Use relative URLs to avoid SSR/client mismatch — Next.js serves from public/
  const baseImageUrl = `/generated/images/${briefId}`;
  const [imageSlots, setImageSlots] = useState<ImageSlot[]>(() => [
    {
      key: 'hook',
      label: 'Hook Frame (opening)',
      imageType: 'hook',
      prompt: engineeredPrompts?.hook_image_prompt_final ?? '',
      url: `${baseImageUrl}/hook.webp`,
    },
    ...(engineeredPrompts?.broll_prompts_final ?? []).map((b) => ({
      key: `broll_${b.scene_index}`,
      label: `Scene ${b.scene_index + 1} B-Roll`,
      imageType: 'broll' as const,
      sceneIndex: b.scene_index,
      prompt: b.prompt,
      url: `${baseImageUrl}/broll_${b.scene_index}.webp`,
    })),
    {
      key: 'outro',
      label: 'Outro Frame (closing)',
      imageType: 'outro',
      prompt: engineeredPrompts?.outro_image_prompt_final ?? '',
      url: `${baseImageUrl}/outro.webp`,
    },
  ]);

  const TABS = [
    { id: 'script' as const, label: 'Script' },
    { id: 'prompts' as const, label: 'Prompts' },
    { id: 'images' as const, label: 'Images' },
    { id: 'seo' as const, label: 'SEO' },
    { id: 'qc' as const, label: 'QC Report' },
    ...(videoUrl ? [{ id: 'video' as const, label: '▶ Video' }] : []),
  ];

  async function handleSave() {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brief: editedBrief, engineeredPrompts: editedPrompts }),
      });
      if (!res.ok) throw new Error('Save failed');
      setStatusMsg({ text: 'Saved successfully', ok: true });
      setEditing(false);
    } catch {
      setStatusMsg({ text: 'Save failed — try again', ok: false });
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerate(scope: RegenerationScope) {
    setSaving(true);
    setStatusMsg(null);

    // Save edits first if in edit mode
    if (editing) {
      const saveRes = await fetch(`/api/briefs/${briefId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brief: editedBrief, engineeredPrompts: editedPrompts }),
      });
      if (!saveRes.ok) {
        setStatusMsg({ text: 'Save failed before regeneration', ok: false });
        setSaving(false);
        return;
      }
    }

    setRegenerating(scope);
    setSaving(false);

    try {
      const res = await fetch(`/api/briefs/${briefId}/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      if (!res.ok) throw new Error('Regeneration failed');
      if (scope === 'video') {
        setStatusMsg({ text: 'Re-rendering video — this page will update automatically when done', ok: true });
        setPollingForVideo(true);
        setTab('video');
      } else {
        setStatusMsg({ text: `Regenerating ${scope} — check back in a minute`, ok: true });
      }
      setEditing(false);
    } catch {
      setStatusMsg({ text: 'Regeneration failed — try again', ok: false });
    } finally {
      setRegenerating(null);
    }
  }

  async function handleUploadImage(slot: ImageSlot, file: File) {
    setRegenImageKey(slot.key);
    setStatusMsg(null);
    try {
      const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase();
      const isVideo = ['mp4', 'webm', 'mov', 'avi', 'm4v', 'mkv'].includes(ext);

      // Videos keep their extension; images are normalised to .webp server-side
      const saveName = slot.key + '.' + ext;
      const fd = new FormData();
      fd.append('file', file);
      fd.append('fileName', saveName);
      const res = await fetch(`/api/briefs/${briefId}/replace-image`, { method: 'POST', body: fd });
      const data = await res.json() as { ok: boolean; imageUrl?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? 'Upload failed');
      setImageSlots((prev) => prev.map((s) => s.key === slot.key ? { ...s, url: data.imageUrl! } : s));
      setStatusMsg({ text: `${slot.label} replaced with your image`, ok: true });
    } catch (e) {
      setStatusMsg({ text: `Upload failed: ${(e as Error).message}`, ok: false });
    } finally {
      setRegenImageKey(null);
    }
  }

  function moveSlot(key: string, dir: -1 | 1) {
    setImageSlots((prev) => {
      // Only reorder broll slots, keep hook first and outro last
      const broll = prev.filter((s) => s.imageType === 'broll');
      const idx = broll.findIndex((s) => s.key === key);
      if (idx < 0) return prev;
      const newIdx = idx + dir;
      if (newIdx < 0 || newIdx >= broll.length) return prev;
      const reordered = [...broll];
      [reordered[idx], reordered[newIdx]] = [reordered[newIdx]!, reordered[idx]!];
      return [prev[0]!, ...reordered, prev[prev.length - 1]!];
    });
  }

  async function handleSaveOrderAndRerender() {
    // Save new broll URL order into engineeredPrompts, then re-render
    const brollSlots = imageSlots.filter((s) => s.imageType === 'broll');
    const newBrollUrls = brollSlots.map((s) => s.url.split('?')[0]!); // strip cache buster
    // Persist order by saving as custom field in engineeredPrompts
    const updatedPrompts = {
      ...editedPrompts,
      broll_url_order: newBrollUrls,
    };
    await fetch(`/api/briefs/${briefId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ engineeredPrompts: updatedPrompts }),
    });
    await handleRegenerate('video');
  }

  async function handleRegenerateImage(slot: ImageSlot) {
    setRegenImageKey(slot.key);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}/regenerate-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageType: slot.imageType, sceneIndex: slot.sceneIndex, prompt: slot.prompt }),
      });
      const data = await res.json() as { ok: boolean; imageUrl?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? 'Failed');
      // Update the slot URL with cache-busting timestamp
      setImageSlots((prev) => prev.map((s) => s.key === slot.key ? { ...s, url: data.imageUrl! } : s));
      setStatusMsg({ text: `${slot.label} regenerated successfully`, ok: true });
    } catch (e) {
      setStatusMsg({ text: `Failed to regenerate ${slot.label}`, ok: false });
    } finally {
      setRegenImageKey(null);
    }
  }

  function updateSlotPrompt(key: string, prompt: string) {
    setImageSlots((prev) => prev.map((s) => s.key === key ? { ...s, prompt } : s));
  }

  function updateBeat(i: number, field: keyof SceneBeat, value: string | number) {
    const beats = [...(editedBrief.script_beats ?? [])] as SceneBeat[];
    beats[i] = { ...beats[i], [field]: value } as SceneBeat;
    setEditedBrief({ ...editedBrief, script_beats: beats });
  }

  function updateBroll(i: number, field: keyof BRollPrompt, value: string) {
    const prompts = [...(editedPrompts.broll_prompts_final ?? [])] as BRollPrompt[];
    prompts[i] = { ...prompts[i], [field]: value } as BRollPrompt;
    setEditedPrompts({ ...editedPrompts, broll_prompts_final: prompts });
  }

  const btnBase: React.CSSProperties = {
    padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 600,
    cursor: 'pointer', border: 'none',
  };

  return (
    <div style={{ marginTop: 12, border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg-elevated)', overflow: 'hidden' }}>

      {/* Tab bar + edit/regen controls */}
      <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '0 4px' }}>
        <div style={{ display: 'flex', flex: 1 }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: '9px 14px', background: 'transparent', border: 'none',
                borderBottom: tab === t.id ? '2px solid var(--accent)' : '2px solid transparent',
                color: tab === t.id ? 'var(--text-primary)' : 'var(--text-muted)',
                fontWeight: tab === t.id ? 600 : 400, fontSize: 12, cursor: 'pointer', marginBottom: -1,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Toolbar */}
        <div style={{ display: 'flex', gap: 6, padding: '0 8px' }}>
          {editing ? (
            <>
              <button
                onClick={() => { setEditing(false); setEditedBrief({ ...brief }); setEditedPrompts(engineeredPrompts ? { ...engineeredPrompts } : {}); }}
                style={{ ...btnBase, background: 'var(--bg-floating)', color: 'var(--text-muted)' }}
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                style={{ ...btnBase, background: 'var(--accent)', color: '#000', opacity: saving ? 0.6 : 1 }}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          ) : (
            <button
              onClick={() => setEditing(true)}
              style={{ ...btnBase, background: 'var(--bg-floating)', color: 'var(--text-secondary)' }}
            >
              ✏ Edit
            </button>
          )}

          <button
            onClick={() => handleRegenerate('all')}
            disabled={!!regenerating}
            style={{ ...btnBase, background: '#1A1A1A', color: 'var(--text-secondary)', border: '1px solid var(--border)', opacity: regenerating ? 0.6 : 1 }}
          >
            {regenerating === 'all' ? 'Starting…' : '↺ All'}
          </button>
        </div>
      </div>

      {/* Status message */}
      {statusMsg && (
        <div style={{
          padding: '8px 16px', fontSize: 12,
          background: statusMsg.ok ? '#0A2A1A' : '#2A0A0A',
          color: statusMsg.ok ? 'var(--accent)' : 'var(--danger)',
          borderBottom: '1px solid var(--border)',
        }}>
          {statusMsg.text}
        </div>
      )}

      <div style={{ padding: '16px 18px' }}>

        {/* ── Script Tab ─────────────────────────────────────────────────────── */}
        {tab === 'script' && (
          <div>
            <Section label="Hook (0–3s)" accent>
              <EditableField
                label="Spoken" value={editing ? editedBrief.hook_spoken : brief.hook_spoken}
                editing={editing}
                onChange={(v) => setEditedBrief({ ...editedBrief, hook_spoken: v })}
              />
              <Field label="Visual" value={brief.hook_visual} mono={false} />
              {brief.pain_point_addressed && <Field label="Pain Point" value={brief.pain_point_addressed} mono={false} />}
            </Section>

            {(editing ? editedBrief.script_beats : brief.script_beats)?.map((beat, i) => (
              <div key={i} style={{ marginBottom: 12, padding: '10px 12px', background: 'var(--bg-floating)', borderRadius: 8, borderLeft: '3px solid var(--border)' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Scene {i + 1} · {beat.duration_seconds}s
                </div>
                <EditableField
                  label="Narration" value={beat.narration}
                  editing={editing} rows={3}
                  onChange={(v) => updateBeat(i, 'narration', v)}
                />
                {!editing && (
                  <>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>Visual: {beat.visual_description}</div>
                    {beat.on_screen_text && <div style={{ fontSize: 11, color: 'var(--accent)', fontFamily: 'monospace' }}>[ON SCREEN] {beat.on_screen_text}</div>}
                  </>
                )}
              </div>
            ))}

            <Section label="Outro / CTA (final 5s)">
              <EditableField
                label="Spoken" value={editing ? editedBrief.cta_spoken : brief.cta_spoken}
                editing={editing}
                onChange={(v) => setEditedBrief({ ...editedBrief, cta_spoken: v })}
              />
              <Field label="Visual" value={brief.cta_visual} mono={false} />
              {brief.conversion_mechanism && <Field label="Conversion Mechanic" value={brief.conversion_mechanism} mono={false} />}
            </Section>

            {editing && (
              <RegenButton
                label="Save & Regenerate Voiceover"
                scope="voiceover"
                loading={regenerating === 'voiceover'}
                disabled={!!regenerating}
                onClick={() => handleRegenerate('voiceover')}
              />
            )}
          </div>
        )}

        {/* ── Prompts Tab ────────────────────────────────────────────────────── */}
        {tab === 'prompts' && (
          <div>
            {!engineeredPrompts ? (
              <Empty>No engineered prompts yet — PromptEngineerAgent hasn&apos;t run</Empty>
            ) : (
              <div>
                {engineeredPrompts.estimated_quality_score !== undefined && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Estimated quality score:</span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: (engineeredPrompts.estimated_quality_score ?? 0) >= 7 ? 'var(--accent)' : 'var(--warning)' }}>
                      {engineeredPrompts.estimated_quality_score}/10
                    </span>
                  </div>
                )}

                {engineeredPrompts.prompt_warnings && engineeredPrompts.prompt_warnings.length > 0 && (
                  <div style={{ padding: '10px 12px', background: '#2A1E0A', borderRadius: 8, marginBottom: 16, border: '1px solid #F5A62344' }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--warning)', marginBottom: 6 }}>Prompt Warnings</div>
                    {engineeredPrompts.prompt_warnings.map((w, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>• {w}</div>
                    ))}
                  </div>
                )}

                <Section label="Hook Frame">
                  <EditableField
                    label="Prompt"
                    value={editing ? editedPrompts.hook_image_prompt_final : engineeredPrompts.hook_image_prompt_final}
                    editing={editing} mono rows={3}
                    onChange={(v) => setEditedPrompts({ ...editedPrompts, hook_image_prompt_final: v })}
                  />
                </Section>

                <Section label="Outro Frame">
                  <EditableField
                    label="Prompt"
                    value={editing ? editedPrompts.outro_image_prompt_final : engineeredPrompts.outro_image_prompt_final}
                    editing={editing} mono rows={3}
                    onChange={(v) => setEditedPrompts({ ...editedPrompts, outro_image_prompt_final: v })}
                  />
                </Section>

                <Section label="Thumbnail">
                  <EditableField
                    label="Prompt"
                    value={editing ? editedPrompts.thumbnail_prompt_final : engineeredPrompts.thumbnail_prompt_final}
                    editing={editing} mono rows={2}
                    onChange={(v) => setEditedPrompts({ ...editedPrompts, thumbnail_prompt_final: v })}
                  />
                </Section>

                {(editing ? editedPrompts.broll_prompts_final : engineeredPrompts.broll_prompts_final)?.map((p, idx) => (
                  <div key={p.scene_index} style={{ marginBottom: 10, padding: '10px 12px', background: 'var(--bg-floating)', borderRadius: 8 }}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>Scene {p.scene_index + 1}</div>
                    <EditableField
                      label="Prompt" value={p.prompt}
                      editing={editing} mono rows={2}
                      onChange={(v) => updateBroll(idx, 'prompt', v)}
                    />
                    {editing && (
                      <EditableField
                        label="Negative" value={p.negative_prompt}
                        editing={editing} mono rows={1}
                        onChange={(v) => updateBroll(idx, 'negative_prompt', v)}
                      />
                    )}
                    {!editing && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>negative: {p.negative_prompt}</div>}
                  </div>
                ))}

                {editing && (
                  <RegenButton
                    label="Save & Regenerate Images"
                    scope="images"
                    loading={regenerating === 'images'}
                    disabled={!!regenerating}
                    onClick={() => handleRegenerate('images')}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Images Tab ─────────────────────────────────────────────────────── */}
        {tab === 'images' && (
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5 }}>
              Edit a prompt and click Regenerate, or upload your own image. Use ↑↓ to reorder b-roll scenes. Re-render when done.
            </div>
            {statusMsg && (
              <div style={{
                padding: '8px 12px', marginBottom: 12, borderRadius: 6, fontSize: 12,
                background: statusMsg.ok ? '#0A2A1A' : '#2A0A0A',
                color: statusMsg.ok ? 'var(--accent)' : '#FF6B6B',
                border: `1px solid ${statusMsg.ok ? '#0F4A2A' : '#4A1010'}`,
              }}>
                {statusMsg.text}
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {imageSlots.map((slot) => {
                const isLoading = regenImageKey === slot.key;
                const brollSlots = imageSlots.filter((s) => s.imageType === 'broll');
                const brollIdx = brollSlots.findIndex((s) => s.key === slot.key);
                const canMoveUp = slot.imageType === 'broll' && brollIdx > 0;
                const canMoveDown = slot.imageType === 'broll' && brollIdx < brollSlots.length - 1;
                return (
                  <div key={slot.key} style={{ background: 'var(--bg-floating)', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)' }}>
                    {/* Image / Video preview */}
                    <div style={{ position: 'relative', aspectRatio: '9/16', background: '#111', overflow: 'hidden' }}>
                      {/\.(mp4|webm|mov)(\?|$)/i.test(slot.url) ? (
                        <video
                          src={slot.url}
                          autoPlay
                          muted
                          loop
                          playsInline
                          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: isLoading ? 0.3 : 1, transition: 'opacity 0.2s' }}
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={slot.url}
                          alt={slot.label}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: isLoading ? 0.3 : 1, transition: 'opacity 0.2s' }}
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                        />
                      )}
                      {isLoading && (
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Generating…</div>
                        </div>
                      )}
                      <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(0,0,0,0.7)', padding: '2px 8px', borderRadius: 4, fontSize: 10, color: '#fff', fontWeight: 600 }}>
                        {slot.label}
                      </div>
                      {/* Up / Down arrows for b-roll only */}
                      {slot.imageType === 'broll' && (
                        <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <button
                            onClick={() => moveSlot(slot.key, -1)}
                            disabled={!canMoveUp}
                            title="Move up"
                            style={{
                              width: 24, height: 24, borderRadius: 4, border: 'none',
                              background: canMoveUp ? 'rgba(0,0,0,0.75)' : 'rgba(0,0,0,0.3)',
                              color: canMoveUp ? '#fff' : '#555',
                              fontSize: 12, cursor: canMoveUp ? 'pointer' : 'default',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}
                          >↑</button>
                          <button
                            onClick={() => moveSlot(slot.key, 1)}
                            disabled={!canMoveDown}
                            title="Move down"
                            style={{
                              width: 24, height: 24, borderRadius: 4, border: 'none',
                              background: canMoveDown ? 'rgba(0,0,0,0.75)' : 'rgba(0,0,0,0.3)',
                              color: canMoveDown ? '#fff' : '#555',
                              fontSize: 12, cursor: canMoveDown ? 'pointer' : 'default',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}
                          >↓</button>
                        </div>
                      )}
                    </div>

                    {/* Prompt editor + actions */}
                    <div style={{ padding: 12 }}>
                      <textarea
                        value={slot.prompt}
                        onChange={(e) => updateSlotPrompt(slot.key, e.target.value)}
                        rows={3}
                        style={{
                          width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--border)',
                          borderRadius: 6, padding: '7px 9px', color: 'var(--text-primary)', fontSize: 11,
                          fontFamily: 'monospace', resize: 'vertical', outline: 'none', boxSizing: 'border-box',
                          lineHeight: 1.45,
                        }}
                        onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                        onBlur={(e) => (e.target.style.borderColor = 'var(--border)')}
                      />
                      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                        <button
                          onClick={() => handleRegenerateImage(slot)}
                          disabled={isLoading || !!regenImageKey}
                          style={{
                            ...btnBase,
                            flex: 1,
                            background: isLoading ? '#1A1A1A' : 'var(--accent)',
                            color: isLoading ? 'var(--text-muted)' : '#000',
                            opacity: (!!regenImageKey && !isLoading) ? 0.5 : 1,
                          }}
                        >
                          {isLoading ? 'Generating…' : '↺ Regenerate'}
                        </button>

                        {/* Upload own image */}
                        <label
                          title="Upload your own image"
                          style={{
                            ...btnBase,
                            background: 'var(--bg-elevated)', color: 'var(--text-secondary)',
                            border: '1px solid var(--border)', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            opacity: (!!regenImageKey && !isLoading) ? 0.5 : 1,
                          }}
                        >
                          ↑ Upload
                          <input
                            type="file"
                            accept={slot.imageType === 'broll' ? undefined : 'image/*'}
                            style={{ display: 'none' }}
                            disabled={!!regenImageKey}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUploadImage(slot, file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Save order and re-render */}
            <div style={{ marginTop: 20 }}>
              <RegenButton
                label="↺ Save Order & Re-render Video"
                scope="video"
                loading={regenerating === 'video'}
                disabled={!!regenerating || !!regenImageKey}
                onClick={handleSaveOrderAndRerender}
              />
            </div>
          </div>
        )}

        {/* ── SEO Tab ────────────────────────────────────────────────────────── */}
        {tab === 'seo' && (
          <div>
            {!seoMetadata ? (
              <Empty>No SEO metadata yet — SEOOptimiserAgent hasn&apos;t run</Empty>
            ) : (
              <div>
                <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
                  {seoMetadata.keyword_density_score !== undefined && <Score label="Keyword density" value={seoMetadata.keyword_density_score} />}
                  {seoMetadata.predicted_reach_score !== undefined && <Score label="Predicted reach" value={seoMetadata.predicted_reach_score} />}
                </div>
                <Field label="Optimised title" value={seoMetadata.title_optimised} mono={false} />
                <Field label="Caption" value={seoMetadata.description_optimised} mono={false} />
                {seoMetadata.hashtags && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Hashtags</div>
                    <div style={{ fontSize: 12, color: 'var(--accent)', fontFamily: 'monospace', lineHeight: 1.8 }}>{seoMetadata.hashtags.join(' ')}</div>
                  </div>
                )}
                {seoMetadata.first_comment_hashtags && seoMetadata.first_comment_hashtags.length > 0 && (
                  <div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>First Comment</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'monospace', lineHeight: 1.8 }}>{seoMetadata.first_comment_hashtags.join(' ')}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── QC Tab ─────────────────────────────────────────────────────────── */}
        {tab === 'qc' && (
          <div>
            {!qualityReport ? (
              <Empty>No QC report yet — QualityControlAgent hasn&apos;t run</Empty>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                  <div style={{ fontSize: 32, fontWeight: 800, color: (qualityReport.overall_score ?? 0) >= 7 ? 'var(--accent)' : 'var(--warning)' }}>
                    {qualityReport.overall_score?.toFixed(1)}/10
                  </div>
                  <div style={{
                    fontSize: 12, fontWeight: 700, padding: '4px 12px', borderRadius: 100,
                    background: qualityReport.decision === 'approved' ? '#0A2A1A' : qualityReport.decision === 'approved_with_warnings' ? '#2A1E0A' : '#2A0A0A',
                    color: qualityReport.decision === 'approved' ? 'var(--accent)' : qualityReport.decision === 'approved_with_warnings' ? 'var(--warning)' : 'var(--danger)',
                  }}>
                    {qualityReport.decision?.replace(/_/g, ' ').toUpperCase()}
                  </div>
                </div>

                {[
                  { label: 'Hook Frame', frame: qualityReport.hook_frame },
                  { label: 'Outro Frame', frame: qualityReport.outro_frame },
                ].map(({ label, frame }) => frame && (
                  <div key={label} style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                      {[
                        { k: 'Face quality', v: frame.face_quality },
                        { k: 'Authenticity', v: frame.authenticity },
                        { k: 'Composition', v: frame.composition },
                        { k: 'Artifact score', v: frame.artifact_score },
                      ].map(({ k, v }) => (
                        <div key={k} style={{ background: 'var(--bg-floating)', borderRadius: 8, padding: '8px 10px', textAlign: 'center' }}>
                          <div style={{ fontSize: 16, fontWeight: 700, color: v >= 7 ? 'var(--accent)' : v >= 5 ? 'var(--warning)' : 'var(--danger)' }}>{v}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{k}</div>
                        </div>
                      ))}
                    </div>
                    {frame.blocking_issues.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        {frame.blocking_issues.map((issue, i) => (
                          <div key={i} style={{ fontSize: 11, color: 'var(--danger)', padding: '4px 0' }}>⚠ {issue}</div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {qualityReport.warnings && qualityReport.warnings.length > 0 && (
                  <div style={{ padding: '10px 12px', background: '#2A1E0A', borderRadius: 8, border: '1px solid #F5A62344' }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--warning)', marginBottom: 6 }}>Warnings</div>
                    {qualityReport.warnings.map((w, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>• {w}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Video Tab ──────────────────────────────────────────────────────── */}
        {tab === 'video' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            {pollingForVideo && (
              <div style={{ padding: '10px 16px', borderRadius: 8, background: '#0A2A1A', border: '1px solid #0F4A2A', fontSize: 12, color: 'var(--accent)', width: '100%', textAlign: 'center' }}>
                ⏳ Rendering… page refreshes automatically every 5s
              </div>
            )}
            {videoUrl ? (
              <>
                <video
                  src={videoUrl}
                  poster={thumbnailUrl ?? undefined}
                  controls
                  playsInline
                  preload="metadata"
                  style={{ maxHeight: 480, maxWidth: '100%', borderRadius: 10, background: '#000' }}
                >
                  <source src={videoUrl} type="video/mp4" />
                </video>

                <div style={{ display: 'flex', gap: 8 }}>
                  <a
                    href={videoUrl}
                    download
                    style={{ ...btnBase, background: 'var(--accent)', color: '#000', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
                  >
                    ↓ Download MP4
                  </a>
                  <button
                    onClick={() => handleRegenerate('video')}
                    disabled={!!regenerating}
                    style={{ ...btnBase, background: 'var(--bg-floating)', color: 'var(--text-secondary)', border: '1px solid var(--border)', opacity: regenerating ? 0.6 : 1 }}
                  >
                    {regenerating === 'video' ? 'Starting…' : '↺ Re-render Video'}
                  </button>
                </div>
              </>
            ) : (
              <Empty>No video yet — VideoProductionAgent hasn&apos;t completed</Empty>
            )}
          </div>
        )}

      </div>
    </div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────────────

function RegenButton({ label, scope, loading, disabled, onClick }: {
  label: string; scope: RegenerationScope; loading: boolean; disabled: boolean; onClick: () => void;
}) {
  void scope;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        marginTop: 12, width: '100%', padding: '9px 0', borderRadius: 8,
        background: loading ? 'var(--bg-floating)' : 'var(--accent)',
        color: loading ? 'var(--text-muted)' : '#000',
        border: 'none', fontSize: 12, fontWeight: 700,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.7 : 1,
      }}
    >
      {loading ? 'Starting regeneration…' : label}
    </button>
  );
}

function EditableField({ label, value, editing, onChange, mono = false, rows = 2 }: {
  label: string;
  value: string | undefined;
  editing: boolean;
  onChange: (v: string) => void;
  mono?: boolean;
  rows?: number;
}) {
  if (!editing && !value) return null;
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      {editing ? (
        <textarea
          value={value ?? ''}
          rows={rows}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: '100%', resize: 'vertical',
            background: 'var(--bg-floating)', border: '1px solid var(--accent)',
            borderRadius: 6, padding: '6px 8px',
            fontSize: 12, color: 'var(--text-primary)',
            fontFamily: mono ? 'monospace' : 'inherit',
            lineHeight: 1.6, boxSizing: 'border-box',
            outline: 'none',
          }}
        />
      ) : (
        <div style={{
          fontSize: 12, color: 'var(--text-secondary)',
          fontFamily: mono ? 'monospace' : 'inherit', lineHeight: 1.6,
          background: mono ? 'var(--bg-floating)' : 'transparent',
          padding: mono ? '6px 8px' : '0', borderRadius: mono ? 6 : 0,
        }}>
          {value}
        </div>
      )}
    </div>
  );
}

function Section({ label, children, accent }: { label: string; children: React.ReactNode; accent?: boolean }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{
        fontSize: 10, fontWeight: 600,
        color: accent ? 'var(--accent)' : 'var(--text-muted)',
        textTransform: 'uppercase', letterSpacing: '0.06em',
        marginBottom: 8, borderBottom: '1px solid var(--border)', paddingBottom: 6,
      }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string | undefined; mono: boolean }) {
  if (!value) return null;
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{
        fontSize: 12, color: 'var(--text-secondary)',
        fontFamily: mono ? 'monospace' : 'inherit', lineHeight: 1.6,
        background: mono ? 'var(--bg-floating)' : 'transparent',
        padding: mono ? '6px 8px' : '0', borderRadius: mono ? 6 : 0,
      }}>
        {value}
      </div>
    </div>
  );
}

function Score({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ background: 'var(--bg-floating)', borderRadius: 8, padding: '8px 14px', textAlign: 'center' }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: value >= 7 ? 'var(--accent)' : 'var(--warning)' }}>{value}/10</div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{label}</div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>{children}</div>
  );
}
