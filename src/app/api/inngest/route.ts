import { serve } from 'inngest/next';
import { inngest } from '@/inngest/client';
import { trendScoutAgent, trendScoutPerProductAgent } from '@/agents/trend-scout';
import { contentBriefAgent } from '@/agents/content-brief';
import { promptEngineerAgent } from '@/agents/prompt-engineer';
import { seoOptimiserAgent } from '@/agents/seo-optimiser';
import { schedulerAgent } from '@/agents/scheduler';
import { videoProductionAgent } from '@/agents/video-production';
import { qualityControlAgent } from '@/agents/quality-control';
import { postingAgent } from '@/agents/posting';
import { analyticsAgent } from '@/agents/analytics';
import { briefRegenerationAgent } from '@/agents/brief-regeneration';
import { videoAnalysisAgent } from '@/agents/video-analysis';
import { telegramBotAgent } from '@/agents/telegram-bot';

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    trendScoutAgent,
    trendScoutPerProductAgent,
    contentBriefAgent,
    promptEngineerAgent,
    seoOptimiserAgent,
    schedulerAgent,
    videoProductionAgent,
    qualityControlAgent,
    postingAgent,
    analyticsAgent,
    briefRegenerationAgent,
    videoAnalysisAgent,
    telegramBotAgent,
  ],
});
