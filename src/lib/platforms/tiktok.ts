import axios from 'axios';

const TIKTOK_API_BASE = 'https://open.tiktokapis.com/v2';
const TIKTOK_AUTH_BASE = 'https://www.tiktok.com/v2';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TikTokTokens {
  accessToken: string;
  refreshToken: string;
  openId: string;
  expiresAt: Date;
  scopes: string[];
}

export interface TikTokPostResult {
  platformPostId: string;
  platformPostUrl?: string;
}

export interface TikTokVideoMetrics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
}

// ─── OAuth helpers ────────────────────────────────────────────────────────────

/**
 * Build the TikTok OAuth redirect URL — send user here to authorize.
 */
export function buildTikTokAuthUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY!,
    scope: 'user.info.basic,video.publish,video.upload',
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
  });
  return `${TIKTOK_AUTH_BASE}/auth/authorize/?${params.toString()}`;
}

/**
 * Exchange auth code for access + refresh tokens.
 */
export async function exchangeTikTokCode(
  code: string,
  redirectUri: string
): Promise<TikTokTokens> {
  const res = await axios.post<{
    data: {
      access_token: string;
      refresh_token: string;
      open_id: string;
      expires_in: number;
      refresh_expires_in: number;
      scope: string;
    };
    error: { code: string; message: string; log_id: string };
  }>(
    `${TIKTOK_API_BASE}/oauth/token/`,
    new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY!,
      client_secret: process.env.TIKTOK_CLIENT_SECRET!,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );

  const { data, error } = res.data;
  if (error?.code !== 'ok') {
    throw new Error(`TikTok token exchange failed: ${error?.message ?? 'unknown'}`);
  }

  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    openId: data.open_id,
    expiresAt,
    scopes: data.scope.split(','),
  };
}

/**
 * Refresh an expiring access token.
 */
export async function refreshTikTokToken(refreshToken: string): Promise<TikTokTokens> {
  const res = await axios.post<{
    data: {
      access_token: string;
      refresh_token: string;
      open_id: string;
      expires_in: number;
      scope: string;
    };
    error: { code: string; message: string; log_id: string };
  }>(
    `${TIKTOK_API_BASE}/oauth/token/`,
    new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY!,
      client_secret: process.env.TIKTOK_CLIENT_SECRET!,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );

  const { data, error } = res.data;
  if (error?.code !== 'ok') {
    throw new Error(`TikTok token refresh failed: ${error?.message ?? 'unknown'}`);
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    openId: data.open_id,
    expiresAt: new Date(Date.now() + data.expires_in * 1000),
    scopes: data.scope.split(','),
  };
}

// ─── Video Posting ────────────────────────────────────────────────────────────

/**
 * Post a video to TikTok using the Content Posting API v2.
 * Two-step flow: init → upload binary → await PUBLISH_COMPLETE
 */
export async function postVideoToTikTok(params: {
  accessToken: string;
  openId: string;
  videoBuffer: Buffer;
  title: string;
  description: string;
  hashtags: string[];
  privacyLevel?: 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY';
}): Promise<TikTokPostResult> {
  const {
    accessToken,
    videoBuffer,
    title,
    description,
    hashtags,
    privacyLevel = 'PUBLIC_TO_EVERYONE',
  } = params;

  // Step 1: Init upload
  const caption = buildTikTokCaption(title, description, hashtags);

  const initRes = await axios.post<{
    data: {
      publish_id: string;
      upload_url: string;
    };
    error: { code: string; message: string; log_id: string };
  }>(
    `${TIKTOK_API_BASE}/post/publish/video/init/`,
    {
      post_info: {
        title: caption.slice(0, 2200),
        privacy_level: privacyLevel,
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
        video_cover_timestamp_ms: 1500,
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: videoBuffer.byteLength,
        chunk_size: videoBuffer.byteLength,
        total_chunk_count: 1,
      },
    },
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
    }
  );

  const initData = initRes.data;
  if (initData.error?.code !== 'ok') {
    const code = initData.error?.code;
    // Rate limit → caller should RetryAfterError
    if (code === 'spam_risk_too_many_posts' || code === 'rate_limit_exceeded') {
      throw Object.assign(new Error(`TikTok rate limit: ${initData.error.message}`), {
        isRateLimit: true,
      });
    }
    throw new Error(`TikTok init failed: ${initData.error?.message ?? 'unknown'} (${code})`);
  }

  const { publish_id, upload_url } = initData.data;

  // Step 2: Upload video binary
  await axios.put(upload_url, videoBuffer, {
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Range': `bytes 0-${videoBuffer.byteLength - 1}/${videoBuffer.byteLength}`,
      'Content-Length': videoBuffer.byteLength,
    },
  });

  // Step 3: Poll for publish completion (max 30 attempts × 3s = 90s)
  const publishId = await pollTikTokPublishStatus(accessToken, publish_id);

  return {
    platformPostId: publishId,
    platformPostUrl: `https://www.tiktok.com/@_/video/${publishId}`,
  };
}

async function pollTikTokPublishStatus(
  accessToken: string,
  publishId: string,
  maxAttempts = 30,
  intervalMs = 3000
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await delay(intervalMs);

    const res = await axios.post<{
      data: {
        publish_id: string;
        status: 'PUBLISH_COMPLETE' | 'FAILED' | 'PROCESSING_UPLOAD' | 'PROCESSING_DOWNLOAD' | 'SEND_TO_USER_INBOX';
        fail_reason?: string;
        publicaly_available_post_id?: string[];
      };
      error: { code: string; message: string; log_id: string };
    }>(
      `${TIKTOK_API_BASE}/post/publish/status/fetch/`,
      { publish_id: publishId },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
      }
    );

    const { data, error } = res.data;
    if (error?.code !== 'ok') {
      throw new Error(`TikTok status poll failed: ${error?.message}`);
    }

    if (data.status === 'PUBLISH_COMPLETE') {
      // Return the real post ID if available, else publishId
      return data.publicaly_available_post_id?.[0] ?? publishId;
    }

    if (data.status === 'FAILED') {
      throw new Error(`TikTok publish failed: ${data.fail_reason ?? 'unknown'}`);
    }
  }

  throw new Error(`TikTok publish timed out after ${maxAttempts} attempts`);
}

// ─── Analytics ────────────────────────────────────────────────────────────────

/**
 * Fetch video metrics from TikTok Research API.
 */
export async function fetchTikTokVideoMetrics(
  accessToken: string,
  videoId: string
): Promise<TikTokVideoMetrics> {
  const res = await axios.post<{
    data: {
      videos: Array<{
        id: string;
        like_count: number;
        comment_count: number;
        share_count: number;
        view_count: number;
      }>;
      has_more: boolean;
    };
    error: { code: string; message: string; log_id: string };
  }>(
    `${TIKTOK_API_BASE}/video/query/`,
    {
      filters: { video_ids: [videoId] },
      fields: ['id', 'like_count', 'comment_count', 'share_count', 'view_count'],
    },
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
    }
  );

  const { data, error } = res.data;
  if (error?.code !== 'ok') {
    throw new Error(`TikTok analytics fetch failed: ${error?.message}`);
  }

  const video = data.videos?.[0];
  if (!video) {
    return { views: 0, likes: 0, comments: 0, shares: 0 };
  }

  return {
    views: video.view_count ?? 0,
    likes: video.like_count ?? 0,
    comments: video.comment_count ?? 0,
    shares: video.share_count ?? 0,
  };
}

// ─── Utils ────────────────────────────────────────────────────────────────────

function buildTikTokCaption(title: string, description: string, hashtags: string[]): string {
  const tags = hashtags.map((t) => (t.startsWith('#') ? t : `#${t}`)).join(' ');
  // TikTok: title is the main text field (up to 2200 chars)
  const body = description ? `${title}\n\n${description}` : title;
  return `${body}\n\n${tags}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
