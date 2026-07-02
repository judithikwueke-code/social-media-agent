import fs from 'fs';
import nodePath from 'path';
import https from 'https';
import type { EngineeredBRollPrompt, EngineeredPrompts, SceneBeat } from '@/types/content';

const PROBLEM_KEYWORDS = [
  'mould', 'mold', 'dirty', 'stain', 'problem', 'before', 'damage', 'mess',
  'gross', 'broken', 'leak', 'old', 'worn', 'issue', 'clog', 'bacteria',
  'grime', 'smell', 'odour', 'odor', 'filth', 'buildup', 'residue',
];

// ─── Replicate polling helper ─────────────────────────────────────────────────
async function pollReplicatePrediction(id: string, apiKey: string, timeoutSecs: number): Promise<string | null> {
  const deadline = Date.now() + timeoutSecs * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const result = await new Promise<{ status: string; output?: string[] | string; error?: string }>((resolve, reject) => {
      const req = https.request({
        hostname: 'api.replicate.com',
        path: `/v1/predictions/${id}`,
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          try { resolve(JSON.parse(data) as { status: string; output?: string[] | string; error?: string }); }
          catch { reject(new Error('Parse error')); }
        });
      });
      req.on('error', reject);
      req.end();
    });

    if (result.status === 'succeeded') {
      const out = result.output;
      return Array.isArray(out) ? (out[0] ?? null) : (out ?? null);
    }
    if (result.status === 'failed' || result.status === 'canceled') {
      console.warn(`[replicate] Prediction ${id} ${result.status}:`, result.error ?? '');
      return null;
    }
  }
  console.warn(`[replicate] Prediction ${id} timed out after ${timeoutSecs}s`);
  return null;
}

async function downloadUrl(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const req = https.request({
      hostname: parsedUrl.hostname,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'GET',
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    req.setTimeout(60_000, () => { req.destroy(); reject(new Error('Download timeout')); });
    req.end();
  });
}

// ─── Image generation via Pollinations.ai (free, no API key required) ───────
async function generateWithFluxSchnell(prompt: string, _steps = 8): Promise<Buffer | null> {
  try {
    const encoded = encodeURIComponent(prompt);
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encoded}?width=576&height=1024&model=flux&nologo=true&seed=${seed}`;
    console.log('[pollinations] Generating image for prompt:', prompt.slice(0, 80));
    const buf = await downloadUrl(url);
    if (buf.length < 5000) {
      console.warn('[pollinations] Response too small — likely an error page, skipping');
      return null;
    }
    return buf;
  } catch (err) {
    console.warn('[pollinations] Image generation failed:', (err as Error).message);
    return null;
  }
}

// ─── Batch B-Roll — uploaded images first, Flux Schnell fallback ──────────────
export async function generateAllBRollFrames(
  engineeredPrompts: EngineeredPrompts,
  productImageUrls: string[] = [],
  scriptBeats?: SceneBeat[],
  beforeProblemUrls: string[] = [],
): Promise<(Buffer | null)[]> {
  const prompts = engineeredPrompts.broll_prompts_final;
  let productIdx = 0;
  let problemIdx = 0;
  const results: (Buffer | null)[] = [];

  for (let i = 0; i < prompts.length; i++) {
    const promptData = prompts[i]!;
    const beat = scriptBeats?.[i];
    const text = [
      (promptData as EngineeredBRollPrompt).prompt,
      beat?.narration,
      beat?.visual_description,
      beat?.b_roll_prompt,
    ].filter(Boolean).join(' ').toLowerCase();

    const isProblemScene = PROBLEM_KEYWORDS.some((kw) => text.includes(kw));

    const aiPrompt = (promptData as EngineeredBRollPrompt).prompt;

    if (isProblemScene) {
      // Problem scenes: use before/problem image if available, else AI-generate the problem
      if (problemIdx < beforeProblemUrls.length) {
        const url = beforeProblemUrls[problemIdx++]!;
        try { results.push(await downloadImage(url)); continue; }
        catch { console.warn('[replicate] Could not load before_problem image:', url); }
      }
      // No before/problem image — generate the problem scene with AI
      if (aiPrompt) {
        const hasPeople = /person|hand|holding|woman|man|face|finger/i.test(aiPrompt);
        console.log(`[replicate] Generating problem b-roll scene ${i + 1}/${prompts.length} with Flux Schnell`);
        results.push(await generateWithFluxSchnell(aiPrompt, hasPeople ? 12 : 8));
      } else {
        results.push(null);
      }
      continue;
    }

    // Non-problem scene: prefer uploaded product image, else AI-generate
    if (productIdx < productImageUrls.length) {
      const url = productImageUrls[productIdx++]!;
      try { results.push(await downloadImage(url)); continue; }
      catch { console.warn('[replicate] Could not load product image:', url); }
    }

    // No uploaded image — generate with Flux Schnell
    if (aiPrompt) {
      const hasPeople = /person|hand|holding|woman|man|face|finger/i.test(aiPrompt);
      const steps = hasPeople ? 12 : 8;
      console.log(`[replicate] Generating b-roll scene ${i + 1}/${prompts.length} with Flux Schnell (${steps} steps)`);
      const buf = await generateWithFluxSchnell(aiPrompt, steps);
      results.push(buf);
    } else {
      console.warn('[replicate] No prompt or image for scene', i, '— skipping');
      results.push(null);
    }
  }

  return results;
}

// ─── Generic download (reads from disk for local URLs) ────────────────────────
export async function downloadImage(url: string): Promise<Buffer> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const isLocal =
    url.startsWith('http://localhost') ||
    url.startsWith('http://127.0.0.1') ||
    url.startsWith(appUrl);

  if (isLocal) {
    const relativePath = url
      .replace(appUrl, '')
      .replace(/^https?:\/\/localhost:\d+/, '')
      .replace(/^\/api\/generated\//, 'generated/')
      .replace(/^\//, '');
    const localPath = nodePath.join(process.cwd(), 'public', relativePath);
    if (fs.existsSync(localPath)) return fs.readFileSync(localPath);
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Failed to download image: ${response.statusText}`);
  return Buffer.from(await response.arrayBuffer());
}
