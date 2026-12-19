-- Stores get their own list, 60 days of history and the visitor funnel.
create table public.radar_stores (
  id text primary key, name text not null, currency text not null default 'EGP', enabled boolean not null default true,
  error text, updated_at timestamptz);
alter table public.radar_stores enable row level security;
revoke all on public.radar_stores from anon, authenticated;
grant select, insert, update, delete on public.radar_stores to service_role;
grant select on public.radar_stores to authenticated;
create policy "members read" on public.radar_stores for select to authenticated using ((select radar_private.is_member()));

alter table public.radar_store_daily
  add column gross numeric not null default 0, add column discounts numeric not null default 0, add column returns numeric not null default 0,
  add column sessions int not null default 0, add column carts int not null default 0, add column checkouts int not null default 0, add column completed int not null default 0;

alter publication supabase_realtime add table public.radar_stores;
