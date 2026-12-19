-- One plan per account (free text and a link to the file), and the to-do list that comes out of it.
create table public.radar_plans (
  account_id text primary key references public.radar_accounts on delete cascade,
  body text not null default '' check (length(body) <= 20000),
  link text not null default '' check (link = '' or (link ~ '^https?://' and length(link) <= 1000)),
  updated_at timestamptz not null default now());

create table public.radar_tasks (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references public.radar_accounts on delete cascade,
  title text not null check (length(trim(title)) between 1 and 300),
  due date, done_at timestamptz, created_at timestamptz not null default now());
create index radar_tasks_account on public.radar_tasks (account_id);

do $$ declare t text; begin
  foreach t in array array['radar_plans','radar_tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role, authenticated', t);
    execute format('create policy "members only" on public.%I for all to authenticated using ((select radar_private.is_member())) with check ((select radar_private.is_member()))', t);
  end loop;
end $$;
alter publication supabase_realtime add table public.radar_plans, public.radar_tasks;
