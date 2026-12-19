-- Adds a pin/feature flag so an admin can choose which lottery is shown
-- in the homepage hero banner.
alter table public.lotteries
  add column if not exists is_featured boolean not null default false;
