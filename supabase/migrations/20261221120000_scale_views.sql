-- Reference values per account. The page saves them for every account of a brand.
alter table public.radar_accounts add column target_cpa numeric check (target_cpa > 0), add column be_roas numeric check (be_roas > 0),
  add column lpv_min numeric not null default 70 check (lpv_min between 0 and 100), add column cpa_over numeric not null default 20 check (cpa_over between 0 and 500);
update public.radar_accounts set target_cpa = case when bar_metric = 'cpr' then bar_value end, be_roas = coalesce(store_roas_floor, case when bar_metric = 'roas' then bar_value end);
grant update (target_cpa, be_roas, lpv_min, cpa_over, store_roas_floor) on public.radar_accounts to authenticated;

-- Ad views and landing page views per day.
create table public.scale_traffic (account_id text not null references public.radar_accounts on delete cascade, date date not null, impressions numeric not null default 0, lpv numeric not null default 0, primary key (account_id, date));
-- The last edits in each account, from Meta's change log.
create table public.scale_edits (account_id text primary key references public.radar_accounts on delete cascade, edits jsonb not null default '[]', updated_at timestamptz not null default now());
-- What the owner writes beside a campaign, or beside the whole account (object_id '').
create table public.scale_notes (id uuid primary key default gen_random_uuid(), account_id text not null references public.radar_accounts on delete cascade, object_id text not null default '', body text not null check (length(body) between 1 and 500), created_at timestamptz not null default now());
create index on public.scale_notes (account_id, object_id, created_at desc);

do $$ declare t text; begin
  foreach t in array array['scale_traffic','scale_edits','scale_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  foreach t in array array['scale_traffic','scale_edits'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select radar_private.is_member()))', t);
    execute format('create policy "viewers read their team" on public.%I for select to authenticated using ((select radar_private.view_team()) is not null and account_id in (select id from public.radar_accounts))', t);
  end loop;
end $$;
grant select, insert, delete on public.scale_notes to authenticated;
create policy "owner only" on public.scale_notes for all to authenticated using ((select radar_private.is_member())) with check ((select radar_private.is_member()));

create function radar_private.kick_detail() returns void language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select value #>> '{}' from public.radar_settings where key = 'project_url') || '/functions/v1/scale-detail',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-radar-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'radar_cron_secret')),
    body := jsonb_build_object('batch', b, 'of', 3), timeout_milliseconds := 140000)
  from generate_series(0, 2) b $$;
revoke all on function radar_private.kick_detail() from public, anon, authenticated;
select cron.schedule('scale-detail', '3-59/15 * * * *', 'select radar_private.kick_detail()');
