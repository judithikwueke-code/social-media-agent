'use client';

import {
  AbsoluteFill,
  Img,
  Video,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
  staticFile,
} from 'remotion';
import type { SceneBeat } from '@/types/content';
import type { WordTimestamp } from '@/lib/elevenlabs';

interface ContentScenesProps {
  startFrame: number;
  framesPerScene: number;
  scriptBeats: SceneBeat[];
  bRollUrls: string[];
  wordTimestamps: WordTimestamp[];
  brandColors: { primary: string; accent: string; text: string };
  captionStyle: {
    position: 'bottom-20' | 'bottom-10' | 'center';
    highlightCurrentWord: boolean;
    highlightColor: string;
    maxWordsPerLine: number;
  };
  logoUrl?: string;
  totalDurationFrames: number;
  bRollClipUrls?: string[];
}

type SceneMotionType = 'punch_zoom' | 'slide_left' | 'slide_right' | 'kb_zoom_out' | 'push_up' | 'whip_pan' | 'drift_diagonal' | 'rack_focus';

const MOTION_SEQUENCE: SceneMotionType[] = [
  'punch_zoom',
  'slide_left',
  'drift_diagonal',
  'slide_right',
  'punch_zoom',
  'push_up',
  'whip_pan',
  'kb_zoom_out',
];

// ─── Easing helpers ───────────────────────────────────────────────────────────
function easeInOut(t: number): number {
  return Easing.inOut(Easing.cubic)(t);
}
function easeOut(t: number): number {
  return Easing.out(Easing.cubic)(t);
}
function easeInExpo(t: number): number {
  return Easing.in(Easing.exp)(t);
}

// ─── Word-highlight captions ──────────────────────────────────────────────────
function Captions({
  currentTimeSeconds,
  wordTimestamps,
  captionStyle,
  brandColors,
}: {
  currentTimeSeconds: number;
  wordTimestamps: WordTimestamp[];
  captionStyle: ContentScenesProps['captionStyle'];
  brandColors: ContentScenesProps['brandColors'];
}) {
  if (wordTimestamps.length === 0) return null;

  const maxWords = captionStyle.maxWordsPerLine;
  const bottomPos = captionStyle.position === 'bottom-20' ? '8%' : '5%';

  // Page-based grouping: split all words into fixed pages of maxWords.
  // Pages never shift mid-display — only flip to next page when exhausted.
  const pages: WordTimestamp[][] = [];
  for (let i = 0; i < wordTimestamps.length; i += maxWords) {
    pages.push(wordTimestamps.slice(i, i + maxWords));
  }

  // Find which page contains the current or next-upcoming word
  const currentWordIdx = wordTimestamps.findIndex(
    (wt) => currentTimeSeconds >= wt.start && currentTimeSeconds <= wt.end
  );
  const nextWordIdx = currentWordIdx < 0
    ? wordTimestamps.findIndex((wt) => currentTimeSeconds < wt.start)
    : currentWordIdx;
  if (nextWordIdx < 0) return null;

  const pageIdx = Math.floor(nextWordIdx / maxWords);
  const page = pages[pageIdx];
  if (!page) return null;

  return (
    <div style={{ position: 'absolute', bottom: bottomPos, left: 40, right: 40, textAlign: 'center' }}>
      <div
        style={{
          display: 'inline-block',
          background: 'rgba(0,0,0,0.72)',
          borderRadius: 10,
          padding: '10px 22px',
          backdropFilter: 'blur(6px)',
          maxWidth: '90%',
        }}
      >
        <p style={{ fontFamily: 'Inter, sans-serif', fontSize: 46, fontWeight: 900, lineHeight: 1.2, margin: 0, letterSpacing: '-0.01em' }}>
          {page.map((wt, i) => {
            const isCurrent = currentTimeSeconds >= wt.start && currentTimeSeconds <= wt.end;
            return (
              <span
                key={`${wt.word}-${pageIdx}-${i}`}
                style={{
                  color: isCurrent ? '#FFEF00' : 'rgba(255,255,255,0.88)',
                  fontWeight: isCurrent ? 900 : 700,
                  display: 'inline',
                }}
              >
                {wt.word}{' '}
              </span>
            );
          })}
        </p>
      </div>
    </div>
  );
}

// ─── Cinematic color grade overlay ───────────────────────────────────────────
function ColorGrade({ motionType }: { motionType: SceneMotionType }) {
  // Warm/cool tint per motion type for variety
  const tints: Record<SceneMotionType, string> = {
    punch_zoom:      'rgba(255,220,160,0.12)',
    slide_left:      'rgba(160,200,255,0.10)',
    slide_right:     'rgba(255,200,160,0.12)',
    kb_zoom_out:     'rgba(255,240,200,0.13)',
    push_up:         'rgba(200,255,220,0.10)',
    whip_pan:        'rgba(255,180,120,0.15)',
    drift_diagonal:  'rgba(220,180,255,0.10)',
    rack_focus:      'rgba(255,240,220,0.13)',
  };
  return (
    <AbsoluteFill style={{ background: tints[motionType], mixBlendMode: 'overlay', pointerEvents: 'none' }} />
  );
}

// ─── Film grain overlay ───────────────────────────────────────────────────────
function FilmGrain({ frame }: { frame: number }) {
  // Animate the SVG noise by shifting the base frequency slightly each frame
  const shift = ((frame * 7) % 100) / 100;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: 0.045 }}>
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
        <filter id={`grain-${frame % 8}`}>
          <feTurbulence type="fractalNoise" baseFrequency={`${0.65 + shift * 0.05}`} numOctaves="4" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#grain-${frame % 8})`} />
      </svg>
    </AbsoluteFill>
  );
}

// ─── Single image with cinematic motion ──────────────────────────────────────
function AnimatedImage({
  url,
  motionType,
  localFrame,
  totalFrames,
  fps,
}: {
  url: string;
  motionType: SceneMotionType;
  localFrame: number;
  totalFrames: number;
  fps: number;
}) {
  const t = totalFrames > 0 ? localFrame / totalFrames : 0;
  const tEased = easeInOut(Math.min(t, 1));
  const tOut = easeOut(Math.min(t, 1));
  let transform = '';
  let filterStyle = '';

  if (motionType === 'punch_zoom') {
    const punch = spring({
      frame: localFrame,
      fps,
      config: { damping: 18, stiffness: 350, mass: 0.35 },
      from: 1.45,
      to: 1.0,
    });
    const drift = interpolate(t, [0, 1], [1.0, 1.08], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = localFrame < 10 ? punch : 1.0 + (drift - 1.0) * tEased;
    transform = `scale(${scale})`;

  } else if (motionType === 'slide_left') {
    const slideIn = spring({
      frame: localFrame,
      fps,
      config: { damping: 22, stiffness: 300, mass: 0.45 },
      from: 10,
      to: 0,
    });
    const panX = interpolate(tEased, [0, 1], [0, -6], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(tOut, [0, 1], [1.12, 1.04], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const translateX = localFrame < 14 ? slideIn : panX;
    transform = `scale(${scale}) translateX(${translateX}%)`;

  } else if (motionType === 'slide_right') {
    const slideIn = spring({
      frame: localFrame,
      fps,
      config: { damping: 22, stiffness: 300, mass: 0.45 },
      from: -10,
      to: 0,
    });
    const panX = interpolate(tEased, [0, 1], [0, 6], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(tOut, [0, 1], [1.12, 1.04], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const translateX = localFrame < 14 ? slideIn : panX;
    transform = `scale(${scale}) translateX(${translateX}%)`;

  } else if (motionType === 'push_up') {
    const pushY = spring({
      frame: localFrame,
      fps,
      config: { damping: 18, stiffness: 240, mass: 0.55 },
      from: 8,
      to: 0,
    });
    const driftY = interpolate(tEased, [0, 1], [0, -4], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(tOut, [0, 1], [1.14, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const translateY = localFrame < 16 ? pushY : driftY;
    transform = `scale(${scale}) translateY(${translateY}%)`;

  } else if (motionType === 'whip_pan') {
    const panX = spring({
      frame: localFrame,
      fps,
      config: { damping: 24, stiffness: 240, mass: 0.7 },
      from: 16,
      to: 0,
    });
    const driftX = interpolate(tEased, [0, 1], [0, -7], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const blur = interpolate(localFrame, [0, 12], [12, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(tOut, [0, 1], [1.18, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const translateX = localFrame < 18 ? panX : driftX;
    transform = `scale(${scale}) translateX(${translateX}%)`;
    filterStyle = blur > 0 ? `blur(${(blur * 0.35).toFixed(2)}px)` : '';

  } else if (motionType === 'drift_diagonal') {
    // Smooth diagonal drift — top-left to bottom-right
    const panX = interpolate(tEased, [0, 1], [-3, 3], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const panY = interpolate(tEased, [0, 1], [-3, 2], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(tOut, [0, 1], [1.14, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    transform = `scale(${scale}) translateX(${panX}%) translateY(${panY}%)`;

  } else if (motionType === 'rack_focus') {
    // Starts slightly defocused, snaps sharp, then slow zoom
    const focusBlur = interpolate(localFrame, [0, 10], [4, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(tEased, [0, 1], [1.02, 1.14], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    transform = `scale(${scale})`;
    filterStyle = focusBlur > 0 ? `blur(${focusBlur.toFixed(1)}px)` : '';

  } else {
    // kb_zoom_out — starts zoomed in, pulls back for reveal
    const scale = interpolate(tEased, [0, 1], [1.18, 1.04], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const panX = interpolate(tEased, [0, 1], [4, -2], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    transform = `scale(${scale}) translateX(${panX}%)`;
  }

  if (!url) {
    return <AbsoluteFill style={{ background: '#0A0A0A' }} />;
  }

  return (
    <Img
      src={url}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        objectPosition: 'center',
        transform,
        filter: filterStyle || undefined,
        transformOrigin: 'center center',
        willChange: 'transform',
      }}
    />
  );
}

// ─── ContentScenes ────────────────────────────────────────────────────────────
export function ContentScenes({
  startFrame,
  framesPerScene,
  scriptBeats,
  bRollUrls,
  wordTimestamps,
  brandColors,
  captionStyle,
  logoUrl,
  totalDurationFrames,
  bRollClipUrls,
}: ContentScenesProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const relativeFrame = frame - startFrame;
  if (relativeFrame < 0 || relativeFrame >= totalDurationFrames) return null;

  const currentSceneIdx = Math.min(
    Math.floor(relativeFrame / framesPerScene),
    scriptBeats.length - 1
  );
  const sceneLocalFrame = relativeFrame - currentSceneIdx * framesPerScene;
  const currentBeat = scriptBeats[currentSceneIdx];
  if (!currentBeat) return null;

  const motionType = MOTION_SEQUENCE[currentSceneIdx % MOTION_SEQUENCE.length] ?? 'drift_diagonal';

  // Use animated video clip if available for this scene
  const sceneClipUrl = bRollClipUrls?.[currentSceneIdx] ?? '';
  const hasClip = Boolean(sceneClipUrl);

  const primaryUrl = bRollUrls[currentSceneIdx] ?? bRollUrls[0];
  const extraUrl = bRollUrls[scriptBeats.length + currentSceneIdx] ?? null;
  const cutFrame = Math.floor(framesPerScene * 0.55);
  const useQuickCut = extraUrl !== null && framesPerScene >= 45;
  const isAfterCut = useQuickCut && sceneLocalFrame >= cutFrame;
  const currentUrl = (isAfterCut && extraUrl) ? extraUrl : (primaryUrl ?? '');

  const clipLocalFrame = isAfterCut ? sceneLocalFrame - cutFrame : sceneLocalFrame;
  const clipTotalFrames = isAfterCut ? framesPerScene - cutFrame : (useQuickCut ? cutFrame : framesPerScene);

  // Scene fade — snappier in, smooth out
  const fadeIn = interpolate(sceneLocalFrame, [0, 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = !isAfterCut
    ? interpolate(sceneLocalFrame, [framesPerScene - 5, framesPerScene], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 1;
  const sceneOpacity = Math.min(fadeIn, fadeOut);

  // Quick-cut flash
  const cutFlash = useQuickCut
    ? interpolate(sceneLocalFrame, [cutFrame - 1, cutFrame, cutFrame + 3], [0, 0.7, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 0;

  // Progress bar
  const progressWidth = interpolate(relativeFrame, [0, totalDurationFrames], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // On-screen text card
  const cardY = spring({ frame: sceneLocalFrame, fps, config: { damping: 16, stiffness: 180, mass: 0.5 }, from: 60, to: 0 });
  const cardOpacity = interpolate(sceneLocalFrame, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const currentTimeSeconds = (startFrame + relativeFrame) / fps;
  const subClipMotion: SceneMotionType = isAfterCut ? 'punch_zoom' : motionType;

  return (
    <AbsoluteFill style={{ opacity: sceneOpacity }}>
      {/* B-roll: use animated video clip if available, else static image with motion */}
      <AbsoluteFill style={{ overflow: 'hidden' }}>
        {hasClip ? (
          <Video
            src={sceneClipUrl}
            startFrom={0}
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
          />
        ) : (
          <AnimatedImage
            url={currentUrl}
            motionType={subClipMotion}
            localFrame={clipLocalFrame}
            totalFrames={clipTotalFrames}
            fps={fps}
          />
        )}
      </AbsoluteFill>

      {/* Color grade tint */}
      <ColorGrade motionType={subClipMotion} />

      {/* Film grain */}
      <FilmGrain frame={frame} />

      {/* Quick-cut flash */}
      {cutFlash > 0 && (
        <AbsoluteFill style={{ background: '#fff', opacity: cutFlash, pointerEvents: 'none' }} />
      )}

      {/* Vignette — heavier at corners */}
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,0.55) 75%, rgba(0,0,0,0.92) 100%)',
          pointerEvents: 'none',
        }}
      />
      {/* Bottom gradient for caption readability */}
      <AbsoluteFill
        style={{
          background: 'linear-gradient(to bottom, transparent 45%, rgba(0,0,0,0.7) 72%, rgba(0,0,0,0.95) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* On-screen text card */}
      {currentBeat.on_screen_text && (
        <div
          style={{
            position: 'absolute',
            top: '28%',
            left: 20,
            right: 20,
            transform: `translateY(${cardY}px)`,
            opacity: cardOpacity,
          }}
        >
          <div
            style={{
              background: 'rgba(0,0,0,0.82)',
              borderLeft: `6px solid ${brandColors.accent}`,
              padding: '14px 18px',
              borderRadius: '0 12px 12px 0',
              backdropFilter: 'blur(8px)',
            }}
          >
            <p style={{ color: brandColors.text, fontSize: 28, fontWeight: 800, margin: 0, lineHeight: 1.25, fontFamily: 'Inter, sans-serif', letterSpacing: '-0.02em' }}>
              {currentBeat.on_screen_text}
            </p>
          </div>
        </div>
      )}

      {/* Word-highlight captions */}
      <Captions
        currentTimeSeconds={currentTimeSeconds}
        wordTimestamps={wordTimestamps}
        captionStyle={captionStyle}
        brandColors={brandColors}
      />

      {/* Logo watermark */}
      {logoUrl && (
        <div style={{ position: 'absolute', bottom: 76, right: 14, opacity: 0.3 }}>
          <Img src={logoUrl} style={{ height: 26, width: 'auto', objectFit: 'contain' }} />
        </div>
      )}

      {/* Progress bar */}
      <div style={{ position: 'absolute', bottom: 0, left: 0, height: 4, width: `${progressWidth}%`, background: brandColors.accent, borderRadius: '0 2px 2px 0', boxShadow: `0 0 12px ${brandColors.accent}, 0 0 4px ${brandColors.accent}` }} />
    </AbsoluteFill>
  );
}
