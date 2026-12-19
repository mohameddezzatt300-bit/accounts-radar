-- A viewer reads the accounts of one team and changes nothing. view_team null = the owner, who sees and edits everything.
alter table public.radar_members add column view_team text, add column see_plans boolean not null default false;

-- Every policy that edits already asks is_member(), so a viewer drops out of all of them here.
create or replace function radar_private.is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.radar_members m where m.user_id = (select auth.uid()) and m.view_team is null) $$;

create function radar_private.view_team() returns text language sql stable security definer set search_path = '' as
$$ select m.view_team from public.radar_members m where m.user_id = (select auth.uid()) $$;
create function radar_private.see_plans() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.radar_members m where m.user_id = (select auth.uid()) and m.see_plans) $$;
revoke all on function radar_private.view_team(), radar_private.see_plans() from public, anon;
grant execute on function radar_private.view_team(), radar_private.see_plans() to authenticated;

-- The page asks who is signed in, and only about itself.
grant select on public.radar_members to authenticated;
create policy "own row" on public.radar_members for select to authenticated using (user_id = (select auth.uid()));

-- Switched-off accounts stay hidden. The other tables follow whatever accounts the viewer can see.
create policy "viewers read their team" on public.radar_accounts for select to authenticated using (enabled and team = (select radar_private.view_team()));
create policy "viewers read their team" on public.radar_state for select to authenticated
  using ((select radar_private.view_team()) is not null and account_id in (select id from public.radar_accounts));
create policy "viewers read their team" on public.radar_daily for select to authenticated
  using ((select radar_private.view_team()) is not null and account_id in (select id from public.radar_accounts));
create policy "viewers read their team" on public.radar_stores for select to authenticated
  using ((select radar_private.view_team()) is not null and id in (select store from public.radar_accounts));
create policy "viewers read their team" on public.radar_store_daily for select to authenticated
  using ((select radar_private.view_team()) is not null and store in (select store from public.radar_accounts));
create policy "viewers read plans if allowed" on public.radar_plans for select to authenticated
  using ((select radar_private.see_plans()) and account_id in (select id from public.radar_accounts));
create policy "viewers read plans if allowed" on public.radar_tasks for select to authenticated
  using ((select radar_private.see_plans()) and account_id in (select id from public.radar_accounts));
