-- Recent winners strip management (safe & additive).
-- Powers the "የቅርብ ጊዜ አሸናፊዎች" section on the homepage.

create table if not exists public.recent_winners (
  id bigint generated always as identity primary key,
  phone_masked text not null,
  prize_amount numeric not null check (prize_amount >= 0),
  round_name text,
  paid boolean not null default false,
  won_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.recent_winners enable row level security;

drop policy if exists "recent_winners_public_read" on public.recent_winners;
create policy "recent_winners_public_read"
  on public.recent_winners
  for select
  using (true);

create index if not exists recent_winners_won_at_idx
  on public.recent_winners (won_at desc);

notify pgrst, 'reload schema';
