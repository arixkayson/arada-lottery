-- Manual urgent highlight flag for lottery rounds (safe & additive).
alter table public.lotteries
  add column if not exists is_urgent boolean not null default false;

notify pgrst, 'reload schema';
