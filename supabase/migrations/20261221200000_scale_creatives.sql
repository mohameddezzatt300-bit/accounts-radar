-- What a creative is: its format, its angle and how aware its viewer already is. One row per creative, so copies of an ad share it.
create table public.scale_creatives (
  account_id text not null references public.radar_accounts on delete cascade, ckey text not null check (ckey ~ '^[acvs][0-9_]+$'),
  format text not null default '' check (format in ('', 'creator', 'founder', 'guest', 'demo', 'product', 'offer', 'info', 'compare', 'catalog', 'mix')),
  angle text not null default '' check (angle in ('', 'offer', 'season', 'new', 'quality', 'ease', 'style', 'worry', 'trust', 'taste', 'invest', 'range')),
  stage text not null default '' check (stage in ('', 'unaware', 'problem', 'solution', 'product', 'offer')),
  draft boolean not null default false, updated_at timestamptz not null default now(), primary key (account_id, ckey));
alter table public.scale_creatives enable row level security;
revoke all on public.scale_creatives from anon, authenticated;
grant select, insert, update, delete on public.scale_creatives to service_role, authenticated;
create policy "owner only" on public.scale_creatives for all to authenticated using ((select radar_private.is_member())) with check ((select radar_private.is_member()));
create policy "viewers read their team" on public.scale_creatives for select to authenticated using ((select radar_private.view_team()) is not null and account_id in (select id from public.radar_accounts));
