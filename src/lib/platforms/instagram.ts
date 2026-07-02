import axios from 'axios';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface InstagramTokens {
  accessToken: string;        // Long-lived user token (60 days)
  pageAccessToken?: string;   // Page token (never expires)
  instagramAccountId: string;
  expiresAt?: Date;
  scopes: string[];
}

export interface InstagramPostResult {
  platformPostId: string;
  platformPostUrl?: string;
}

export interface InstagramVideoMetrics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  reach: number;
  impressions: number;
}

// ─── OAuth helpers ────────────────────────────────────────────────────────────

/**
 * Build the Meta OAuth redirect URL for Instagram Business account authorization.
 */
export function buildInstagramAuthUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID!,
    redirect_uri: redirectUri,
    scope: [
      'instagram_basic',
      'instagram_content_publish',
      'instagram_manage_insights',
      'pages_show_list',
      'pages_read_engagement',
    ].join(','),
    response_type: 'code',
    state,
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
}

/**
 * Exchange auth code for a short-lived user token, then upgrade to long-lived.
 * Then retrieve the Instagram Business Account ID via the linked Page.
 */
export async function exchangeInstagramCode(
  code: string,
  redirectUri: string
): Promise<InstagramTokens> {
  // Step 1: Exchange code for short-lived token
  const shortRes = await axios.get<{
    access_token: string;
    token_type: string;
  }>(`${GRAPH_API_BASE}/oauth/access_token`, {
    params: {
      client_id: process.env.META_APP_ID!,
      client_secret: process.env.META_APP_SECRET!,
      redirect_uri: redirectUri,
      code,
    },
  });

  const shortToken = shortRes.data.access_token;

  // Step 2: Exchange for long-lived token (60 days)
  const longRes = await axios.get<{
    access_token: string;
    token_type: string;
    expires_in: number;
  }>(`${GRAPH_API_BASE}/oauth/access_token`, {
    params: {
      grant_type: 'fb_exchange_token',
      client_id: process.env.META_APP_ID!,
      client_secret: process.env.META_APP_SECRET!,
      fb_exchange_token: shortToken,
    },
  });

  const longToken = longRes.data.access_token;
  const expiresAt = new Date(Date.now() + longRes.data.expires_in * 1000);

  // Step 3: Fetch the Instagram Business Account linked to the user's Page
  const igAccountId = await fetchInstagramAccountId(longToken);

  return {
    accessToken: longToken,
    instagramAccountId: igAccountId,
    expiresAt,
    scopes: ['instagram_basic', 'instagram_content_publish', 'instagram_manage_insights'],
  };
}

/**
 * Fetch the Instagram Business Account ID via the user's connected Facebook Pages.
 */
async function fetchInstagramAccountId(userToken: string): Promise<string> {
  // Get Pages the user manages
  const pagesRes = await axios.get<{
    data: Array<{ id: string; name: string; access_token: string }>;
  }>(`${GRAPH_API_BASE}/me/accounts`, {
    params: { access_token: userToken, fields: 'id,name,access_token' },
  });

  const pages = pagesRes.data.data;
  if (!pages || pages.length === 0) {
    throw new Error('No Facebook Pages found. An Instagram Business account must be linked to a Page.');
  }

  // Find the first Page that has a linked Instagram Business Account
  for (const page of pages) {
    const igRes = await axios.get<{
      instagram_business_account?: { id: string };
    }>(`${GRAPH_API_BASE}/${page.id}`, {
      params: {
        fields: 'instagram_business_account',
        access_token: page.access_token,
      },
    });

    if (igRes.data.instagram_business_account?.id) {
      return igRes.data.instagram_business_account.id;
    }
  }

  throw new Error('No Instagram Business Account found linked to any of your Facebook Pages.');
}

// ─── Video Posting ────────────────────────────────────────────────────────────

/**
 * Post a Reel to Instagram using the two-step container + publish flow.
 * Video must be publicly accessible (Supabase public bucket URL).
 */
export async function postReelToInstagram(params: {
  accessToken: string;
  instagramAccountId: string;
  videoUrl: string;   // Must be publicly accessible
  caption: string;
  coverImageUrl?: string;
  firstCommentHashtags?: string[];
}): Promise<InstagramPostResult> {
  const { accessToken, instagramAccountId, videoUrl, caption, coverImageUrl, firstCommentHashtags } = params;

  // Step 1: Create media container
  const containerRes = await axios.post<{ id: string }>(
    `${GRAPH_API_BASE}/${instagramAccountId}/media`,
    {
      media_type: 'REELS',
      video_url: videoUrl,
      caption,
      share_to_feed: true,
      ...(coverImageUrl ? { cover_url: coverImageUrl } : {}),
    },
    {
      params: { access_token: accessToken },
      headers: { 'Content-Type': 'application/json' },
    }
  );

  const containerId = containerRes.data.id;
  if (!containerId) {
    throw new Error('Instagram: no container ID returned from media creation');
  }

  // Step 2: Poll until container is FINISHED processing
  await pollInstagramContainerStatus(accessToken, containerId);

  // Step 3: Publish the container
  const publishRes = await axios.post<{ id: string }>(
    `${GRAPH_API_BASE}/${instagramAccountId}/media_publish`,
    { creation_id: containerId },
    {
      params: { access_token: accessToken },
      headers: { 'Content-Type': 'application/json' },
    }
  );

  const postId = publishRes.data.id;
  if (!postId) {
    throw new Error('Instagram: no post ID returned from publish');
  }

  // Step 4: Post hashtags in first comment (Instagram's best practice)
  if (firstCommentHashtags && firstCommentHashtags.length > 0) {
    try {
      const hashtagText = firstCommentHashtags
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
        .join(' ');

      await axios.post(
        `${GRAPH_API_BASE}/${postId}/comments`,
        { message: hashtagText },
        { params: { access_token: accessToken } }
      );
    } catch {
      // Non-fatal — post already published, just skip first comment
    }
  }

  return {
    platformPostId: postId,
    platformPostUrl: `https://www.instagram.com/p/${postId}/`,
  };
}

async function pollInstagramContainerStatus(
  accessToken: string,
  containerId: string,
  maxAttempts = 20,
  intervalMs = 3000
): Promise<void> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await delay(intervalMs);

    const res = await axios.get<{
      status_code: 'FINISHED' | 'ERROR' | 'EXPIRED' | 'IN_PROGRESS' | 'PUBLISHED';
      status?: string;
    }>(`${GRAPH_API_BASE}/${containerId}`, {
      params: { fields: 'status_code,status', access_token: accessToken },
    });

    const { status_code, status } = res.data;

    if (status_code === 'FINISHED') return;

    if (status_code === 'ERROR' || status_code === 'EXPIRED') {
      throw new Error(`Instagram container processing failed: ${status_code} — ${status ?? 'no details'}`);
    }
  }

  throw new Error(`Instagram container processing timed out after ${maxAttempts} attempts`);
}

// ─── Analytics ────────────────────────────────────────────────────────────────

/**
 * Fetch Reels insights from Instagram Graph API.
 * Available metrics vary by media type — Reels supports: plays, reach, impressions, likes, comments, shares, saved
 */
export async function fetchInstagramVideoMetrics(
  accessToken: string,
  postId: string
): Promise<InstagramVideoMetrics> {
  const metrics = [
    'plays',
    'reach',
    'impressions',
    'likes',
    'comments',
    'shares',
    'saved',
  ].join(',');

  const res = await axios.get<{
    data: Array<{ name: string; values?: Array<{ value: number }>; value?: number }>;
  }>(`${GRAPH_API_BASE}/${postId}/insights`, {
    params: { metric: metrics, access_token: accessToken },
  });

  const metricsMap: Record<string, number> = {};
  for (const m of res.data.data ?? []) {
    // Some metrics return single value, some return array
    const val = m.value ?? m.values?.[0]?.value ?? 0;
    metricsMap[m.name] = val;
  }

  return {
    views: metricsMap['plays'] ?? 0,
    likes: metricsMap['likes'] ?? 0,
    comments: metricsMap['comments'] ?? 0,
    shares: metricsMap['shares'] ?? 0,
    saves: metricsMap['saved'] ?? 0,
    reach: metricsMap['reach'] ?? 0,
    impressions: metricsMap['impressions'] ?? 0,
  };
}

// ─── Utils ────────────────────────────────────────────────────────────────────

/**
 * Build an Instagram caption with the title + first 3 lines of description visible before fold.
 * Hashtags go to the first comment for clean caption presentation.
 */
export function buildInstagramCaption(
  title: string,
  description: string,
  hashtags: string[]
): { caption: string; firstCommentHashtags: string[] } {
  // Keep caption clean — title + description only (fold happens ~125 chars)
  const caption = description ? `${title}\n\n${description}` : title;

  // Put hashtags in first comment
  const hashtagsFormatted = hashtags.map((t) => (t.startsWith('#') ? t : `#${t}`));

  return { caption, firstCommentHashtags: hashtagsFormatted };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
