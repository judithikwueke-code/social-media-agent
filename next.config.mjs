/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000'] },
    serverComponentsExternalPackages: [
      'inngest',
      '@prisma/client',
      'prisma',
      'fluent-ffmpeg',
      '@ffmpeg-installer/ffmpeg',
      '@remotion/bundler',
      '@remotion/renderer',
      '@remotion/core',
      'remotion',
      '@google/generative-ai',
      'groq-sdk',
    ],
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: 'replicate.delivery' },
      { protocol: 'https', hostname: 'pbxt.replicate.delivery' },
    ],
  },
};

export default nextConfig;
