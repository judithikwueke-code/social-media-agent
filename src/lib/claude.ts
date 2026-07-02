/**
 * LLM Client — powered by Groq + Llama 3.3 70B (free tier).
 * Uses Node.js https module for requests (handles TLS cert issues on dev machines).
 * Maintains the same interface as the original Claude client.
 *
 * Free tier: 14,400 req/day · 500K tokens/day · no credit card required
 * Get key: https://console.groq.com → API Keys → Create API Key
 */

import https from 'https';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { z } from 'zod';

const GROQ_HOSTNAME = 'api.groq.com';
const GROQ_PATH = '/openai/v1/chat/completions';
const CEREBRAS_PATH = '/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile' as const;
const VISION_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct' as const;

// Cerebras fallback (used automatically when Groq hits rate limits)
const CEREBRAS_HOSTNAME = 'api.cerebras.ai';
const CEREBRAS_MODEL = 'qwen-3-235b-a22b-instruct-2507' as const;

// Gemini fallback (used when both Groq and Cerebras daily limits are exhausted)
const GEMINI_HOSTNAME = 'generativelanguage.googleapis.com';
const GEMINI_PATH = '/v1beta/openai/chat/completions';
const GEMINI_MODEL = 'models/gemini-2.5-flash-lite' as const;
// Disable TLS verification in dev — Node.js cert store often doesn't include system CAs
const TLS_OPTS = process.env.NODE_ENV !== 'production' ? { rejectUnauthorized: false } : {};

// ─── Result Type (unchanged — all agents depend on this shape) ────────────────
export type ClaudeResult<T> =
  | { success: true; data: T; usage: { input_tokens: number; output_tokens: number } }
  | { success: false; error: string; raw?: string };

// ─── Image Block for Vision ───────────────────────────────────────────────────
export interface ImageBlock {
  type: 'image';
  source:
    | { type: 'url'; url: string }
    | { type: 'base64'; media_type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };
}

type GroqMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string | GroqContentPart[];
};

type GroqContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

interface GroqResponse {
  choices: Array<{ message: { content: string } }>;
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  error?: { message: string };
}

// ─── Mock LLM responses for MOCK_LLM=true mode ───────────────────────────────
function mockStructuredResponse<T>(schema: z.ZodType<T>, toolName: string): ClaudeResult<T> {
  // Generate a minimal valid object by parsing an empty object through the schema
  // with defaults, or return a known-good shape per tool type
  const mockData: Record<string, unknown> = {};

  // Walk the schema description to build a plausible object
  // For brevity we provide known shapes for the tool names used in agents
  const mocks: Record<string, unknown> = {
    filter_trend_signals: {
      filtered: [
        { topic: 'AI job search tools are replacing recruiters in 2025', source: 'reddit', relevanceScore: 0.92, urgency: 'rising', keyword: 'AI job search' },
        { topic: 'Mass layoffs driving record job applications — ATS rejecting 80%', source: 'reddit', relevanceScore: 0.88, urgency: 'breaking', keyword: 'ATS resume' },
      ],
    },
    content_brief: {
      platform: 'tiktok',
      pillar: 'Education',
      hookPattern: 'bold_claim',
      hook: 'Your CV is getting rejected before a human ever reads it',
      script: [
        { scene: 1, narration: 'Did you know 75% of CVs never reach a human recruiter?', brollDescription: 'Person frustrated at laptop with job listings', durationSeconds: 5 },
        { scene: 2, narration: 'ATS systems filter out perfectly qualified candidates every single day.', brollDescription: 'ATS software interface scanning documents', durationSeconds: 6 },
        { scene: 3, narration: 'HireFlow optimises your CV for every job automatically — in 60 seconds.', brollDescription: 'HireFlow dashboard showing CV being tailored', durationSeconds: 7 },
        { scene: 4, narration: 'Start free — 3 tailored CVs on us.', brollDescription: 'Person smiling at phone with job offer notification', durationSeconds: 5 },
      ],
      callToAction: 'Start Free — 3 tailored CVs on us',
      estimatedDurationSeconds: 23,
      targetHashtags: ['#jobsearch', '#aicv', '#resumetips', '#hireflow', '#careertips'],
      trendAngle: 'ATS systems rejecting qualified candidates',
    },
    engineer_prompts: {
      hookImagePrompt: 'Professional young person, 28 years old, looking directly at camera with confident expression, natural lighting, white background, UGC selfie style, no makeup filter, authentic, 9:16 vertical portrait',
      outroImagePrompt: 'Same person smiling warmly, holding phone, casual home office background, authentic UGC style, 9:16 vertical',
      brollImagePrompts: [
        'Frustrated person at laptop surrounded by job rejection emails, realistic, editorial style',
        'ATS software scanning a CV document, tech visualization, dark background with green text',
        'Modern job application dashboard on laptop screen showing multiple applications being sent automatically',
        'Person celebrating at desk with phone showing job offer message, authentic candid photo',
      ],
      captionOverlays: ['75% of CVs never reach a human', 'ATS filters out qualified candidates', 'HireFlow fixes this in 60 seconds', 'Start free today'],
      musicMood: 'upbeat-motivational',
    },
    seo_optimise: {
      caption: "Your CV is getting rejected before a human ever reads it 🚫\n\nATS systems filter out 75% of qualified candidates automatically.\n\nHireFlow tailors your CV to every job in 60 seconds — ATS-optimised every time.\n\nStart free → link in bio\n\n#jobsearch #aicv #resumetips #hireflow #careertips #jobhunting #ats #cvtips",
      hashtags: ['#jobsearch', '#aicv', '#resumetips', '#hireflow', '#careertips', '#jobhunting', '#ats', '#cvtips'],
      tiktokTitle: 'Why your CV gets rejected before anyone reads it',
      instagramAltText: 'Person looking at laptop frustrated by job rejections, with text overlay about ATS systems filtering CVs',
      seoScore: 87,
    },
    quality_review_influencer: {
      hook_frame: { face_quality: 8, authenticity: 8, composition: 9, artifact_score: 9, blocking_issues: [] },
      outro_frame: { face_quality: 8, authenticity: 8, composition: 9, artifact_score: 9, blocking_issues: [] },
    },
    quality_review_broll: [
      { scene_index: 0, relevance: 8, quality: 9, issues: [] },
      { scene_index: 1, relevance: 8, quality: 8, issues: [] },
    ],
    generate_strategy_insights: {
      insights: '[MOCK LLM] Week showed strong engagement on education pillar content. Bold claim hooks outperformed question hooks by 2.3x. Best posting windows: 7am and 9pm.',
      adjustments: { pillarWeightChanges: {}, hookPatternChanges: [], slotChanges: [] },
    },
  };

  const data = (mocks[toolName] ?? mockData) as T;
  try {
    const validated = schema.safeParse(data);
    if (validated.success) {
      return { success: true, data: validated.data, usage: { input_tokens: 0, output_tokens: 0 } };
    }
  } catch {
    // ignore
  }
  return { success: true, data: data as T, usage: { input_tokens: 0, output_tokens: 0 } };
}

// ─── LLM Client (Groq primary, Cerebras fallback) ────────────────────────────
export class ClaudeClient {
  private apiKey: string;
  private cerebrasKey: string;
  private geminiKey: string;
  private mockMode: boolean;

  constructor() {
    this.mockMode = process.env.MOCK_LLM === 'true';
    if (this.mockMode) {
      this.apiKey = 'mock';
      this.cerebrasKey = 'mock';
      this.geminiKey = 'mock';
      return;
    }
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) throw new Error('GROQ_API_KEY env var is not set');
    this.apiKey = apiKey;
    this.cerebrasKey = process.env.CEREBRAS_API_KEY ?? '';
    this.geminiKey = process.env.GEMINI_API_KEY ?? '';
  }

  private callProvider(
    hostname: string,
    model: string,
    apiKey: string,
    messages: GroqMessage[],
    opts: { maxTokens?: number; temperature?: number } = {}
  ): Promise<GroqResponse> {
    return new Promise((resolve, reject) => {
      const body = JSON.stringify({
        model,
        messages,
        max_tokens: opts.maxTokens ?? 4096,
        temperature: opts.temperature ?? 0.7,
      });
      const path = hostname === CEREBRAS_HOSTNAME ? CEREBRAS_PATH : hostname === GEMINI_HOSTNAME ? GEMINI_PATH : GROQ_PATH;
      const req = https.request({
        hostname,
        path,
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        ...TLS_OPTS,
      }, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data) as GroqResponse;
            if (res.statusCode && res.statusCode >= 400) {
              reject(new Error(parsed.error?.message ?? `API error ${res.statusCode}`));
            } else {
              resolve(parsed);
            }
          } catch {
            reject(new Error(`Failed to parse response: ${data.slice(0, 200)}`));
          }
        });
      });
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  private async callGroq(
    model: string,
    messages: GroqMessage[],
    opts: { json?: boolean; maxTokens?: number; temperature?: number } = {}
  ): Promise<GroqResponse> {
    const isRateLimit = (m: string) =>
      m.includes('Rate limit') || m.includes('rate_limit') || m.includes('429');

    for (let attempt = 1; attempt <= 8; attempt++) {
      // 1. Try Groq
      try {
        return await this.callProvider(GROQ_HOSTNAME, model, this.apiKey, messages, opts);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const groqRateLimit = isRateLimit(msg) || msg.includes('Invalid API Key');
        if (!groqRateLimit) throw err;
        console.warn('[LLM] Groq rate-limited (attempt ' + attempt + '), trying Cerebras');
      }

      // 2. Try Cerebras
      if (this.cerebrasKey) {
        try {
          return await this.callProvider(CEREBRAS_HOSTNAME, CEREBRAS_MODEL, this.cerebrasKey, messages, opts);
        } catch (cErr) {
          const cMsg = cErr instanceof Error ? cErr.message : String(cErr);
          if (!isRateLimit(cMsg)) throw cErr;
          console.warn('[LLM] Cerebras rate-limited (attempt ' + attempt + '), trying Gemini');
        }
      }

      // 3. Try Gemini
      if (this.geminiKey) {
        try {
          return await this.callProvider(GEMINI_HOSTNAME, GEMINI_MODEL, this.geminiKey, messages, opts);
        } catch (gErr) {
          const gMsg = gErr instanceof Error ? gErr.message : String(gErr);
          if (!isRateLimit(gMsg)) throw gErr;
          console.warn('[LLM] Gemini rate-limited (attempt ' + attempt + ') - waiting 90s before retry');
        }
      }

      // All three rate-limited - wait and retry
      if (attempt < 8) {
        await new Promise((r) => setTimeout(r, 90_000));
      }
    }

    throw new Error('All LLM providers exhausted after 8 attempts');
  }

  /**
   * Generate a structured response.
   */
  async generateStructured<T>(
    systemPrompt: string,
    userMessage: string,
    schema: z.ZodType<T>,
    toolName: string,
    toolDescription: string
  ): Promise<ClaudeResult<T>> {
    if (this.mockMode) return mockStructuredResponse(schema, toolName);
    try {
      const jsonSchema = zodToJsonSchema(schema, { name: toolName, nameStrategy: 'title' });
      const { $schema: _s, definitions: _d, ...cleanSchema } = jsonSchema as Record<string, unknown>;

      const systemWithSchema = `${systemPrompt}

You MUST respond with a JSON object that EXACTLY matches this schema for "${toolName}" (${toolDescription}):
${JSON.stringify(cleanSchema, null, 2)}

Return ONLY valid JSON. No markdown fences, no explanation, no extra text.`;

      const data = await this.callGroq(MODEL, [
        { role: 'system', content: systemWithSchema },
        { role: 'user', content: userMessage },
      ], { json: true });

      const text = data.choices[0]?.message?.content?.trim() ?? '';
      // Strip markdown fences then extract first {...} or [...] block
      const stripped = text.replace(/^```json\n?/, '').replace(/^```\n?/, '').replace(/\n?```$/, '').trim();
      const jsonMatch = stripped.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
      const cleaned = jsonMatch?.[0] ?? stripped;

      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        return { success: false, error: 'Failed to parse JSON response', raw: text };
      }

      const validated = schema.safeParse(parsed);
      if (!validated.success) {
        return {
          success: false,
          error: `Schema validation failed: ${validated.error.message}`,
          raw: cleaned,
        };
      }

      return {
        success: true,
        data: validated.data,
        usage: {
          input_tokens: data.usage?.prompt_tokens ?? 0,
          output_tokens: data.usage?.completion_tokens ?? 0,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }

  /**
   * Generate a structured response with image inputs (for QualityControlAgent).
   * Uses Llama 4 Scout vision model; falls back to text-only on error.
   */
  async generateStructuredWithImages<T>(
    systemPrompt: string,
    userMessage: string,
    images: ImageBlock[],
    schema: z.ZodType<T>,
    toolName: string,
    toolDescription: string
  ): Promise<ClaudeResult<T>> {
    if (this.mockMode) return mockStructuredResponse(schema, toolName);
    try {
      const jsonSchema = zodToJsonSchema(schema, { name: toolName, nameStrategy: 'title' });
      const { $schema: _s, definitions: _d, ...cleanSchema } = jsonSchema as Record<string, unknown>;

      const systemWithSchema = `${systemPrompt}

You MUST respond with a JSON object that EXACTLY matches this schema for "${toolName}":
${JSON.stringify(cleanSchema, null, 2)}

Return ONLY valid JSON. No markdown fences, no explanation, no extra text.`;

      // Build content array with images
      const imageParts: GroqContentPart[] = await Promise.all(
        images.map(async (img): Promise<GroqContentPart> => {
          if (img.source.type === 'base64') {
            return {
              type: 'image_url',
              image_url: { url: `data:${img.source.media_type};base64,${img.source.data}` },
            };
          } else {
            // Fetch URL image using https.request (handles TLS issues)
            const srcUrl = (img.source as { type: 'url'; url: string }).url;
            const { b64, mime } = await new Promise<{ b64: string; mime: string }>((resolve, reject) => {
              const url = new URL(srcUrl);
              const req = https.request({ hostname: url.hostname, path: url.pathname + url.search, method: 'GET', ...TLS_OPTS }, (res) => {
                const chunks: Buffer[] = [];
                res.on('data', (c: Buffer) => chunks.push(c));
                res.on('end', () => resolve({ b64: Buffer.concat(chunks).toString('base64'), mime: res.headers['content-type'] ?? 'image/jpeg' }));
              });
              req.on('error', reject);
              req.end();
            });
            return { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } };
          }
        })
      );

      const messages: GroqMessage[] = [
        { role: 'system', content: systemWithSchema },
        {
          role: 'user',
          content: [...imageParts, { type: 'text', text: userMessage }],
        },
      ];

      try {
        const data = await this.callGroq(VISION_MODEL, messages, { json: true });
        const text = data.choices[0]?.message?.content?.trim() ?? '';
        const cleaned = text.replace(/^```json\n?/, '').replace(/^```\n?/, '').replace(/\n?```$/, '');

        let parsed: unknown;
        try {
          parsed = JSON.parse(cleaned);
        } catch {
          return { success: false, error: 'Failed to parse JSON response', raw: text };
        }

        const validated = schema.safeParse(parsed);
        if (!validated.success) {
          return { success: false, error: `Schema validation failed: ${validated.error.message}`, raw: cleaned };
        }

        return {
          success: true,
          data: validated.data,
          usage: {
            input_tokens: data.usage?.prompt_tokens ?? 0,
            output_tokens: data.usage?.completion_tokens ?? 0,
          },
        };
      } catch {
        // Vision model unavailable — fall back to text-only
        return this.generateStructured(systemPrompt, userMessage, schema, toolName, toolDescription);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }

  /**
   * Simple text generation.
   */
  async generateText(
    systemPrompt: string,
    userMessage: string,
    maxTokens: number = 1024
  ): Promise<ClaudeResult<string>> {
    if (this.mockMode) {
      return { success: true, data: '[MOCK LLM] Generated text response', usage: { input_tokens: 0, output_tokens: 0 } };
    }
    try {
      const data = await this.callGroq(MODEL, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ], { maxTokens });

      return {
        success: true,
        data: data.choices[0]?.message?.content ?? '',
        usage: {
          input_tokens: data.usage?.prompt_tokens ?? 0,
          output_tokens: data.usage?.completion_tokens ?? 0,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }
}

// Singleton
const globalForLLM = globalThis as unknown as { claude?: ClaudeClient };
export const claudeClient = (() => {
  if (!globalForLLM.claude) {
    globalForLLM.claude = new ClaudeClient();
  }
  return globalForLLM.claude;
})();
