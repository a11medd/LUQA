alter table public.orders
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

alter table public.invitations
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

create or replace function private.is_order_approved(p_order_id text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    where o.order_id = p_order_id
      and o.status = 'approved'
      and o.owner_id = auth.uid()
  );
$$;

drop policy if exists "Update approved invitations" on public.invitations;
drop policy if exists "Public read published invitations" on public.invitations;
drop policy if exists "Insert approved invitations" on public.invitations;
drop policy if exists "Customers read owned invitations" on public.invitations;
drop policy if exists "Customers read owned orders" on public.orders;

create policy "Customers read owned invitations"
  on public.invitations for select to authenticated
  using (owner_id = auth.uid());

create policy "Customers read owned orders"
  on public.orders for select to authenticated
  using (owner_id = auth.uid());

create policy "Insert approved invitations"
  on public.invitations for insert to authenticated
  with check (
    slug ~ '^[a-z0-9-]{3,64}$'
    and char_length(order_id) >= 5
    and plan in ('basic', 'vip')
    and config is not null
    and owner_id = auth.uid()
    and private.is_order_approved(order_id)
  );

create or replace function public.get_public_invitation(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select i.config from public.invitations i where i.slug = p_slug limit 1;
$$;
revoke all on function public.get_public_invitation(text) from public;
grant execute on function public.get_public_invitation(text) to anon, authenticated;
