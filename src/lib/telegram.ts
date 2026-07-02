/**
 * Telegram Bot API wrapper.
 * All functions are fire-and-forget safe — errors are logged but never thrown.
 *
 * Required env vars:
 *   TELEGRAM_BOT_TOKEN  — from @BotFather
 *   TELEGRAM_CHAT_ID    — your personal chat ID with the bot
 */

import fs from 'fs';
import nodePath from 'path';

const BASE = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  return `https://api.telegram.org/bot${token}`;
};

async function call(method: string, body: Record<string, unknown>): Promise<unknown> {
  const base = BASE();
  if (!base) return null;
  try {
    const payload = JSON.stringify(body);
    const res = await fetch(`${base}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: payload,
      signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json() as { ok: boolean; description?: string };
    if (!json.ok) console.error('[Telegram]', method, 'error:', json.description);
    return json;
  } catch (err) {
    console.error('[Telegram]', method, 'failed:', (err as Error).message);
    return null;
  }
}

export async function sendMessage(chatId: string | number, text: string, extra?: Record<string, unknown>) {
  return call('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });
}

export async function answerCallbackQuery(callbackQueryId: string, text?: string) {
  return call('answerCallbackQuery', { callback_query_id: callbackQueryId, text });
}

export async function sendVideo(chatId: string | number, videoUrl: string, caption?: string) {
  return call('sendVideo', { chat_id: chatId, video: videoUrl, caption, parse_mode: 'HTML' });
}

export async function sendPhoto(chatId: string | number, photoUrl: string, caption?: string) {
  return call('sendPhoto', { chat_id: chatId, photo: photoUrl, caption, parse_mode: 'HTML' });
}

/** Send a message to the configured admin chat. No-op if TELEGRAM_CHAT_ID is not set. */
export async function notifyAdmin(text: string, extra?: Record<string, unknown>) {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!chatId) return;
  return sendMessage(chatId, text, extra);
}

/**
 * Send a video to the admin chat.
 * - Local URLs (localhost / APP_URL): reads file from disk and uploads as multipart.
 * - Public URLs: passes directly to Telegram (Telegram fetches it).
 * Falls back to a text message with the URL if the file is missing or upload fails.
 */
export async function sendVideoToAdmin(videoUrl: string, caption: string): Promise<void> {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const base = BASE();
  if (!chatId || !base) return;

  // If the "video" URL is actually an image (fallback case), send as photo instead
  const urlNoQuery = videoUrl.split('?')[0] ?? '';
  const ext = urlNoQuery.toLowerCase().slice(urlNoQuery.lastIndexOf('.') + 1);
  const isImageUrl = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) || videoUrl.includes('placehold.co');
  if (isImageUrl) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    const isLocalImg =
      videoUrl.startsWith('http://localhost') ||
      videoUrl.startsWith('http://127.0.0.1') ||
      (appUrl !== 'http://localhost:3000' && videoUrl.startsWith(appUrl));
    if (isLocalImg) {
      const relativePath = videoUrl
        .replace(appUrl, '')
        .replace(/^https?:\/\/localhost:\d+/, '')
        .replace(/^\/api\/generated\//, 'generated/')
        .replace(/^\//, '');
      const localPath = nodePath.join(process.cwd(), 'public', relativePath);
      if (fs.existsSync(localPath)) {
        try {
          const buffer = fs.readFileSync(localPath);
          const imgExt = nodePath.extname(localPath).toLowerCase();
          const mimeType = imgExt === '.webp' ? 'image/webp' : imgExt === '.png' ? 'image/png' : 'image/jpeg';
          const form = new FormData();
          form.append('chat_id', chatId);
          form.append('photo', new Blob([buffer], { type: mimeType }), `photo${imgExt}`);
          form.append('caption', caption + '\n\n<i>(image preview — no video rendered)</i>');
          form.append('parse_mode', 'HTML');
          const res = await fetch(`${base}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
          const json = await res.json() as { ok: boolean; description?: string };
          if (!json.ok) console.error('[Telegram] sendPhoto (multipart) error:', json.description);
        } catch (err) {
          console.error('[Telegram] sendPhoto multipart failed:', (err as Error).message);
          await sendMessage(chatId, caption + '\n\n(image preview unavailable)');
        }
      } else {
        await sendMessage(chatId, caption + '\n\n(image preview — file not found on disk)');
      }
      return;
    }
    await sendPhoto(chatId, videoUrl, caption + '\n\n<i>(image preview — no video rendered yet)</i>');
    return;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const isLocal =
    videoUrl.startsWith('http://localhost') ||
    videoUrl.startsWith('http://127.0.0.1') ||
    (appUrl !== 'http://localhost:3000' && videoUrl.startsWith(appUrl));

  if (isLocal) {
    // Resolve local file path and upload as multipart
    const relativePath = videoUrl
      .replace(appUrl, '')
      .replace(/^\/api\/generated\//, 'generated/')
      .replace(/^\//, '');
    const localPath = nodePath.join(process.cwd(), 'public', relativePath);

    if (!fs.existsSync(localPath)) {
      console.warn('[Telegram] Video file not found for upload:', localPath);
      await sendMessage(chatId, `${caption}\n\nVideo: ${videoUrl}`);
      return;
    }

    console.log('[Telegram] Uploading video from disk:', localPath);
    try {
      const buffer = fs.readFileSync(localPath);
      const ext = nodePath.extname(localPath).toLowerCase();
      const mimeType =
        ext === '.webm' ? 'video/webm' :
        ext === '.mov'  ? 'video/quicktime' :
        'video/mp4';

      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('video', new Blob([buffer], { type: mimeType }), `video${ext}`);
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('supports_streaming', 'true');

      const res = await fetch(`${base}/sendVideo`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(120_000),
      });
      const json = await res.json() as { ok: boolean; description?: string };
      if (!json.ok) {
        console.error('[Telegram] sendVideo (multipart) error:', json.description);
        await sendMessage(chatId, `${caption}\n\nVideo ready: ${videoUrl}`);
      } else {
        console.log('[Telegram] Video sent successfully via multipart');
      }
    } catch (err) {
      console.error('[Telegram] sendVideo (multipart) failed:', (err as Error).message);
      await sendMessage(chatId, `${caption}\n\nVideo ready: ${videoUrl}`);
    }
  } else {
    // Public URL — Telegram fetches it directly
    try {
      await sendVideo(chatId, videoUrl, caption);
    } catch (err) {
      console.error('[Telegram] sendVideo (URL) failed:', (err as Error).message);
      await sendMessage(chatId, `${caption}\n\nVideo: ${videoUrl}`);
    }
  }
}

/** Fetch pending updates (for local polling). */
export async function getUpdates(offset = 0, timeout = 30): Promise<TelegramUpdate[]> {
  const base = BASE();
  if (!base) return [];
  try {
    const res = await fetch(`${base}/getUpdates?offset=${offset}&timeout=${timeout}`, {
      signal: AbortSignal.timeout((timeout + 5) * 1000),
    });
    const json = await res.json() as { ok: boolean; result: TelegramUpdate[] };
    return json.ok ? json.result : [];
  } catch {
    return [];
  }
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; first_name: string; username?: string };
    chat: { id: number; type: string };
    text?: string;
    date: number;
  };
  callback_query?: {
    id: string;
    from: { id: number; first_name: string };
    message?: { chat: { id: number }; message_id: number };
    data?: string;
  };
}
