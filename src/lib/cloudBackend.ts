/**
 * LUQA Cloud Storage, Short-Link Publisher & Order Persistence Layer.
 *
 * - Production mode (when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are set):
 *   1. Uploads custom cover photos & audio files to Supabase Storage (`nasj-media`)
 *      returning permanent HTTPS URLs (enabling real WhatsApp og:image previews & custom songs).
 *   2. Saves invitation JSON into the `invitations` table under a short slug (e.g. `karim-nour-4821`).
 *   3. Serves short guest links: `${origin}/?i=${slug}` (and supports `/i/${slug}`).
 *   4. Logs verified payment orders into the `orders` table.
 *
 * - Zero-config local mode (out-of-the-box without keys):
 *   Persists short-slug invitations in `localStorage` (`nasj-published-v1`) so `?i=<slug>` works
 *   immediately on localhost, with portable `#invite=...` fallback for cross-browser preview.
 */

import type { LiveConfig } from '../liveConfig';
import type { InSitePaymentPayload } from './paymentGate';

const ENV = (import.meta as unknown as { env?: Record<string, string> }).env || {};
const SUPABASE_URL = (ENV.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = ENV.VITE_SUPABASE_ANON_KEY || '';
const MEDIA_BUCKET = ENV.VITE_SUPABASE_MEDIA_BUCKET || 'nasj-media';
const RECEIPTS_BUCKET = ENV.VITE_SUPABASE_RECEIPTS_BUCKET || 'luqa-receipts';

const LOCAL_PUBLISHED_KEY = 'nasj-published-v1';
const AUTH_SESSION_KEY = 'luga-auth-session';

export interface LugaAuthSession {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user: { id: string; email?: string; phone?: string };
}

export interface OwnedInvitation {
  slug: string;
  plan: string;
  occasion: string;
  config: Partial<LiveConfig>;
  created_at: string;
}

export function getAuthSession(): LugaAuthSession | null {
  try {
    const session = JSON.parse(window.localStorage.getItem(AUTH_SESSION_KEY) || 'null') as LugaAuthSession | null;
    return session?.access_token && session.user?.id ? session : null;
  } catch { return null; }
}

export async function listOwnedInvitations(accessToken: string): Promise<OwnedInvitation[]> {
  if (!isCloudConfigured()) return [];
  const res = await fetch(`${SUPABASE_URL}/rest/v1/invitations?select=slug,plan,occasion,config,created_at&order=created_at.desc`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error('تعذّر تحميل دعوات الحساب.');
  return await res.json() as OwnedInvitation[];
}

export function isCloudConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function buildShareableShortUrl(origin: string, slug: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(cleanOrigin);
  return isLocal ? `${cleanOrigin}/?i=${slug}` : `${cleanOrigin}/i/${slug}`;
}

export function buildShortSlug(baseSlug: string, orderId?: string): string {
  const clean = (baseSlug || 'invite')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'invite';
  const suffix = orderId
    ? orderId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toLowerCase()
    : Math.random().toString(36).slice(2, 6);
  return `${clean}-${suffix}`;
}

export function extractShortSlugFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const qp = new URLSearchParams(window.location.search).get('i');
    if (qp && /^[a-z0-9-]{3,64}$/i.test(qp)) return qp.toLowerCase();
    const pathMatch = window.location.pathname.match(/^\/i\/([a-z0-9-]{3,64})\/?$/i);
    if (pathMatch) return pathMatch[1].toLowerCase();
  } catch {
    /* ignore */
  }
  return null;
}

function supabaseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    ...extra,
  };
  // Legacy JWT anon keys use Authorization Bearer; modern sb_publishable_* keys authenticate via apikey header
  if (SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  const session = getAuthSession();
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  return headers;
}

async function dataUrlToBlob(dataUrl: string): Promise<{ blob: Blob; ext: string }> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const mime = blob.type || 'image/jpeg';
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('mpeg') ? 'mp3' : 'jpg';
  return { blob, ext };
}

/**
 * Uploads a File, Blob, or data: URL to Supabase Storage and returns its permanent public URL.
 * Returns null if cloud storage is not configured or upload fails.
 */
export async function uploadMediaToCloud(
  source: File | string,
  folder: 'covers' | 'audio' | 'receipts',
  slugHint: string,
): Promise<string | null> {
  if (!isCloudConfigured()) return null;
  try {
    let blob: Blob;
    let ext: string;
    if (typeof source === 'string') {
      if (!source.startsWith('data:') && !source.startsWith('blob:')) return source;
      const parsed = await dataUrlToBlob(source);
      blob = parsed.blob;
      ext = parsed.ext;
    } else {
      blob = source;
      ext = source.name.split('.').pop()?.toLowerCase() || 'bin';
    }

    const safeSlug = slugHint.replace(/[^a-z0-9-]/gi, '').slice(0, 28) || 'asset';
    const objectPath = `${folder}/${safeSlug}-${Date.now()}.${ext}`;
    const bucket = folder === 'receipts' ? RECEIPTS_BUCKET : MEDIA_BUCKET;
    const uploadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: supabaseHeaders({
        'Content-Type': blob.type || 'application/octet-stream',
        'x-upsert': 'true',
      }),
      body: blob,
    });

    if (!uploadRes.ok) return null;
    if (folder === 'receipts') return `storage://${bucket}/${objectPath}`;
    return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
  } catch {
    return null;
  }
}

export interface PublishResult {
  slug: string;
  shortUrl: string;
  mode: 'cloud' | 'local';
}

/**
 * Publishes the finalized invitation under a clean short slug (`?i=<slug>`).
 * Uploads custom media to Supabase Storage when configured; falls back cleanly to local storage.
 */
export async function publishInvitation(
  config: LiveConfig,
  orderId: string,
): Promise<PublishResult> {
  const session = getAuthSession();
  if (!session) throw new Error('سجّل الدخول قبل نشر الدعوة.');
  const slug = buildShortSlug(config.slug, orderId);
  let persistedConfig: LiveConfig = { ...config };

  if (isCloudConfigured()) {
    try {
      // Upload custom cover photo & OG crop if present as data: URLs
      if (config.portraitUrl.startsWith('data:')) {
        const uploadedCover = await uploadMediaToCloud(config.portraitUrl, 'covers', `${slug}-cover`);
        if (uploadedCover) persistedConfig = { ...persistedConfig, portraitUrl: uploadedCover };
      }
      if (config.ogImageUrl.startsWith('data:')) {
        const uploadedOg = await uploadMediaToCloud(config.ogImageUrl, 'covers', `${slug}-og`);
        if (uploadedOg) persistedConfig = { ...persistedConfig, ogImageUrl: uploadedOg };
      }
      if (config.music.url.startsWith('blob:') || config.music.url.startsWith('data:')) {
        const uploadedAudio = await uploadMediaToCloud(config.music.url, 'audio', `${slug}-audio`);
        if (uploadedAudio) {
          persistedConfig = {
            ...persistedConfig,
            music: { ...persistedConfig.music, url: uploadedAudio },
          };
        }
      }

      const res = await fetch(`${SUPABASE_URL}/rest/v1/invitations`, {
        method: 'POST',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          Prefer: 'return=minimal',
        }),
        body: JSON.stringify({
          slug,
          order_id: orderId,
          owner_id: session.user.id,
          plan: persistedConfig.plan,
          occasion: persistedConfig.occasion,
          config: persistedConfig,
        }),
      });
      if (!res.ok) throw new Error('تعذّر حفظ الدعوة في الحساب.');
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      return { slug, shortUrl: buildShareableShortUrl(origin, slug), mode: 'cloud' };
    } catch (error) {
      throw error instanceof Error ? error : new Error('تعذّر حفظ الدعوة في الحساب.');
    }
  }

  // Local short-link persistence (works immediately on localhost & same browser)
  try {
    const raw = window.localStorage.getItem(LOCAL_PUBLISHED_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, LiveConfig>) : {};
    map[slug] = {
      ...persistedConfig,
      music: {
        ...persistedConfig.music,
        url: persistedConfig.music.url.startsWith('blob:') ? '' : persistedConfig.music.url,
      },
    };
    window.localStorage.setItem(LOCAL_PUBLISHED_KEY, JSON.stringify(map));
  } catch {
    /* quota fallback handled gracefully */
  }

  const base = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '/';
  return {
    slug,
    shortUrl: `${base}?i=${slug}`,
    mode: 'local',
  };
}

/**
 * Loads a published invitation by its short slug from Supabase (or local registry).
 */
export async function fetchPublishedInvitation(slug: string): Promise<Partial<LiveConfig> | null> {
  if (isCloudConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_public_invitation`, {
        method: 'POST', headers: supabaseHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ p_slug: slug }),
      });
      if (res.ok) {
        const config = await res.json() as Partial<LiveConfig> | null;
        if (config) return config;
      }
    } catch {
      /* fall through to local */
    }
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_PUBLISHED_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, Partial<LiveConfig>>;
    return map[slug] || null;
  } catch {
    return null;
  }
}

export interface OrderSubmitResult {
  ok: boolean;
  orderId?: string;
  status?: 'pending_review' | 'approved' | 'rejected';
  telegramSent?: boolean;
  error?: string;
}

/**
 * Submits a customer's uploaded payment receipt & transfer reference to the Supabase Edge Function
 * `order-review`, which records the order as `pending_review` and immediately sends a Telegram
 * alert (with receipt photo + 1-tap Approve/Reject buttons) to the merchant.
 */
export async function submitOrderForReview(
  payload: InSitePaymentPayload,
): Promise<OrderSubmitResult> {
  const session = getAuthSession();
  if (!session) return { ok: false, error: 'سجّل الدخول أو أنشئ حسابًا قبل الدفع.' };
  if (!isCloudConfigured()) {
    return { ok: false, error: 'Cloud backend is not configured.' };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/order-review`, {
      method: 'POST',
      headers: supabaseHeaders({ 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }),
      body: JSON.stringify({
        orderId: payload.orderId,
        method: payload.method,
        planId: payload.planId,
        customerName: payload.customerName,
        customerContact: payload.customerContact,
        transactionRef: payload.transactionRef,
        receiptUrl: payload.receiptUrl || '',
      }),
    });
    const data = (await res.json()) as OrderSubmitResult;
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error submitting receipt for review',
    };
  }
}

export interface OrderReviewStatusResult {
  ok: boolean;
  orderId?: string;
  status: 'pending_review' | 'approved' | 'rejected' | 'not_found' | 'error';
  approved: boolean;
  reviewedAt?: string | null;
}

/**
 * Polls the zero-PII `order-review` Edge Function to check whether the admin has tapped
 * Approve or Reject in Telegram. Returns `approved: true` ONLY after admin approval.
 */
export async function checkOrderReviewStatus(orderId: string): Promise<OrderReviewStatusResult> {
  if (!isCloudConfigured() || !orderId) {
    return { ok: false, status: 'error', approved: false };
  }
  try {
    const res = await fetch(
      `${SUPABASE_URL}/functions/v1/order-review?order_id=${encodeURIComponent(orderId)}`,
      {
        method: 'GET',
        headers: supabaseHeaders(),
      },
    );
    if (!res.ok) return { ok: false, status: 'error', approved: false };
    const data = (await res.json()) as OrderReviewStatusResult;
    return data;
  } catch {
    return { ok: false, status: 'error', approved: false };
  }
}
