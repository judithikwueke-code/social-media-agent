-- ============================================================
-- Content Pipeline Agent — Initial Schema + RLS Policies
-- Run after: npx prisma db push
-- ============================================================

-- Enable Row Level Security on all tables
ALTER TABLE trend_signals    ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_briefs   ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_schedule    ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_analytics   ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategy_memory  ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_tokens  ENABLE ROW LEVEL SECURITY;

-- ─── Service Role Policies (agents use service role, bypasses RLS) ──────────
-- Agents run server-side with SUPABASE_SERVICE_ROLE_KEY — full access

CREATE POLICY "service_role_all_trend_signals" ON trend_signals
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_content_briefs" ON content_briefs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_post_schedule" ON post_schedule
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_post_analytics" ON post_analytics
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_strategy_memory" ON strategy_memory
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_platform_tokens" ON platform_tokens
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ─── Authenticated User Policies (dashboard reads) ──────────────────────────
-- Authenticated users can read all pipeline data (single-tenant setup)
-- Extend this with user_id filtering for multi-tenant

CREATE POLICY "authenticated_read_trend_signals" ON trend_signals
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated_read_content_briefs" ON content_briefs
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated_read_post_schedule" ON post_schedule
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated_read_post_analytics" ON post_analytics
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated_read_strategy_memory" ON strategy_memory
  FOR SELECT TO authenticated USING (true);

-- Platform tokens: only service_role can read (never expose to dashboard directly)
-- Dashboard shows connection status via a server action, not direct DB read

-- ─── Storage Buckets ────────────────────────────────────────────────────────

-- Video storage bucket (private — served via signed URLs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'videos',
  'videos',
  false,
  524288000, -- 500MB per file
  ARRAY['video/mp4', 'video/quicktime', 'video/webm']
)
ON CONFLICT (id) DO NOTHING;

-- Image/thumbnail storage bucket (public — direct URL access)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'images',
  'images',
  true,
  10485760, -- 10MB per file
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Audio storage bucket (private — voiceovers cached here)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'audio',
  'audio',
  false,
  52428800, -- 50MB per file
  ARRAY['audio/mpeg', 'audio/mp3']
)
ON CONFLICT (id) DO NOTHING;

-- Storage policies
CREATE POLICY "service_role_videos" ON storage.objects
  FOR ALL TO service_role USING (bucket_id = 'videos') WITH CHECK (bucket_id = 'videos');

CREATE POLICY "service_role_images" ON storage.objects
  FOR ALL TO service_role USING (bucket_id = 'images') WITH CHECK (bucket_id = 'images');

CREATE POLICY "service_role_audio" ON storage.objects
  FOR ALL TO service_role USING (bucket_id = 'audio') WITH CHECK (bucket_id = 'audio');

CREATE POLICY "authenticated_read_images" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'images');

-- ─── Indexes (beyond Prisma-generated) ──────────────────────────────────────

-- Fast lookup for scheduler: find next available slot
CREATE INDEX IF NOT EXISTS idx_schedule_platform_slot_date
  ON post_schedule(platform, slot, scheduledFor)
  WHERE status NOT IN ('failed', 'skipped');

-- Fast lookup for analytics collection
CREATE INDEX IF NOT EXISTS idx_analytics_pending
  ON post_schedule(postedAt, platform)
  WHERE status = 'posted' AND platform_post_id IS NOT NULL;
