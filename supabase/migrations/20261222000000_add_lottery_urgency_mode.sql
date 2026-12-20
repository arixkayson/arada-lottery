-- Dedicated urgency mode for lottery cards: 'auto' | 'urgent' | 'normal'.
-- Safe & additive; existing is_urgent flag is kept in sync by the API.
alter table public.lotteries
  add column if not exists urgency_mode text not null default 'auto';

alter table public.lotteries
  drop constraint if exists lotteries_urgency_mode_check;

alter table public.lotteries
  add constraint lotteries_urgency_mode_check
  check (urgency_mode in ('auto', 'urgent', 'normal'));

-- Backfill: rows previously force-flagged via is_urgent become 'urgent'.
update public.lotteries
  set urgency_mode = 'urgent'
  where is_urgent = true and urgency_mode = 'auto';

notify pgrst, 'reload schema';
