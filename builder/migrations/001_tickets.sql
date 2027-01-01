create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_id text not null unique,
  user_id uuid references auth.users(id) on delete cascade,
  store_id uuid references public.stores(id) on delete set null,
  subject text not null,
  category text not null default 'General',
  status text not null default 'Open',
  escalated boolean not null default false,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tickets_user_id_idx on public.tickets(user_id);
create index if not exists tickets_store_id_idx on public.tickets(store_id);
create index if not exists tickets_created_at_idx on public.tickets(created_at desc);

create or replace function public.is_dokkanio_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

revoke all on function public.is_dokkanio_admin() from public;
grant execute on function public.is_dokkanio_admin() to authenticated;

alter table public.tickets enable row level security;

grant select, insert, update on public.tickets to authenticated;

drop policy if exists ticket_owner_read on public.tickets;
create policy ticket_owner_read on public.tickets
for select to authenticated
using (auth.uid() = user_id or public.is_dokkanio_admin());

drop policy if exists ticket_owner_insert on public.tickets;
create policy ticket_owner_insert on public.tickets
for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists ticket_owner_update on public.tickets;
create policy ticket_owner_update on public.tickets
for update to authenticated
using (auth.uid() = user_id or public.is_dokkanio_admin())
with check (auth.uid() = user_id or public.is_dokkanio_admin());
