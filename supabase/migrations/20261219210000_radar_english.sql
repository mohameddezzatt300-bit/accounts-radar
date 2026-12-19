-- The same card in English, beside the Arabic one: {why, next_step, message, facts, today}
alter table public.radar_state add column if not exists en jsonb;
alter table public.radar_accounts add column if not exists note_en text not null default '', add column if not exists next_step_en text not null default '';
