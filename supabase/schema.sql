-- ============================================================================
-- LUQA (لُقى) Production Database & Storage Schema for Supabase
-- Includes:
--   1. Clean short links (https://luqa.vercel.app/i/karim-nour-4821)
--   2. Permanent cloud storage for customer photos, custom MP3 audio & receipts
--   3. Receipt submission & 1-tap Telegram Admin Approval workflow (Zero-PII)
-- ============================================================================

-- 1. Payment Orders Table (Pending Review -> Telegram Admin Approved / Rejected)
-- Strictly locked down via RLS: ZERO direct anon/authenticated policies.
-- All order submissions & status polling run exclusively through the `order-review`
-- and `telegram-webhook` Edge Functions using service_role.
create table if not exists public.orders (
  order_id text primary key,
  owner_id uuid references auth.users(id) on delete set null,
  method text not null check (method in ('instapay', 'vodafone_cash', 'fawaterk', 'apple_pay', 'card')),
  amount_egp integer not null check (amount_egp in (499, 899)),
  plan_id text not null check (plan_id in ('basic', 'vip')),
  customer_name text not null,
  customer_contact text not null,
  transaction_ref text not null,
  has_receipt_image boolean not null default true,
  receipt_url text,
  payment_provider text not null default 'telegram_review',
  telegram_message_id bigint,
  review_note text,
  status text not null default 'pending_review',
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.orders add column if not exists owner_id uuid references auth.users(id) on delete set null;

alter table public.orders enable row level security;

-- 2. Private Helper Schema (not exposed via PostgREST Data API)
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.is_order_approved(p_order_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders o
    where o.order_id = p_order_id
      and o.status = 'approved'
      and o.owner_id = auth.uid()
  );
$$;

revoke all on function private.is_order_approved(text) from public;
grant execute on function private.is_order_approved(text) to anon, authenticated;

-- 3. Published Invitations Table (only approved orders may publish or update)
create table if not exists public.invitations (
  slug text primary key,
  order_id text not null,
  owner_id uuid references auth.users(id) on delete set null,
  plan text not null check (plan in ('basic', 'vip')),
  occasion text not null,
  config jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.invitations add column if not exists owner_id uuid references auth.users(id) on delete set null;

create index if not exists idx_invitations_order_id on public.invitations (order_id);

alter table public.invitations enable row level security;

-- Account library: signed-in customers can list only invitations they own.
create policy "Customers read owned invitations"
  on public.invitations for select
  to authenticated
  using (owner_id = auth.uid());

create policy "Customers read owned orders"
  on public.orders for select
  to authenticated
  using (owner_id = auth.uid());

-- New purchase versions are separate rows and links; published rows are never updated.
drop policy if exists "Update approved invitations" on public.invitations;

drop policy if exists "Public read published invitations" on public.invitations;

create or replace function public.get_public_invitation(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select i.config from public.invitations i where i.slug = p_slug limit 1;
$$;
revoke all on function public.get_public_invitation(text) from public;
grant execute on function public.get_public_invitation(text) to anon, authenticated;

create policy "Insert approved invitations"
  on public.invitations for insert
  to authenticated
  with check (
    slug ~ '^[a-z0-9-]{3,64}$'
    and char_length(order_id) >= 5
    and plan in ('basic', 'vip')
    and config is not null
    and owner_id = auth.uid()
    and private.is_order_approved(order_id)
  );

-- 4. Public media bucket for customer cover photos and custom audio
insert into storage.buckets (id, name, public)
values ('nasj-media', 'nasj-media', true)
on conflict (id) do nothing;

-- Payment receipts are private. The review function creates a short-lived
-- signed URL only when it needs to forward an image to the admin.
insert into storage.buckets (id, name, public)
values ('luqa-receipts', 'luqa-receipts', false)
on conflict (id) do nothing;

create policy "Public read nasj-media"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'nasj-media');

create policy "Upload cover or audio to nasj-media"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'nasj-media'
    and (storage.foldername(name))[1] = any (array['covers'::text, 'audio'::text])
  );

create policy "Upsert cover or audio in nasj-media"
  on storage.objects for update
  to anon, authenticated
  using (
    bucket_id = 'nasj-media'
    and (storage.foldername(name))[1] = any (array['covers'::text, 'audio'::text])
  )
  with check (
    bucket_id = 'nasj-media'
    and (storage.foldername(name))[1] = any (array['covers'::text, 'audio'::text])
  );

create policy "Authenticated receipt uploads"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'luqa-receipts');
