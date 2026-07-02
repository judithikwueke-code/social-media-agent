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

interface OutroSceneProps {
  startFrame: number;
  durationFrames: number;
  ctaSpoken: string;
  outroImageUrl: string;
  outroClipUrl?: string;
  brandColors: { primary: string; accent: string; text: string };
  fontDisplay: string;
  logoUrl?: string;
  websiteUrl: string;
}

export function OutroScene({
  startFrame,
  durationFrames,
  ctaSpoken,
  outroImageUrl,
  outroClipUrl,
  brandColors,
  fontDisplay,
  logoUrl,
  websiteUrl,
}: OutroSceneProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const relativeFrame = frame - startFrame;
  if (relativeFrame < 0 || relativeFrame >= durationFrames) return null;

  // Slow zoom — person stays sharp, no blur
  const imageScale = interpolate(relativeFrame, [0, durationFrames], [1.0, 1.06], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Overlay fades in from bottom up
  const overlayOpacity = interpolate(relativeFrame, [0, 15], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // CTA text springs up from below
  const ctaY = spring({
    frame: relativeFrame - 4,
    fps,
    config: { damping: 16, stiffness: 160, mass: 0.55 },
    from: 60,
    to: 0,
  });

  const ctaOpacity = interpolate(relativeFrame, [4, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Logo + URL fades in later
  const detailOpacity = interpolate(relativeFrame, [22, 40], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Accent bar width springs in
  const accentWidth = spring({
    frame: relativeFrame - 10,
    fps,
    config: { damping: 20, stiffness: 140, mass: 0.7 },
    from: 0,
    to: 56,
  });

  const cleanUrl = websiteUrl.replace('https://', '').replace('http://', '');

  return (
    <AbsoluteFill>
      {/* Influencer outro frame — video clip or static image */}
      <AbsoluteFill style={{ overflow: 'hidden' }}>
        {outroClipUrl ? (
          <Video
            src={outroClipUrl}
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
          />
        ) : outroImageUrl ? (
          <Img
            src={outroImageUrl}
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

      {/* Bottom-up brand color overlay */}
      <AbsoluteFill
        style={{
          opacity: overlayOpacity,
          background: `linear-gradient(to top, ${brandColors.primary} 0%, ${brandColors.primary}EE 30%, rgba(0,0,0,0.6) 55%, transparent 75%)`,
        }}
      />

      {/* CTA content */}
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          justifyContent: 'flex-end',
          padding: '0 28px 72px',
          gap: 10,
        }}
      >
        {/* Accent bar */}
        <div
          style={{
            height: 4,
            width: accentWidth,
            background: brandColors.accent,
            borderRadius: 2,
            opacity: ctaOpacity,
          }}
        />

        {/* CTA Text */}
        <p
          style={{
            fontFamily: `'${fontDisplay}', 'Inter', sans-serif`,
            fontSize: 40,
            fontWeight: 900,
            color: brandColors.text,
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            margin: 0,
            transform: `translateY(${ctaY}px)`,
            opacity: ctaOpacity,
            textShadow: '0 2px 20px rgba(0,0,0,0.6)',
          }}
        >
          {ctaSpoken}
        </p>

        {/* URL + logo row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            opacity: detailOpacity,
          }}
        >
          {logoUrl && (
            <Img
              src={logoUrl}
              style={{ height: 28, width: 'auto', objectFit: 'contain' }}
            />
          )}
          {cleanUrl && (
            <p
              style={{
                fontFamily: 'Inter, sans-serif',
                fontSize: 18,
                fontWeight: 700,
                color: brandColors.accent,
                margin: 0,
                letterSpacing: '0.02em',
              }}
            >
              {cleanUrl}
            </p>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
