import { NextRequest, NextResponse } from 'next/server';
import { sendMessage, answerCallbackQuery } from '@/lib/telegram';
import { prisma } from '@/lib/prisma';
import { inngest } from '@/inngest/client';

type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; first_name: string };
    chat: { id: number; type: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from: { id: number };
    message?: { chat: { id: number } };
    data?: string;
  };
};

const ADMIN_CHAT_ID = () => process.env.TELEGRAM_CHAT_ID ?? '';

async function triggerProduct(chatId: number, productId: string, productName: string) {
  try {
    await inngest.send({ name: 'trend/scout.requested', data: { productId } });
    await sendMessage(chatId, `🚀 <b>Pipeline triggered</b> for <b>${productName}</b>\n\nYou'll get updates as each stage completes.`);
  } catch (err) {
    await sendMessage(chatId, `⚠️ Inngest error: <code>${(err as Error).message}</code>\n\nMake sure Inngest dev server is running:\n<code>npx inngest-cli@latest dev</code>`);
  }
}

async function handleCommand(chatId: number, text: string) {
  const cmd = text.trim().toLowerCase().split(/\s+/)[0] ?? '';

  // ── /help ─────────────────────────────────────────────────────────────────
  if (cmd === '/help' || cmd === '/start') {
    await sendMessage(chatId, [
      '<b>Social Media Agent — Commands</b>',
      '',
      '/run — Trigger pipeline (pick a product)',
      '/status — Show last 5 briefs and their status',
      '/help — Show this message',
    ].join('\n'));
    return;
  }

  // ── /run ──────────────────────────────────────────────────────────────────
  if (cmd === '/run') {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    if (products.length === 0) {
      await sendMessage(chatId, '⚠️ No active products found.');
      return;
    }

    // Build inline keyboard — one button per product + "All" button
    const keyboard = [
      ...products.map((p) => [{ text: p.name, callback_data: `run:${p.id}` }]),
      [{ text: '⚡ All products', callback_data: 'run:all' }],
    ];

    await sendMessage(chatId, 'Which product?', {
      reply_markup: { inline_keyboard: keyboard },
    });
    return;
  }

  // ── /status ───────────────────────────────────────────────────────────────
  if (cmd === '/status') {
    const briefs = await prisma.contentBrief.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { product: { select: { name: true } } },
    });

    if (briefs.length === 0) {
      await sendMessage(chatId, 'No briefs yet — use /run to start the pipeline.');
      return;
    }

    const statusEmoji: Record<string, string> = {
      pending: '⏳', producing: '🎬', produced: '✅',
      quality_approved: '✅', quality_failed: '❌',
      scheduled: '📅', posted: '🟢', failed: '❌',
    };

    const lines = briefs.map((b) => {
      const em = statusEmoji[b.status] ?? '•';
      const brief = b.brief as Record<string, unknown>;
      const title = (brief?.title as string | undefined) ?? b.id.slice(0, 8);
      return `${em} <b>${title}</b>\n   ${b.product?.name ?? 'Unknown'} · ${b.platform.toUpperCase()} · ${b.status}`;
    });

    await sendMessage(chatId, `<b>Recent briefs:</b>\n\n${lines.join('\n\n')}`);
    return;
  }

  // ── Unknown ───────────────────────────────────────────────────────────────
  await sendMessage(chatId, `Unknown command: <code>${text}</code>\n\nSend /help to see available commands.`);
}

async function handleCallbackQuery(queryId: string, chatId: number, data: string) {
  await answerCallbackQuery(queryId);

  if (!data.startsWith('run:')) return;

  const target = data.slice(4); // product id or 'all'

  if (target === 'all') {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
    });
    for (const p of products) {
      await triggerProduct(chatId, p.id, p.name);
    }
    return;
  }

  const product = await prisma.product.findUnique({
    where: { id: target },
    select: { id: true, name: true },
  });
  if (!product) {
    await sendMessage(chatId, '⚠️ Product not found.');
    return;
  }
  await triggerProduct(chatId, product.id, product.name);
}

export async function POST(req: NextRequest) {
  let chatId: number | null = null;
  try {
    const update = await req.json() as TelegramUpdate;

    // ── Callback query (button tap) ──────────────────────────────────────────
    if (update.callback_query) {
      const cq = update.callback_query;
      chatId = cq.message?.chat?.id ?? cq.from.id;
      const adminId = ADMIN_CHAT_ID();
      if (adminId && String(cq.from.id) !== adminId) {
        await answerCallbackQuery(cq.id, '⛔ Unauthorised');
        return NextResponse.json({ ok: true });
      }
      await handleCallbackQuery(cq.id, chatId, cq.data ?? '');
      return NextResponse.json({ ok: true });
    }

    // ── Regular message ──────────────────────────────────────────────────────
    const msg = update.message;
    if (!msg?.text) return NextResponse.json({ ok: true });

    chatId = msg.chat.id;
    const adminId = ADMIN_CHAT_ID();
    if (adminId && String(chatId) !== adminId) {
      await sendMessage(chatId, '⛔ Unauthorised.');
      return NextResponse.json({ ok: true });
    }

    await handleCommand(chatId, msg.text);

  } catch (err) {
    const errMsg = (err as Error).message;
    console.error('[TelegramWebhook]', errMsg);
    if (chatId) await sendMessage(chatId, `❌ Error: <code>${errMsg}</code>`);
  }
  return NextResponse.json({ ok: true });
}
