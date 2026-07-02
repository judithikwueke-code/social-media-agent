/**
 * Voiceover generation via ElevenLabs direct API.
 * Free tier: 10,000 characters/month.
 *
 * Required env: ELEVENLABS_API_KEY
 */

const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';

function getApiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY env var is not set');
  return key;
}

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface VoiceoverResult {
  audio: Buffer;
  durationSeconds: number;
  characterCount: number;
}

export interface VoiceoverWithTimestampsResult extends VoiceoverResult {
  wordTimestamps: WordTimestamp[];
}

export async function generateVoiceoverWithTimestamps(
  text: string,
  voiceId: string,
  settings: { stability: number; similarity_boost: number; style: number; speaking_rate?: number }
): Promise<VoiceoverWithTimestampsResult> {
  const apiKey = getApiKey();

  console.log(`[ElevenLabs] Generating voiceover, voice: ${voiceId}, chars: ${text.length}`);

  const res = await fetch(`${ELEVENLABS_BASE}/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_turbo_v2_5',
      voice_settings: {
        stability: settings.stability,
        similarity_boost: settings.similarity_boost,
        style: settings.style,
        use_speaker_boost: true,
        speed: settings.speaking_rate ?? 1.0,
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`ElevenLabs API error ${res.status}: ${errText}`);
  }

  const audio = Buffer.from(await res.arrayBuffer());

  // Estimate word-level timestamps from character count (no extra API call needed)
  const words = text.trim().split(/\s+/);
  const estimatedDuration = text.length / 15; // ~15 chars/sec at normal speech rate
  const wordTimestamps: WordTimestamp[] = words.map((word, i) => ({
    word,
    start: (i / words.length) * estimatedDuration,
    end: ((i + 1) / words.length) * estimatedDuration,
  }));

  return {
    audio,
    durationSeconds: estimatedDuration,
    characterCount: text.length,
    wordTimestamps,
  };
}

export function voiceoverCacheKey(text: string, voiceId: string): string {
  const hash = `${voiceId}_${text.slice(0, 50).replace(/\s+/g, '_')}_${text.length}`;
  return hash.replace(/[^a-zA-Z0-9_]/g, '');
}
