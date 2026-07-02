/**
 * ╔═══════════════════════════════════════════════════════════╗
 * ║         PRODUCT CONFIGURATION — THE ONLY FILE            ║
 * ║         A CUSTOMER EDITS TO SWITCH PRODUCTS              ║
 * ╚═══════════════════════════════════════════════════════════╝
 *
 * Everything in the pipeline derives from this config:
 * - Claude content generation prompts
 * - Influencer persona (face, voice, personality)
 * - Hook framework and pillar rotation
 * - Video style and branding
 * - Platform posting schedules
 * - Trend scouting keywords
 *
 * Swap this config → entire pipeline produces content for a new product.
 * DO NOT edit any other file for product-level changes.
 */

import type { ProductConfig } from '@/types/config';

export const PRODUCT_CONFIG: ProductConfig = {
  // ─── Core Identity ────────────────────────────────────────
  productName: 'HireFlow',
  tagline: 'Land your dream job in 30 days with AI',
  websiteUrl: 'https://hireflow.app',
  niche: 'career tech',
  category: 'SaaS | AI Tools | Career',

  // ─── Audience + Sales Angles ──────────────────────────────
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
  sellingAngles: [],
  ctaText: 'Start Free — 3 tailored CVs on us',
  pricingAnchor: 'From £19/month',

  // ─── AI Influencer Persona ────────────────────────────────
  influencer: {
    name: 'Jordan',
    backstory:
      'Jordan sent 200+ applications over 8 months and heard nothing. Then they discovered AI job tools, overhauled their process completely, and landed 4 interviews in one week — including a £90k role they never would have found manually. Now Jordan creates content to help others skip the 8-month grind.',
    speakingStyle:
      'Direct, no-fluff, slightly sarcastic about corporate BS, warm and encouraging toward job seekers. Speaks like a knowledgeable friend — not a recruiter, not a coach, just someone who\'s been through it.',
    referenceImageUrl: '/assets/influencer-reference.jpg',
    elevenLabsVoiceId: 'pNInz6obpgDQGcFmaJgB', // Replace with your chosen ElevenLabs voice ID
    voiceSettings: {
      stability: 0.5,
      similarity_boost: 0.8,
      style: 0.35,
      speaking_rate: 1.05,
    },
  },

  // ─── Brand Voice ──────────────────────────────────────────
  brandVoice: {
    tone: 'bold, empowering, direct, no-BS, occasionally irreverent',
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
      'the system is broken — here\'s how to beat it',
      'stop applying manually',
    ],
    emojiStyle: 'minimal',
  },

  // ─── Content Strategy ─────────────────────────────────────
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

  // ─── Video Production ─────────────────────────────────────
  video: {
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
    logoUrl: '/assets/logo.png',
    // backgroundMusicUrl: '/assets/bg-music.mp3', // Optional — uncomment if you have a track
  },

  // ─── Platforms ────────────────────────────────────────────
  platforms: {
    tiktok: {
      enabled: true,
      accountHandle: '@hireflow',
      postingTimezone: 'Europe/London',
      peakSlots: ['07:00', '12:00', '19:00', '21:00'],
    },
    instagram: {
      enabled: true,
      accountHandle: '@hireflow.app',
      postingTimezone: 'Europe/London',
      peakSlots: ['08:00', '12:00', '17:00', '20:00'],
    },
  },

  // ─── Trend Scouting ───────────────────────────────────────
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

  // ─── Cost Guardrails ──────────────────────────────────────
  maxVideosPerDay: 6,
  maxElevenLabsCharsPerDay: 3000, // Stay well within 10K free tier
} as const satisfies ProductConfig;
