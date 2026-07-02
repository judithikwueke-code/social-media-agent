import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { getUpdates, sendMessage } from '@/lib/telegram';
import type { TelegramUpdate } from '@/lib/telegram';
import fs from 'fs';
import nodePath from 'path';

const OFFSET_FILE = nodePath.join(process.cwd(), '.telegram-offset');

function loadOffset(): number {
  try {
    const raw = fs.readFileSync(OFFSET_FILE, 'utf-8').trim();
    return parseInt(raw, 10) || 0;
  } catch {
    return 0;
  }
}

function saveOffset(offset: number) {
  try {
    fs.writeFileSync(OFFSET_FILE, String(offset), 'utf-8');
  } catch {
    // non-fatal
  }
}

async function triggerPipeline(productId: string, topic?: string): Promise<string> {
  const body: Record<string, string> = { productId };
  if (topic) body.topic = topic;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const res = await fetch(`${appUrl}/api/pipeline/trigger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json() as { ok: boolean; message: string; productName: string; mockVideo: boolean };
  if (!json.ok) throw new Error(json.message);
  return `Pipeline started for <b>${json.productName}</b>${json.mockVideo ? ' (MOCK mode)' : ''}`;
}

async function handleCommand(update: TelegramUpdate): Promise<void> {
  const chatId = update.message?.chat.id;
  const text = update.message?.text?.trim() ?? '';
  if (!chatId || !text) return;

  const lower = text.toLowerCase();

  // /run or "run" — trigger pipeline
  if (lower === '/run' || lower === 'run' || lower.startsWith('/run ') || lower.startsWith('run ')) {
    const topicPart = text.replace(/^\/run\s*/i, '').replace(/^run\s*/i, '').trim();

    // Find product by name fragment, or default to first active
    let productId: string | null = null;
    let productName = '';

    if (topicPart) {
      // Check if it looks like a product name prefix (no spaces = likely product name)
      const allProducts = await prisma.product.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
      });
      const firstWord = topicPart.split(' ')[0] ?? topicPart;
      const match = allProducts.find((p) =>
        p.name.toLowerCase().includes(firstWord.toLowerCase())
      );
      if (match) {
        productId = match.id;
        productName = match.name;
      }
    }

    if (!productId) {
      const first = await prisma.product.findFirst({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { createdAt: 'desc' }, // most recently created = SinkGuard
      });
      if (!first) {
        await sendMessage(chatId, 'No active products found. Create one at /products/new.');
        return;
      }
      productId = first.id;
      productName = first.name;
    }

    await sendMessage(chatId, `Starting pipeline for <b>${productName}</b>...`);
    try {
      const msg = await triggerPipeline(productId, topicPart && !productName ? topicPart : undefined);
      await sendMessage(chatId, msg);
    } catch (err) {
      await sendMessage(chatId, `Failed to start pipeline: ${(err as Error).message}`);
    }
    return;
  }

  // /status — show recent brief statuses
  if (lower === '/status' || lower === 'status') {
    const briefs = await prisma.contentBrief.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { product: { select: { name: true } } },
    });

    if (!briefs.length) {
      await sendMessage(chatId, 'No briefs found yet. Send /run to start the pipeline.');
      return;
    }

    const lines = briefs.map((b) => {
      const age = Math.round((Date.now() - new Date(b.createdAt).getTime()) / 60000);
      return `• ${b.status} — ${b.product?.name ?? 'unknown'} (${age}m ago)`;
    });
    await sendMessage(chatId, `<b>Recent pipeline runs:</b>\n${lines.join('\n')}`);
    return;
  }

  // /products — list active products
  if (lower === '/products' || lower === 'products') {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { name: true, niche: true },
    });
    if (!products.length) {
      await sendMessage(chatId, 'No active products.');
      return;
    }
    const lines = products.map((p) => `• ${p.name} (${p.niche})`);
    await sendMessage(chatId, `<b>Active products:</b>\n${lines.join('\n')}`);
    return;
  }

  // Unknown command
  if (text.startsWith('/') || lower === 'help' || lower === '/help') {
    await sendMessage(
      chatId,
      '<b>Available commands:</b>\n' +
      '/run — trigger pipeline for default product\n' +
      '/run SinkGuard — trigger pipeline for a specific product\n' +
      '/status — recent pipeline runs\n' +
      '/products — list active products'
    );
  }
}

// ─── TelegramBotAgent (cron — polls every minute for commands) ────────────────
export const telegramBotAgent = inngest.createFunction(
  {
    id: 'telegram-bot-agent',
    name: 'TelegramBotAgent',
    concurrency: { limit: 1 },
  },
  { cron: '* * * * *' },
  async ({ step, logger }) => {
    const updates = await step.run('poll-telegram', async () => {
      const offset = loadOffset();
      return getUpdates(offset, 0);
    });

    if (!updates.length) return { status: 'no_updates' };

    // Advance offset so we don't re-process
    await step.run('save-offset', async () => {
      const lastId = Math.max(...updates.map((u) => u.update_id));
      saveOffset(lastId + 1);
    });

    for (const update of updates) {
      const text = update.message?.text ?? '';
      logger.info(`[TelegramBot] Received: "${text}" from ${update.message?.from?.first_name}`);

      await step.run(`handle-${update.update_id}`, async () => {
        await handleCommand(update);
      });
    }

    return { status: 'processed', count: updates.length };
  }
);
