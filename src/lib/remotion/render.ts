import path from 'path';
import os from 'os';
import fs from 'fs';
import type { ShortVideoProps } from './compositions/ShortVideo';

const OUTPUT_DIR = path.join(os.tmpdir(), 'content-pipeline-renders');

export interface RenderResult {
  outputPath: string;
  durationSeconds: number;
}

/**
 * Render a ShortVideo composition to an MP4 file using Remotion's renderer.
 * Runs locally — no AWS Lambda required.
 *
 * Note: We use dynamic import to avoid issues with Remotion's bundler
 * importing React internals in a server context.
 */
export async function renderShortVideo(
  props: ShortVideoProps,
  outputFileName: string,
  voiceoverDurationSeconds?: number
): Promise<RenderResult> {
  // Ensure output directory exists
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const outputPath = path.join(OUTPUT_DIR, outputFileName);

  // Dynamic import to avoid circular dependency issues
  const { bundle } = await import('@remotion/bundler');
  const { renderMedia, selectComposition } = await import('@remotion/renderer');

  // Bundle the Remotion composition
  const bundled = await bundle({
    entryPoint: path.join(process.cwd(), 'src', 'lib', 'remotion', 'index.ts'),
    webpackOverride: (config) => config,
  });

  // Cast props to Record<string, unknown> as required by Remotion's types
  const inputProps = props as unknown as Record<string, unknown>;

  // Select the composition — override duration from actual voiceover length
  const FPS = 30;
  const HOOK_FRAMES = 90;   // 3s
  const OUTRO_FRAMES = 150; // 5s
  const PADDING_FRAMES = 60; // 2s buffer after voice ends
  const durationInFrames = voiceoverDurationSeconds
    ? Math.max(Math.round(voiceoverDurationSeconds * FPS) + PADDING_FRAMES, HOOK_FRAMES + OUTRO_FRAMES + 90)
    : (props.brief.estimated_duration_seconds ?? 30) * FPS;

  const composition = await selectComposition({
    serveUrl: bundled,
    id: 'ShortVideo',
    inputProps,
  });

  // Override duration from actual voiceover length
  composition.durationInFrames = durationInFrames;

  // Render to MP4
  await renderMedia({
    composition,
    serveUrl: bundled,
    codec: 'h264',
    outputLocation: outputPath,
    inputProps,
    chromiumOptions: {
      headless: true,
    },
    concurrency: 2,
    verbose: process.env.NODE_ENV === 'development',
  });

  const durationSeconds = composition.durationInFrames / composition.fps;

  return { outputPath, durationSeconds };
}

/**
 * Clean up a rendered file after it's been uploaded to storage.
 */
export function cleanupRender(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Non-fatal — temp files will be cleaned by OS
  }
}
