/**
 * Seed script — creates the HireFlow example product in the database.
 * Run once on first setup: npx tsx scripts/seed-product.ts
 *
 * Safe to re-run: checks for an existing product with the same name first.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.product.findFirst({
    where: { name: 'HireFlow' },
  });

  if (existing) {
    console.log(`✓ Product "HireFlow" already exists (id: ${existing.id}) — skipping seed.`);
    return;
  }

  const product = await prisma.product.create({
    data: {
      name: 'HireFlow',
      tagline: 'Land your dream job in 30 days with AI',
      websiteUrl: 'https://hireflow.app',
      niche: 'career tech',
      category: 'SaaS | AI Tools | Career',
      isActive: true,

      // Audience
      targetAudience:
        'Job seekers aged 22–45 who are frustrated with manual applications, getting ghosted, and feeling like their CV gets rejected before a human even reads it.',
      painPoints: [
        'Spending 3+ hours on a single application with zero response',
        'Getting ghosted after sending 100+ CVs',
        'CVs rejected by ATS before a human ever reads them',
        'Every job post looks the same and nobody explains what they actually want',
        'Watching less-qualified people land roles through connections',
      ],
      uniqueValueProps: [
        'AI tailors your CV to every job in 60 seconds — not a template, a custom document',
        'Auto-applies to 50+ matching jobs while you sleep',
        'Real-time dashboard shows exactly where each application stands',
        'ATS-optimised every time — your CV passes the filter before a human sees it',
      ],
      ctaText: 'Start Free — 3 tailored CVs on us',
      pricingAnchor: 'From £19/month',

      // Influencer persona
      influencerName: 'Jordan',
      influencerBackstory:
        'Jordan sent 200+ applications over 8 months and heard nothing. Then they discovered AI job tools, overhauled their process completely, and landed 4 interviews in one week — including a £90k role they never would have found manually. Now Jordan creates content to help others skip the 8-month grind.',
      influencerSpeakingStyle:
        "Direct, no-fluff, slightly sarcastic about corporate BS, warm and encouraging toward job seekers. Speaks like a knowledgeable friend — not a recruiter, not a coach, just someone who's been through it.",
      influencerReferenceImageUrl: null,
      influencerVoiceId: 'pNInz6obpgDQGcFmaJgB',
      influencerVoiceSettings: {
        stability: 0.5,
        similarity_boost: 0.8,
        style: 0.35,
        speaking_rate: 1.05,
      },

      // Brand voice
      brandTone: 'bold, empowering, direct, no-BS, occasionally irreverent',
      avoidPhrases: [
        'hustle',
        'grind',
        'guru',
        'amazing',
        'incredible',
        'game-changer',
        'revolutionary',
        'synergy',
        'at the end of the day',
      ],
      signaturePhrases: [
        'work smarter',
        'land the role',
        'while you sleep',
        "the system is broken — here's how to beat it",
        'stop applying manually',
      ],
      emojiStyle: 'minimal',

      // Content strategy
      contentPillars: [
        {
          name: 'Education',
          weight: 0.35,
          description:
            'Teach job seekers something valuable about the hiring process, ATS systems, or CV strategy. Always tie back to how AI solves this.',
        },
        {
          name: 'Social Proof',
          weight: 0.25,
          description:
            'Real transformation stories: before/after CVs, interview counts, salary increases. Make the viewer believe it could happen to them.',
        },
        {
          name: 'Product Demo',
          weight: 0.2,
          description:
            'Show HireFlow solving a real problem on screen. Record-style, not polished ad. "Watch me tailor a CV in 60 seconds."',
        },
        {
          name: 'Trend Hijack',
          weight: 0.2,
          description:
            'React to breaking news in hiring, layoffs, or AI replacing jobs. Urgent, timely, drives shares. Always bridge to a CTA.',
        },
      ],
      hookPreferences: {
        preferred: ['bold_claim', 'before_after', 'number_list', 'trend_hijack'],
        avoided: [],
      },

      // Video production
      videoConfig: {
        targetDurationSeconds: 30,
        aspectRatio: '9:16',
        brandColors: {
          primary: '#0A0A0A',
          accent: '#00C27C',
          text: '#FFFFFF',
        },
        fontDisplay: 'Syne',
        overlayStyle: 'minimal-dark',
        captionStyle: {
          position: 'bottom-20',
          highlightCurrentWord: true,
          highlightColor: '#00C27C',
          maxWordsPerLine: 6,
        },
      },
      logoUrl: null,
      backgroundMusicUrl: null,

      // Platforms
      tiktokEnabled: true,
      tiktokHandle: '@hireflow',
      tiktokTimezone: 'Europe/London',
      tiktokPeakSlots: ['07:00', '12:00', '19:00', '21:00'],
      instagramEnabled: true,
      instagramHandle: '@hireflow.app',
      instagramTimezone: 'Europe/London',
      instagramPeakSlots: ['08:00', '12:00', '17:00', '20:00'],

      // Trend scouting
      trendKeywords: [
        'AI job application',
        'CV builder AI',
        'job search automation',
        'layoffs 2025',
        'ATS resume',
        'job ghosting',
        'career change',
      ],
      trendRegion: 'GB',
      subredditSources: [
        'r/jobs',
        'r/careerguidance',
        'r/recruitinghell',
        'r/resumes',
        'r/cscareerquestions',
      ],
      competitors: ['LazyApply', 'Teal HQ', 'AIApply', 'Kickresume'],
      coreTags: ['#hireflow', '#jobsearch', '#aicv', '#resumetips'],
      seedKeywords: [
        'AI CV builder',
        'job application automation',
        'ATS resume optimiser',
        'how to get more job interviews',
      ],

      // Cost guardrails
      maxVideosPerDay: 6,
      maxElevenLabsCharsPerDay: 3000,
    },
  });

  console.log(`✓ Created product "HireFlow" (id: ${product.id})`);
  console.log('');
  console.log('Next steps:');
  console.log('  1. Visit /products to see the product');
  console.log('  2. Upload a logo and influencer reference photo on the product page');
  console.log('  3. Connect TikTok and Instagram in Settings');
  console.log('  4. Click "Run Pipeline" to start generating content');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
