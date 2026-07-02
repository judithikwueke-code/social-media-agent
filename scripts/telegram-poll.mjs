/**
 * Telegram long-poll script for local development.
 * Run: node scripts/telegram-poll.mjs
 *
 * Polls Telegram for updates and forwards them to the local Next.js webhook handler.
 * This replaces the need for a public HTTPS URL (ngrok etc.) during development.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Load .env.local manually (dotenv not required)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim().replace(/^"|"$/g, '');
  }
}

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
const WEBHOOK = `${APP_URL}/api/telegram/webhook`;

if (!TOKEN) {
  console.error('[TelegramPoll] TELEGRAM_BOT_TOKEN is not set in .env.local');
  process.exit(1);
}

const BASE = `https://api.telegram.org/bot${TOKEN}`;

async function getUpdates(offset) {
  const res = await fetch(`${BASE}/getUpdates?offset=${offset}&timeout=30`, {
    signal: AbortSignal.timeout(40_000),
  });
  const json = await res.json();
  return json.ok ? json.result : [];
}

async function forwardUpdate(update) {
  try {
    await fetch(WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(update),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    console.error('[TelegramPoll] Forward failed:', err.message);
  }
}

async function poll() {
  let offset = 0;
  console.log(`[TelegramPoll] Polling Telegram — forwarding to ${WEBHOOK}`);
  console.log('[TelegramPoll] Send /help to your bot to test');

  while (true) {
    try {
      const updates = await getUpdates(offset);
      for (const update of updates) {
        const text = update.message?.text ?? '(no text)';
        const from = update.message?.from?.first_name ?? 'unknown';
        console.log(`[TelegramPoll] #${update.update_id} from ${from}: ${text}`);
        await forwardUpdate(update);
        offset = update.update_id + 1;
      }
    } catch (err) {
      if (err.name !== 'TimeoutError') {
        console.error('[TelegramPoll] Error:', err.message);
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  }
}

poll();
