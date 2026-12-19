-- cause: which campaign and ad made the result worse. week: what was done in the account, for the weekly client message.
alter table public.radar_state add column cause jsonb, add column week jsonb;

-- The weekly message as it was sent, one per client per week. client = the store id, or the account id where there is no store.
create table public.radar_updates (
  client text not null, week date not null, body text not null default '' check (length(body) <= 10000), sent_at timestamptz not null default now(),
  primary key (client, week));
alter table public.radar_updates enable row level security;
revoke all on public.radar_updates from anon, authenticated;
grant select, insert, update, delete on public.radar_updates to service_role, authenticated;
create policy "owner only" on public.radar_updates for all to authenticated using ((select radar_private.is_member())) with check ((select radar_private.is_member()));
