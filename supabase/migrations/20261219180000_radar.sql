-- Accounts radar. Every table is prefixed radar_ so it can live beside other work in the same project.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists radar_private;
revoke all on schema radar_private from public, anon, authenticated;

create table public.radar_members (user_id uuid primary key references auth.users on delete cascade);

create table public.radar_accounts (
  id text primary key, name text not null, team text not null default '', platform text not null default 'meta' check (platform in ('meta','manual')),
  kpi text not null default 'purchases' check (kpi in ('purchases','messages','engagement','likes','clicks','leads')),
  bar_metric text check (bar_metric in ('cpr','roas')), bar_value numeric check (bar_value > 0), bar_source text not null default '' check (bar_source in ('rule','ref','')),
  name_prefix text, store text, store_roas_floor numeric, note text not null default '', next_step text not null default '',
  sort int not null default 0, enabled boolean not null default true);

create table public.radar_daily (
  account_id text not null references public.radar_accounts on delete cascade, date date not null,
  spend numeric not null default 0, purchases numeric not null default 0, value numeric not null default 0, messages numeric not null default 0,
  leads numeric not null default 0, engagement numeric not null default 0, likes numeric not null default 0, clicks numeric not null default 0,
  primary key (account_id, date));

create table public.radar_store_daily (store text not null, date date not null, orders numeric not null default 0, sales numeric not null default 0, primary key (store, date));

create table public.radar_state (
  account_id text primary key references public.radar_accounts on delete cascade,
  lane text not null, why text not null default '', next_step text, message text, facts text not null default '', today text not null default '',
  minutes int not null default 0, risk numeric not null default 0, per_day numeric not null default 0, chronic numeric not null default 0,
  creative_age int, free_at timestamptz, error text, updated_at timestamptz not null default now());

create table public.radar_done (
  user_id uuid not null default auth.uid() references auth.users on delete cascade, account_id text not null references public.radar_accounts on delete cascade,
  day date not null, primary key (user_id, account_id, day));

create table public.radar_settings (key text primary key, value jsonb not null);

-- Only members see anything. Being signed in is not enough.
create function radar_private.is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.radar_members m where m.user_id = (select auth.uid())) $$;
revoke all on function radar_private.is_member() from public, anon;
grant usage on schema radar_private to authenticated;
grant execute on function radar_private.is_member() to authenticated;

do $$ declare t text; begin
  foreach t in array array['radar_members','radar_accounts','radar_daily','radar_store_daily','radar_state','radar_done','radar_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  foreach t in array array['radar_accounts','radar_daily','radar_store_daily','radar_state','radar_settings'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select radar_private.is_member()))', t);
  end loop;
end $$;

-- Members can change a target or switch an account off, nothing else.
grant update (kpi, bar_metric, bar_value, bar_source, enabled, note, next_step) on public.radar_accounts to authenticated;
create policy "members edit targets" on public.radar_accounts for update to authenticated
  using ((select radar_private.is_member())) with check ((select radar_private.is_member()));

grant select, insert, delete on public.radar_done to authenticated;
create policy "own ticks" on public.radar_done for all to authenticated
  using (user_id = (select auth.uid()) and (select radar_private.is_member()))
  with check (user_id = (select auth.uid()) and (select radar_private.is_member()));

-- Open pages hear about every change at once (row security still applies).
alter publication supabase_realtime add table public.radar_state, public.radar_done;

-- The cron job proves itself with a random secret that is made here and never leaves Vault.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'radar_cron_secret');

create function public.radar_check_cron(secret text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from vault.decrypted_secrets s where s.name = 'radar_cron_secret' and s.decrypted_secret = secret) $$;
revoke all on function public.radar_check_cron(text) from public, anon, authenticated;
grant execute on function public.radar_check_cron(text) to service_role;

-- Four small calls instead of one big one, to stay inside the 150 s and 2 s CPU limits of one function call.
create function radar_private.kick() returns void language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select value #>> '{}' from public.radar_settings where key = 'project_url') || '/functions/v1/radar-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-radar-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'radar_cron_secret')),
    body := jsonb_build_object('batch', b, 'of', 4), timeout_milliseconds := 140000)
  from generate_series(0, 3) b $$;
revoke all on function radar_private.kick() from public, anon, authenticated;
select cron.schedule('radar-sync', '*/5 * * * *', 'select radar_private.kick()');
