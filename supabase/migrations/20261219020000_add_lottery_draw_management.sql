-- Phase 3: Final draw system & winner management (safe & additive).
-- Adds the draw method used, and post-draw prize delivery tracking.
-- Nothing here drops columns or deletes rows; every statement is guarded.

alter table public.lotteries
  add column if not exists draw_method text;

alter table public.lotteries
  add column if not exists prize_delivered boolean not null default false;

alter table public.lotteries
  add column if not exists prize_delivered_at timestamptz;

-- draw_method is only meaningful as 'random' or 'manual' when set.
alter table public.lotteries
  drop constraint if exists lotteries_draw_method_check;
alter table public.lotteries
  add constraint lotteries_draw_method_check
  check (draw_method is null or draw_method in ('random', 'manual'));

notify pgrst, 'reload schema';
