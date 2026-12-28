import { getAuthSession, isCloudConfigured } from './cloudBackend';

const ENV = (import.meta as unknown as { env?: Record<string, string> }).env || {};
const BASE = (ENV.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = ENV.VITE_SUPABASE_ANON_KEY || '';

function headers(extra: Record<string, string> = {}) {
  const session = getAuthSession();
  return {
    apikey: KEY,
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    ...extra,
  };
}

async function request(path: string, init: RequestInit = {}) {
  if (!isCloudConfigured()) throw new Error('الخدمة السحابية غير مفعّلة حاليًا.');
  const response = await fetch(`${BASE}${path}`, { ...init, headers: headers(init.headers as Record<string, string> | undefined) });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.message || body?.hint || body?.error || 'تعذّر تنفيذ الطلب.');
  return body;
}

export type SupportTicket = { id: string; subject: string; status: string; priority: string; invitation_slug?: string; updated_at: string };
export type SupportMessage = { id: string; ticket_id: string; sender_role: 'customer' | 'admin'; body: string; created_at: string };
export type Review = { id: string; invitation_slug: string; guest_name: string; rating: number; comment: string; status: string; created_at: string };

export async function createSupportTicket(subject: string, body: string, invitationSlug?: string) {
  const session = getAuthSession();
  if (!session) throw new Error('سجّل الدخول لفتح تذكرة دعم.');
  const ticket = await request('/rest/v1/support_tickets', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ owner_id: session.user.id, subject, invitation_slug: invitationSlug || null }),
  });
  const row = Array.isArray(ticket) ? ticket[0] : ticket;
  await sendSupportMessage(row.id, body, 'customer');
  return row as SupportTicket;
}

export async function listSupportTickets() {
  return await request('/rest/v1/support_tickets?select=*&order=updated_at.desc') as SupportTicket[];
}

export async function listSupportMessages(ticketId: string) {
  return await request(`/rest/v1/support_messages?ticket_id=eq.${encodeURIComponent(ticketId)}&select=*&order=created_at.asc`) as SupportMessage[];
}

export async function sendSupportMessage(ticketId: string, body: string, role: 'customer' | 'admin' = 'customer') {
  const session = getAuthSession();
  if (!session) throw new Error('سجّل الدخول أولًا.');
  return await request('/rest/v1/support_messages', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ ticket_id: ticketId, sender_id: session.user.id, sender_role: role, body }),
  });
}

export async function submitInvitationReview(slug: string, guestName: string, rating: number, comment: string) {
  return await request('/rest/v1/invitation_reviews', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ invitation_slug: slug, guest_name: guestName, rating, comment, status: 'pending' }),
  });
}

export async function listApprovedReviews(slug: string) {
  return await request('/rest/v1/rpc/get_approved_reviews', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: slug }),
  }) as Review[];
}

export async function recordAnalyticsEvent(slug: string | null, eventType: string, metadata: Record<string, unknown> = {}) {
  if (!isCloudConfigured()) return;
  try {
    await request('/rest/v1/analytics_events', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ invitation_slug: slug, event_type: eventType, session_id: getSessionId(), metadata }),
    });
  } catch { /* analytics must never block the invitation */ }
}

function getSessionId() {
  const key = 'nasj-analytics-session';
  let value = window.localStorage.getItem(key);
  if (!value) { value = crypto.randomUUID?.() || Math.random().toString(36).slice(2); window.localStorage.setItem(key, value); }
  return value;
}

export async function loadAdminDashboard() {
  return await request('/rest/v1/rpc/get_admin_dashboard', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
}

export async function moderateReview(id: string, status: 'approved' | 'rejected') {
  return await request(`/rest/v1/invitation_reviews?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ status, reviewed_at: new Date().toISOString() }),
  });
}

export async function updateTicketStatus(id: string, status: 'open' | 'pending' | 'resolved' | 'closed') {
  return await request(`/rest/v1/support_tickets?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
  });
}
