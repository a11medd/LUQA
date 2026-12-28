-- LUQA management, support, analytics and guest reviews

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '[^0-9]', '', 'g') in ('01099561048', '201099561048'),
    false
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 160),
  status text not null default 'open' check (status in ('open', 'pending', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  invitation_slug text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  sender_role text not null default 'customer' check (sender_role in ('customer', 'admin')),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table if not exists public.invitation_reviews (
  id uuid primary key default gen_random_uuid(),
  invitation_slug text not null,
  owner_id uuid references auth.users(id) on delete set null,
  guest_name text not null default 'ضيف' check (char_length(guest_name) between 2 and 80),
  rating integer not null check (rating between 1 and 5),
  comment text not null check (char_length(comment) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  invitation_slug text,
  event_type text not null check (event_type in ('view', 'rsvp', 'whatsapp', 'map', 'calendar', 'music')),
  session_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_owner on public.support_tickets(owner_id, updated_at desc);
create index if not exists idx_support_messages_ticket on public.support_messages(ticket_id, created_at);
create index if not exists idx_invitation_reviews_slug_status on public.invitation_reviews(invitation_slug, status, created_at desc);
create index if not exists idx_analytics_events_slug_created on public.analytics_events(invitation_slug, created_at desc);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.invitation_reviews enable row level security;
alter table public.analytics_events enable row level security;

drop policy if exists "Customers manage own support tickets" on public.support_tickets;
create policy "Customers manage own support tickets"
  on public.support_tickets for all to authenticated
  using (owner_id = auth.uid() or private.is_admin())
  with check (owner_id = auth.uid() or private.is_admin());

drop policy if exists "Customers read own support messages" on public.support_messages;
create policy "Customers read own support messages"
  on public.support_messages for select to authenticated
  using (sender_id = auth.uid() or private.is_admin() or exists (
    select 1 from public.support_tickets t where t.id = ticket_id and t.owner_id = auth.uid()
  ));

drop policy if exists "Customers send support messages" on public.support_messages;
create policy "Customers send support messages"
  on public.support_messages for insert to authenticated
  with check ((sender_id = auth.uid() and sender_role = 'customer') or private.is_admin());

drop policy if exists "Owners submit invitation reviews" on public.invitation_reviews;
create policy "Owners submit invitation reviews"
  on public.invitation_reviews for insert to anon, authenticated
  with check (status = 'pending');

drop policy if exists "Owners read invitation reviews" on public.invitation_reviews;
create policy "Owners read invitation reviews"
  on public.invitation_reviews for select to authenticated
  using (owner_id = auth.uid() or private.is_admin());

drop policy if exists "Admins moderate invitation reviews" on public.invitation_reviews;
create policy "Admins moderate invitation reviews"
  on public.invitation_reviews for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

drop policy if exists "Record invitation analytics" on public.analytics_events;
create policy "Record invitation analytics"
  on public.analytics_events for insert to anon, authenticated
  with check (char_length(coalesce(invitation_slug, '')) <= 64);

create or replace function public.get_approved_reviews(p_slug text)
returns setof public.invitation_reviews
language sql stable security definer set search_path = ''
as $$
  select r from public.invitation_reviews r
  where r.invitation_slug = p_slug and r.status = 'approved'
  order by r.created_at desc limit 20;
$$;

create or replace function public.get_invitation_analytics(p_slug text)
returns table(event_type text, total bigint, last_7_days bigint)
language sql stable security definer set search_path = ''
as $$
  select e.event_type,
         count(*)::bigint,
         count(*) filter (where e.created_at >= now() - interval '7 days')::bigint
  from public.analytics_events e
  where e.invitation_slug = p_slug
    and (private.is_admin() or exists (
      select 1 from public.invitations i where i.slug = p_slug and i.owner_id = auth.uid()
    ))
  group by e.event_type
  order by count(*) desc;
$$;

create or replace function public.get_admin_dashboard()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'tickets', (select count(*) from public.support_tickets where status in ('open', 'pending')),
    'pending_reviews', (select count(*) from public.invitation_reviews where status = 'pending'),
    'views_7d', (select count(*) from public.analytics_events where event_type = 'view' and created_at >= now() - interval '7 days'),
    'published_invitations', (select count(*) from public.invitations),
    'recent_tickets', coalesce((select jsonb_agg(to_jsonb(t) order by t.updated_at desc) from (select * from public.support_tickets order by updated_at desc limit 30) t), '[]'::jsonb),
    'recent_reviews', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (select * from public.invitation_reviews order by created_at desc limit 30) r), '[]'::jsonb)
  )
  where private.is_admin();
$$;

revoke all on function public.get_approved_reviews(text) from public;
grant execute on function public.get_approved_reviews(text) to anon, authenticated;
revoke all on function public.get_invitation_analytics(text) from public;
grant execute on function public.get_invitation_analytics(text) to authenticated;
revoke all on function public.get_admin_dashboard() from public;
grant execute on function public.get_admin_dashboard() to authenticated;
