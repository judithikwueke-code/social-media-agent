'use client';

import {
  AbsoluteFill,
  Audio,
  Composition,
  staticFile,
} from 'remotion';
import { HookScene } from './HookScene';
import { ContentScenes } from './ContentScenes';
import { OutroScene } from './OutroScene';
import type { WordTimestamp } from '@/lib/elevenlabs';
import type { ContentBrief } from '@/types/content';
import type { VideoProductionConfig } from '@/types/config';

// ─── Composition Props ────────────────────────────────────────────────────────
export interface ShortVideoProps {
  brief: ContentBrief;
  videoConfig: VideoProductionConfig;
  voiceoverUrl: string;
  wordTimestamps: WordTimestamp[];
  hookImageUrl: string;
  hookClipUrl?: string;       // Optional video clip to replace hook image
  bRollUrls: string[];
  bRollClipUrls?: string[];
  outroImageUrl: string;
  outroClipUrl?: string;      // Optional video clip to replace outro image
  logoUrl?: string;
  backgroundMusicUrl?: string;
}

// ─── Frame Constants ──────────────────────────────────────────────────────────
const FPS = 30;
const HOOK_DURATION_FRAMES = 90;  // 3 seconds
const OUTRO_DURATION_FRAMES = 150; // 5 seconds

// ─── ShortVideo Root Composition ─────────────────────────────────────────────
export function ShortVideo({
  brief,
  videoConfig,
  voiceoverUrl,
  wordTimestamps,
  hookImageUrl,
  hookClipUrl,
  bRollUrls,
  bRollClipUrls,
  outroImageUrl,
  outroClipUrl,
  logoUrl,
  backgroundMusicUrl,
}: ShortVideoProps) {
  const totalContentFrames =
    brief.estimated_duration_seconds * FPS - HOOK_DURATION_FRAMES - OUTRO_DURATION_FRAMES;
  const contentSceneCount = brief.script_beats.length;
  const framesPerScene = Math.floor(totalContentFrames / contentSceneCount);

  const outroStartFrame =
    HOOK_DURATION_FRAMES + framesPerScene * contentSceneCount;

  return (
    <AbsoluteFill style={{ backgroundColor: videoConfig.brandColors.primary }}>
      {/* Full voiceover audio */}
      {voiceoverUrl ? <Audio src={voiceoverUrl} /> : null}

      {/* Optional background music (very low volume) */}
      {backgroundMusicUrl && (
        <Audio
          src={backgroundMusicUrl}
          volume={0.08}
        />
      )}

      {/* Hook Scene: 0 → 90 frames (0–3s) */}
      <HookScene
        startFrame={0}
        durationFrames={HOOK_DURATION_FRAMES}
        hookSpoken={brief.hook_spoken}
        hookImageUrl={hookImageUrl}
        hookClipUrl={hookClipUrl}
        brandColors={videoConfig.brandColors}
        fontDisplay={videoConfig.fontDisplay}
      />

      {/* Content Scenes: 90 → outro start */}
      <ContentScenes
        startFrame={HOOK_DURATION_FRAMES}
        framesPerScene={framesPerScene}
        scriptBeats={brief.script_beats}
        bRollUrls={bRollUrls}
        bRollClipUrls={bRollClipUrls}
        wordTimestamps={wordTimestamps}
        brandColors={videoConfig.brandColors}
        captionStyle={videoConfig.captionStyle}
        logoUrl={logoUrl}
        totalDurationFrames={framesPerScene * contentSceneCount}
      />

      {/* Outro Scene: outroStart → end */}
      <OutroScene
        startFrame={outroStartFrame}
        durationFrames={OUTRO_DURATION_FRAMES}
        ctaSpoken={brief.cta_spoken}
        outroImageUrl={outroImageUrl}
        outroClipUrl={outroClipUrl}
        brandColors={videoConfig.brandColors}
        fontDisplay={videoConfig.fontDisplay}
        logoUrl={logoUrl}
        websiteUrl={
          typeof process !== 'undefined'
            ? process.env.NEXT_PUBLIC_APP_URL ?? ''
            : ''
        }
      />
    </AbsoluteFill>
  );
}

// ─── Register Composition ─────────────────────────────────────────────────────
export function RemotionRoot() {
  return (
    <>
      <Composition
        id="ShortVideo"
        component={ShortVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={900} // 30s @ 30fps
        fps={FPS}
        width={576}
        height={1024}
        defaultProps={{
          brief: {} as ContentBrief,
          videoConfig: {
            targetDurationSeconds: 30,
            aspectRatio: '9:16',
            brandColors: { primary: '#0A0A0A', accent: '#00C27C', text: '#FFFFFF' },
            fontDisplay: 'Syne',
            overlayStyle: 'minimal-dark',
            captionStyle: {
              position: 'bottom-20',
              highlightCurrentWord: true,
              highlightColor: '#00C27C',
              maxWordsPerLine: 6,
            },
            logoUrl: '',
          },
          voiceoverUrl: '',
          wordTimestamps: [],
          hookImageUrl: '',
          bRollUrls: [],
          outroImageUrl: '',
        }}
      />
    </>
  );
}
