/**
 * B-roll video clip animation via Replicate Stable Video Diffusion (image-to-video).
 *
 * Enabled with ANIMATE_BROLL=true in .env.
 * Animates each b-roll image into a short ~2s clip at 6fps.
 * Falls back gracefully to static images if SVD fails or is disabled.
 */

import https from 'https';
import fs from 'fs';
import path from 'path';

const SVD_MODEL_VERSION = 'stability-ai/stable-video-diffusion';

function getReplicateKey(): string {
  const key = process.env.REPLICATE_API_KEY;
  if (!key) throw new Error('REPLICATE_API_KEY env var is not set');
  return key;
}

async function pollPrediction(id: string, apiKey: string, timeoutSecs = 180): Promise<string | null> {
  const deadline = Date.now() + timeoutSecs * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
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
      console.warn(`[SVD] Prediction ${id} ${result.status}:`, result.error ?? '');
      return null;
    }
  }
  console.warn(`[SVD] Prediction ${id} timed out after ${timeoutSecs}s`);
  return null;
}

// ─── Image-to-Video via Replicate Stable Video Diffusion ─────────────────────
export async function generateVideoClip(_prompt: string, imageUrl?: string): Promise<Buffer | null> {
  if (process.env.ANIMATE_BROLL !== 'true') return null;
  if (!imageUrl) {
    console.warn('[SVD] No imageUrl provided — skipping animation');
    return null;
  }

  const apiKey = getReplicateKey();

  try {
    const predId = await new Promise<string>((resolve, reject) => {
      const body = JSON.stringify({
        input: {
          input_image: imageUrl,
          sizing_strategy: 'maintain_aspect_ratio',
          frames_per_second: 6,
          video_length: '14_frames_with_svd',
          motion_bucket_id: 127,
          cond_aug: 0.02,
        },
      });

      const req = https.request({
        hostname: 'api.replicate.com',
        path: `/v1/models/${SVD_MODEL_VERSION}/predictions`,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data) as { id: string; error?: string };
            if (parsed.error) return reject(new Error(parsed.error));
            resolve(parsed.id);
          } catch {
            reject(new Error(`Parse error: ${data.slice(0, 200)}`));
          }
        });
      });
      req.on('error', reject);
      req.write(body);
      req.end();
    });

    console.log(`[SVD] Prediction ${predId} created — polling...`);
    const outputUrl = await pollPrediction(predId, apiKey);
    if (!outputUrl) return null;

    // Download video buffer
    const buf = await new Promise<Buffer>((resolve, reject) => {
      const parsed = new URL(outputUrl);
      const req = https.request({
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: 'GET',
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      });
      req.on('error', reject);
      req.setTimeout(120_000, () => { req.destroy(); reject(new Error('Download timeout')); });
      req.end();
    });

    console.log(`[SVD] Video clip downloaded (${Math.round(buf.length / 1024)}KB)`);
    return buf;
  } catch (err) {
    console.warn('[SVD] Clip generation failed (falling back to static image):', (err as Error).message);
    return null;
  }
}

// ─── Kept for backward compatibility ─────────────────────────────────────────
export async function animateImage(
  _imageBuffer: Buffer,
  prompt: string,
  _filename?: string,
  imageUrl?: string,
): Promise<Buffer | null> {
  return generateVideoClip(prompt, imageUrl);
}

export function buildMotionPrompt(sceneDescription: string, productName: string): string {
  return `${sceneDescription} — ${productName} product video, cinematic quality, professional lighting`;
}

export function saveClip(buffer: Buffer, briefId: string, index: number): string {
  const dir = path.join(process.cwd(), 'public', 'generated', 'clips', briefId);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `broll_${index}.mp4`);
  fs.writeFileSync(filePath, buffer);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  return `${appUrl}/generated/clips/${briefId}/broll_${index}.mp4`;
}
