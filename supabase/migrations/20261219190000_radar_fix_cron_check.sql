-- vault.decrypted_secrets has its own column called "secret", which hid the argument of the same name,
-- so every scheduled call was refused. $1 always means the argument.
create or replace function public.radar_check_cron(secret text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from vault.decrypted_secrets s where s.name = 'radar_cron_secret' and s.decrypted_secret = $1) $$;
revoke all on function public.radar_check_cron(text) from public, anon, authenticated;
grant execute on function public.radar_check_cron(text) to service_role;
