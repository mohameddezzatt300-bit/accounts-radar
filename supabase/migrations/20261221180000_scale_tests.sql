-- One row per test. What was written before launch is locked once the test starts, so the verdict is read against the rule and not against the result.
create table public.scale_tests (
  id uuid primary key default gen_random_uuid(), account_id text not null references public.radar_accounts on delete cascade,
  object_id text not null default '' check (object_id ~ '^[0-9]*$'), object_name text not null default '', level text not null default '' check (level in ('', 'camp', 'set')),
  name text not null check (length(name) between 1 and 160), hypothesis text not null check (length(hypothesis) between 1 and 1000),
  metric text not null check (metric in ('cpa', 'roas', 'cpa_click', 'roas_click', 'manual')), metric_note text not null default '' check (length(metric_note) <= 300),
  better text not null default 'down' check (better in ('up', 'down')), pass_line numeric check (pass_line > 0), fail_line numeric check (fail_line > 0), sample_needed numeric not null default 10 check (sample_needed >= 0),
  on_pass text not null default '' check (length(on_pass) <= 300), on_fail text not null default '' check (length(on_fail) <= 300), between_change text not null default '' check (length(between_change) <= 300), guard text not null default '' check (length(guard) <= 300),
  status text not null default 'running' check (status in ('planned', 'running', 'finished', 'stopped')), started date, deadline date, live jsonb,
  result numeric, sample_reached numeric, decision text check (decision in ('pass', 'fail', 'rerun', 'none')), learning text not null default '' check (length(learning) <= 1000), ended date, created_at timestamptz not null default now(),
  check (status = 'planned' or status = 'stopped' or (started is not null and deadline is not null)), check (deadline >= started),
  check (metric = 'manual' or (object_id <> '' and pass_line is not null)),
  check (pass_line is null or fail_line is null or (better = 'down' and pass_line <= fail_line) or (better = 'up' and pass_line >= fail_line)));
create index on public.scale_tests (account_id, status);

create function radar_private.lock_test() returns trigger language plpgsql set search_path = '' as $$ begin
  if (new.account_id, new.object_id, new.name, new.hypothesis, new.metric, new.metric_note, new.better, new.pass_line, new.fail_line, new.sample_needed, new.on_pass, new.on_fail, new.between_change, new.guard)
     is distinct from (old.account_id, old.object_id, old.name, old.hypothesis, old.metric, old.metric_note, old.better, old.pass_line, old.fail_line, old.sample_needed, old.on_pass, old.on_fail, old.between_change, old.guard)
     or (old.status <> 'planned' and (new.started, new.deadline) is distinct from (old.started, old.deadline))
  then raise exception 'The rule of a test is locked'; end if; return new; end $$;
create trigger lock_test before update on public.scale_tests for each row execute function radar_private.lock_test();

alter table public.scale_tests enable row level security;
revoke all on public.scale_tests from anon, authenticated;
grant select, insert, update, delete on public.scale_tests to service_role;
grant select, delete on public.scale_tests to authenticated;
grant insert (account_id, object_id, object_name, level, name, hypothesis, metric, metric_note, better, pass_line, fail_line, sample_needed, on_pass, on_fail, between_change, guard, status, started, deadline) on public.scale_tests to authenticated;
grant update (status, started, deadline, result, sample_reached, decision, learning, ended) on public.scale_tests to authenticated;
create policy "owner only" on public.scale_tests for all to authenticated using ((select radar_private.is_member())) with check ((select radar_private.is_member()));
create policy "viewers read their team" on public.scale_tests for select to authenticated using ((select radar_private.view_team()) is not null and account_id in (select id from public.radar_accounts));
