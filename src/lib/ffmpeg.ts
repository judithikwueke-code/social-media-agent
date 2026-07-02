import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import path from 'path';
import os from 'os';
import fs from 'fs';

// Set FFmpeg binary path from the installer
ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const OUTPUT_DIR = path.join(os.tmpdir(), 'content-pipeline-exports');

export interface ExportedFormats {
  vertical_9x16: string;   // TikTok, Reels, Shorts
  square_1x1: string;      // Instagram Feed
  landscape_16x9: string;  // LinkedIn, Twitter
  thumbnail: string;       // JPEG thumbnail
}

/**
 * Post-process a rendered video into all required format variants.
 * Input: 9:16 MP4 from Remotion
 * Output: 3 video variants + thumbnail
 */
export async function exportVideoFormats(
  inputPath: string,
  baseName: string
): Promise<ExportedFormats> {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const vertical = path.join(OUTPUT_DIR, `${baseName}_9x16.mp4`);
  const square = path.join(OUTPUT_DIR, `${baseName}_1x1.mp4`);
  const landscape = path.join(OUTPUT_DIR, `${baseName}_16x9.mp4`);
  const thumbnail = path.join(OUTPUT_DIR, `${baseName}_thumb.jpg`);

  // Run all exports in parallel
  await Promise.all([
    // 9:16 — cinematic grade: contrast, warm tint, sharpening, vignette
    runFFmpeg((ff) =>
      ff
        .input(inputPath)
        .complexFilter([
          // Contrast + saturation boost, warm shadow tint
          '[0:v]eq=contrast=1.08:brightness=0.01:saturation=1.12[eq]',
          // Unsharp mask for crispness
          '[eq]unsharp=5:5:0.6:3:3:0.0[sharp]',
          // Subtle vignette
          '[sharp]vignette=PI/5[out]',
        ])
        .outputOptions([
          '-map [out]',
          '-map 0:a',
          '-vcodec libx264',
          '-acodec aac',
          '-crf 22',
          '-preset fast',
          '-movflags +faststart',
        ])
        .output(vertical)
    ),

    // 1:1 square — pad from 9:16 with blurred background
    runFFmpeg((ff) =>
      ff
        .input(inputPath)
        .complexFilter([
          // Blur the source for background
          '[0:v]scale=1024:1024,boxblur=20:20[bg]',
          // Scale original to fit within 1024x1024
          '[0:v]scale=576:1024[fg]',
          // Overlay fg centered on bg
          '[bg][fg]overlay=(W-w)/2:(H-h)/2[out]',
        ])
        .outputOptions([
          '-map [out]',
          '-map 0:a',
          '-vcodec libx264',
          '-acodec aac',
          '-crf 23',
          '-preset fast',
          '-movflags +faststart',
          '-s 1024x1024',
        ])
        .output(square)
    ),

    // 16:9 landscape — pad with blurred background
    runFFmpeg((ff) =>
      ff
        .input(inputPath)
        .complexFilter([
          '[0:v]scale=1920:1080,boxblur=25:25[bg]',
          '[0:v]scale=607:1080[fg]',
          '[bg][fg]overlay=(W-w)/2:(H-h)/2[out]',
        ])
        .outputOptions([
          '-map [out]',
          '-map 0:a',
          '-vcodec libx264',
          '-acodec aac',
          '-crf 23',
          '-preset fast',
          '-movflags +faststart',
          '-s 1920x1080',
        ])
        .output(landscape)
    ),

    // Thumbnail: extract frame at 1.5 seconds
    runFFmpeg((ff) =>
      ff
        .input(inputPath)
        .seekInput(1.5)
        .frames(1)
        .outputOptions(['-q:v 2'])
        .output(thumbnail)
    ),
  ]);

  return {
    vertical_9x16: vertical,
    square_1x1: square,
    landscape_16x9: landscape,
    thumbnail,
  };
}

/**
 * Helper: run an FFmpeg command and return a Promise.
 */
function runFFmpeg(
  configure: (ff: ffmpeg.FfmpegCommand) => ffmpeg.FfmpegCommand
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = ffmpeg();
    configure(ff)
      .on('end', () => resolve())
      .on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)))
      .run();
  });
}

/**
 * Read a file and return it as a Buffer.
 */
export function readFileAsBuffer(filePath: string): Buffer {
  return fs.readFileSync(filePath);
}

/**
 * Clean up exported files after upload.
 */
export function cleanupExports(formats: ExportedFormats): void {
  for (const filePath of Object.values(formats)) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Non-fatal
    }
  }
}
