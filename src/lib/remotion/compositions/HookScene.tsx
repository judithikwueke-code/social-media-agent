'use client';

import {
  AbsoluteFill,
  Img,
  Video,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

interface HookSceneProps {
  startFrame: number;
  durationFrames: number;
  hookSpoken: string;
  hookImageUrl: string;
  hookClipUrl?: string;
  brandColors: { primary: string; accent: string; text: string };
  fontDisplay: string;
}

export function HookScene({
  startFrame,
  durationFrames,
  hookSpoken,
  hookImageUrl,
  hookClipUrl,
  brandColors,
  fontDisplay,
}: HookSceneProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const relativeFrame = frame - startFrame;
  if (relativeFrame < 0 || relativeFrame >= durationFrames) return null;

  // Zoom in from center — no blur, full clarity
  const imageScale = interpolate(relativeFrame, [0, durationFrames], [1.0, 1.08], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Text spring: pops in with energy
  const textY = spring({
    frame: relativeFrame,
    fps,
    config: { damping: 14, stiffness: 180, mass: 0.5 },
    from: 40,
    to: 0,
  });

  const textOpacity = interpolate(relativeFrame, [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Accent bar width springs in
  const accentWidth = spring({
    frame: relativeFrame - 6,
    fps,
    config: { damping: 18, stiffness: 160, mass: 0.6 },
    from: 0,
    to: 64,
  });

  // Split hook text into words for staggered animation
  const words = hookSpoken.split(' ');

  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: brandColors.primary }}>
      {/* Influencer frame — video clip or static image */}
      <AbsoluteFill>
        {hookClipUrl ? (
          <Video
            src={hookClipUrl}
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
          />
        ) : hookImageUrl ? (
          <Img
            src={hookImageUrl}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center top',
              transform: `scale(${imageScale})`,
              transformOrigin: 'center top',
            }}
          />
        ) : (
          <AbsoluteFill style={{ background: '#0A0A0A' }} />
        )}
      </AbsoluteFill>

      {/* Bottom gradient for text legibility */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(to bottom, transparent 35%, rgba(0,0,0,0.3) 55%, rgba(0,0,0,0.92) 100%)',
        }}
      />

      {/* Hook text — bottom third */}
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          padding: '0 28px 80px',
          gap: 12,
        }}
      >
        {/* Accent bar */}
        <div
          style={{
            height: 4,
            width: accentWidth,
            background: brandColors.accent,
            borderRadius: 2,
            opacity: textOpacity,
          }}
        />

        {/* Words — each word rendered individually for impact */}
        <div
          style={{
            transform: `translateY(${textY}px)`,
            opacity: textOpacity,
          }}
        >
          <p
            style={{
              fontFamily: `'${fontDisplay}', 'Inter', sans-serif`,
              fontSize: 46,
              fontWeight: 900,
              color: brandColors.text,
              lineHeight: 1.1,
              letterSpacing: '-0.03em',
              margin: 0,
              textShadow: '0 2px 24px rgba(0,0,0,0.8)',
            }}
          >
            {words.map((word, i) => {
              // Highlight every 3rd word with accent color
              const isAccent = i % 3 === 0;
              return (
                <span
                  key={i}
                  style={{ color: isAccent ? brandColors.accent : brandColors.text }}
                >
                  {word}
                  {i < words.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </p>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
