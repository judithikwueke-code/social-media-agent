import { inngest } from '@/inngest/client';
import { prisma } from '@/lib/prisma';
import { productToConfig } from '@/lib/product-config';
import type { BriefSEOReadyPayload, VideoProductionRequestedPayload } from '@/types/content';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { startOfDay, endOfDay, addDays } from 'date-fns';

// ─── Slot Assignment Logic ────────────────────────────────────────────────────
async function findNextAvailableSlot(
  platform: 'tiktok' | 'instagram',
  timezone: string,
  peakSlots: readonly string[]
): Promise<{ scheduledFor: Date; slot: string }> {
  const now = new Date();

  // Try today, then tomorrow, then day after
  for (let dayOffset = 0; dayOffset <= 2; dayOffset++) {
    const targetDate = addDays(now, dayOffset);
    const dayInTz = toZonedTime(targetDate, timezone);

    for (const slot of peakSlots) {
      const [hoursStr, minutesStr] = slot.split(':');
      const hours = parseInt(hoursStr ?? '0', 10);
      const minutes = parseInt(minutesStr ?? '0', 10);

      // Build the slot time in the target timezone
      const slotInTz = new Date(dayInTz);
      slotInTz.setHours(hours, minutes, 0, 0);

      // Convert back to UTC for storage
      const slotUtc = fromZonedTime(slotInTz, timezone);

      // Skip slots that are in the past (+ 10 min buffer)
      if (slotUtc.getTime() < now.getTime() + 10 * 60 * 1000) continue;

      // Check if slot is already occupied
      const slotDayStart = startOfDay(slotUtc);
      const slotDayEnd = endOfDay(slotUtc);

      const existing = await prisma.postSchedule.findFirst({
        where: {
          platform,
          slot,
          scheduledFor: { gte: slotDayStart, lte: slotDayEnd },
          status: { notIn: ['failed', 'skipped'] },
        },
      });

      if (!existing) {
        return { scheduledFor: slotUtc, slot };
      }
    }
  }

  // Fallback: schedule 3 days from now at first slot
  const fallbackDate = addDays(now, 3);
  const fallbackSlot = peakSlots[0] ?? '12:00';
  const [hoursStr, minutesStr] = fallbackSlot.split(':');
  const hours = parseInt(hoursStr ?? '12', 10);
  const minutes = parseInt(minutesStr ?? '0', 10);

  const fallbackInTz = toZonedTime(fallbackDate, timezone);
  fallbackInTz.setHours(hours, minutes, 0, 0);

  return {
    scheduledFor: fromZonedTime(fallbackInTz, timezone),
    slot: fallbackSlot,
  };
}

// ─── Strategy-Aware Slot Weighting ───────────────────────────────────────────
async function getBestSlots(
  platform: 'tiktok' | 'instagram',
  defaultSlots: readonly string[]
): Promise<readonly string[]> {
  // Check strategy memory for historically best slots
  const latestMemory = await prisma.strategyMemory.findFirst({
    orderBy: { createdAt: 'desc' },
  });

  if (!latestMemory) return defaultSlots;

  const bestSlots =
    platform === 'tiktok'
      ? latestMemory.bestTiktokSlots
      : latestMemory.bestIgSlots;

  if (bestSlots.length === 0) return defaultSlots;

  // Merge: put historically best slots first, then remaining defaults
  const uniqueSlots = [
    ...bestSlots,
    ...defaultSlots.filter((s) => !bestSlots.includes(s)),
  ];

  return uniqueSlots;
}

// ─── SchedulerAgent ───────────────────────────────────────────────────────────
export const schedulerAgent = inngest.createFunction(
  {
    id: 'scheduler-agent',
    name: 'SchedulerAgent',
    concurrency: { limit: 1 },
  },
  [{ cron: '0 6 * * *' }, { event: 'content/brief.seo_optimised' }],
  async ({ event, step, logger }) => {
    // Determine if triggered by event or cron
    const triggeredByEvent = event !== undefined && 'data' in event;
    logger.info(`[SchedulerAgent] Starting — triggered by: ${triggeredByEvent ? 'event' : 'cron'}`);

    let briefsToSchedule: Array<{ id: string; platform: string; productId: string | null }>;

    if (triggeredByEvent) {
      const payload = (event as { data: BriefSEOReadyPayload }).data;
      briefsToSchedule = [{ id: payload.briefId, platform: payload.platform, productId: payload.productId }];
    } else {
      const unscheduled = await step.run('load-unscheduled-briefs', async () => {
        return prisma.contentBrief.findMany({
          where: { status: 'seo_ready', schedules: { none: {} } },
          select: { id: true, platform: true, productId: true },
          orderBy: { createdAt: 'asc' },
          take: 20,
        });
      });
      briefsToSchedule = unscheduled;
    }

    if (briefsToSchedule.length === 0) {
      logger.info('[SchedulerAgent] No briefs to schedule');
      return { status: 'nothing_to_schedule' };
    }

    const scheduledIds: string[] = [];

    for (const item of briefsToSchedule) {
      const platform = item.platform as 'tiktok' | 'instagram';
      const productId = item.productId ?? '';

      const scheduleId = await step.run(`schedule-brief-${item.id}`, async () => {
        // Load platform config from DB product
        const product = await prisma.product.findUniqueOrThrow({
          where: { id: productId },
          include: { images: true },
        });
        const config = productToConfig(product);
        const platformConfig = config.platforms[platform];

        const bestSlots = await getBestSlots(platform, platformConfig.peakSlots);

        const { scheduledFor, slot } = await findNextAvailableSlot(
          platform,
          platformConfig.postingTimezone,
          bestSlots
        );

        const schedule = await prisma.postSchedule.create({
          data: {
            briefId: item.id,
            productId: productId || null,
            platform,
            scheduledFor,
            slot,
            timezone: platformConfig.postingTimezone,
            status: 'queued',
          },
        });

        // Update brief status
        await prisma.contentBrief.update({
          where: { id: item.id },
          data: { status: 'scheduled' },
        });

        logger.info(
          `[SchedulerAgent] Brief ${item.id} scheduled for ${platform} at ${scheduledFor.toISOString()} (slot ${slot})`
        );

        return schedule.id;
      });

      scheduledIds.push(scheduleId);

      await step.sendEvent(`trigger-video-production-${scheduleId}`, {
        name: 'video/production.requested',
        data: {
          productId,
          briefId: item.id,
          scheduleId,
          platform,
        } satisfies VideoProductionRequestedPayload,
      });
    }

    logger.info(`[SchedulerAgent] Done — scheduled ${scheduledIds.length} posts`);
    return { status: 'success', scheduledCount: scheduledIds.length };
  }
);
