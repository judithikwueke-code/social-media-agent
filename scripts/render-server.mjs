/**
 * Standalone Remotion render server.
 * Run: node scripts/render-server.mjs
 * Listens on http://localhost:3001
 *
 * POST /render  { briefId: string, props: ShortVideoProps }
 *   → { videoUrl: string }
 *
 * GET  /health  → 200 "ok"
 */

import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = 3001;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }

  if (req.method === 'POST' && req.url === '/render') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', async () => {
      try {
        const { briefId, props } = JSON.parse(body);
        console.log(`[RenderServer] Starting render for brief ${briefId}`);

        const outDir = path.join(ROOT, 'public', 'generated', 'videos', briefId);
        fs.mkdirSync(outDir, { recursive: true });
        const outputPath = path.join(outDir, 'video.mp4');

        // Dynamic imports — Remotion modules must be loaded after startup
        const { bundle } = await import('@remotion/bundler');
        const { renderMedia, selectComposition } = await import('@remotion/renderer');

        console.log(`[RenderServer] Bundling Remotion composition...`);
        const bundled = await bundle({
          entryPoint: path.join(ROOT, 'src', 'lib', 'remotion', 'index.ts'),
          webpackOverride: (config) => {
            // Resolve @/ alias to src/
            config.resolve = config.resolve ?? {};
            config.resolve.alias = {
              ...(config.resolve.alias ?? {}),
              '@': path.join(ROOT, 'src'),
            };
            return config;
          },
        });

        console.log(`[RenderServer] Selecting composition...`);
        const composition = await selectComposition({
          serveUrl: bundled,
          id: 'ShortVideo',
          inputProps: props,
        });

        // Adjust duration based on actual brief length
        const totalFrames = Math.ceil(props.brief.estimated_duration_seconds * 30);
        composition.durationInFrames = Math.max(totalFrames, 90);

        console.log(`[RenderServer] Rendering ${composition.durationInFrames} frames @ ${composition.fps}fps...`);
        await renderMedia({
          composition,
          serveUrl: bundled,
          codec: 'h264',
          outputLocation: outputPath,
          inputProps: props,
          chromiumOptions: { headless: true, disableWebSecurity: true },
          concurrency: 2,
          logLevel: 'error',
        });

        const videoUrl = `${APP_URL}/generated/videos/${briefId}/video.mp4`;
        const fileSizeKB = Math.round(fs.statSync(outputPath).size / 1024);
        console.log(`[RenderServer] Done — ${fileSizeKB}KB → ${videoUrl}`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ videoUrl }));
      } catch (err) {
        console.error('[RenderServer] Render failed:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end();
});

server.listen(PORT, () => {
  console.log(`[RenderServer] Ready on http://localhost:${PORT}`);
  console.log(`[RenderServer] POST /render { briefId, props } to render a video`);
});
