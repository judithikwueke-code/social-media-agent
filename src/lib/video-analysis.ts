import { execSync, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { z } from 'zod';
import { claudeClient } from '@/lib/claude';

export interface VideoStyleAnalysis {
  hook_structure: string;        // How the hook opens — what's on screen, what's said
  hook_pattern: string;          // bold_claim | before_after | curiosity_gap | etc.
  pacing: string;                // Cut rate, scene lengths
  scene_count: number;           // Number of distinct scenes detected
  broll_style: string;           // What the b-roll looks like — close-ups, lifestyle, demo
  text_overlay_style: string;    // Font weight, position, color treatment
  caption_style: string;         // How captions appear if present
  energy: string;                // Energy level and emotional tone
  cta_structure: string;         // How the CTA is delivered
  filming_style: string;         // Handheld, stabilised, selfie-mode, etc.
  color_grade: string;           // Warm/cool, saturated/muted, etc.
  raw_summary: string;           // One-paragraph summary for the AI brief prompt
}

// ── Check yt-dlp is available ─────────────────────────────────────────────────
export function checkYtDlp(): boolean {
  try {
    execSync('yt-dlp --version', { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

// ── Check ffmpeg is available ─────────────────────────────────────────────────
export function checkFfmpeg(): boolean {
  try {
    execSync('ffmpeg -version', { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

// ── Download video to a temp dir via yt-dlp ───────────────────────────────────
export async function downloadVideo(url: string, tempDir: string): Promise<string> {
  const outputTemplate = path.join(tempDir, 'video.%(ext)s');

  const result = spawnSync(
    'yt-dlp',
    [
      url,
      '-o', outputTemplate,
      '--format', 'mp4/best[ext=mp4]/best',
      '--no-playlist',
      '--max-filesize', '200m',
      '--quiet',
    ],
    { encoding: 'utf8', timeout: 120_000 }
  );

  if (result.status !== 0) {
    throw new Error(`yt-dlp failed: ${result.stderr || result.stdout}`);
  }

  // Find the downloaded file
  const files = fs.readdirSync(tempDir).filter((f) => f.startsWith('video.'));
  if (!files.length) throw new Error('yt-dlp completed but no video file found');
  return path.join(tempDir, files[0]!);
}

// ── Get video duration via ffprobe ────────────────────────────────────────────
function getVideoDuration(videoPath: string): number {
  try {
    const result = spawnSync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', videoPath],
      { encoding: 'utf8', timeout: 15_000 }
    );
    const info = JSON.parse(result.stdout) as { format?: { duration?: string } };
    return parseFloat(info.format?.duration ?? '30');
  } catch {
    return 30;
  }
}

// ── Extract frames at key timestamps ─────────────────────────────────────────
export async function extractFrames(videoPath: string, tempDir: string): Promise<string[]> {
  const duration = getVideoDuration(videoPath);

  // Sample 8 frames spread across the video: hook, body scenes, outro
  const timestamps = [
    0.5,
    Math.min(3, duration * 0.1),
    duration * 0.2,
    duration * 0.35,
    duration * 0.5,
    duration * 0.65,
    duration * 0.8,
    Math.max(duration - 3, duration * 0.9),
  ].filter((t, i, arr) => arr.indexOf(t) === i && t < duration);

  const framePaths: string[] = [];

  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i]!;
    const framePath = path.join(tempDir, `frame_${i}.jpg`);

    const result = spawnSync(
      'ffmpeg',
      [
        '-ss', String(ts.toFixed(2)),
        '-i', videoPath,
        '-vframes', '1',
        '-q:v', '3',
        '-vf', 'scale=576:-1',
        '-y', framePath,
      ],
      { encoding: 'utf8', timeout: 30_000 }
    );

    if (result.status === 0 && fs.existsSync(framePath)) {
      framePaths.push(framePath);
    }
  }

  if (!framePaths.length) throw new Error('ffmpeg extracted no frames from the video');
  return framePaths;
}

const VideoStyleAnalysisSchema = z.object({
  hook_structure: z.string(),
  hook_pattern: z.enum(['bold_claim', 'pattern_interrupt', 'curiosity_gap', 'identity', 'against_the_grain', 'number_list', 'before_after', 'trend_hijack']),
  pacing: z.string(),
  scene_count: z.number(),
  broll_style: z.string(),
  text_overlay_style: z.string(),
  caption_style: z.string(),
  energy: z.string(),
  cta_structure: z.string(),
  filming_style: z.string(),
  color_grade: z.string(),
  raw_summary: z.string(),
});

// ── Analyse frames with Claude Vision ────────────────────────────────────────
export async function analyzeFramesWithClaude(framePaths: string[]): Promise<VideoStyleAnalysis> {
  // Read frames as base64
  const images = framePaths.map((p, i) => ({
    type: 'image' as const,
    source: {
      type: 'base64' as const,
      media_type: 'image/jpeg' as const,
      data: fs.readFileSync(p).toString('base64'),
    },
    label: `Frame ${i + 1} of ${framePaths.length}`,
  }));

  const systemPrompt = `You are an expert viral short-form video analyst specialising in UGC (user-generated content) ads for TikTok and Instagram Reels.

Your job is to reverse-engineer the production style of a video from its frames so that a content team can replicate that style for a different product.

Analyse the provided frames and return a detailed style analysis. Focus on:
- What makes this video stop-the-scroll
- How the hook is structured
- Pacing and cut rate
- Visual composition of b-roll
- Text overlay and caption treatment
- Energy and emotional tone
- CTA delivery
- Filming style and aesthetic

Be specific — give the content team enough detail to replicate the FORMAT and STYLE, not the content.`;

  const userMessage = `These ${framePaths.length} frames are sampled evenly from a short-form video (frames 1–${Math.ceil(framePaths.length * 0.15)} are the hook, middle frames are body/b-roll, final frames are the outro/CTA).

Analyse the style fingerprint of this video. Call the analyse_video_style tool with your findings.`;

  const schema = VideoStyleAnalysisSchema;

  const result = await claudeClient.generateStructuredWithImages(
    systemPrompt,
    userMessage,
    images,
    schema,
    'analyse_video_style',
    'Analyse the style fingerprint of the reference video'
  );

  if (!result.success) {
    throw new Error(`Claude Vision analysis failed: ${result.error}`);
  }

  return result.data as VideoStyleAnalysis;
}

// ── Full pipeline: URL → style analysis ──────────────────────────────────────
export async function analyzeReferenceVideo(url: string): Promise<VideoStyleAnalysis> {
  if (!checkYtDlp()) {
    throw new Error('yt-dlp is not installed. Install it with: pip install yt-dlp');
  }
  if (!checkFfmpeg()) {
    throw new Error('ffmpeg is not installed or not in PATH');
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ref-video-'));

  try {
    const videoPath = await downloadVideo(url, tempDir);
    const framePaths = await extractFrames(videoPath, tempDir);
    const analysis = await analyzeFramesWithClaude(framePaths);
    return analysis;
  } finally {
    // Clean up temp files
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
