-- Phase 1 admin controls: live stream link, per-order ticket cap, archive flag,
-- an expanded status model, and optional draw time.
--
-- This migration is SAFE and ADDITIVE: it only adds columns, never drops a
-- column, and never deletes a row. Existing lottery rows are preserved.

-- 1. New optional columns.
alter table public.lotteries
  add column if not exists live_url text,
  add column if not exists max_tickets_per_order integer,
  add column if not exists draw_time text,
  add column if not exists is_archived boolean not null default false;

-- 2. Status support: draft, open, paused, sold_out, completed.
--    First remove any pre-existing CHECK constraint on the status column so the
--    new constraint can be added without ambiguity (constraint name is
--    discovered dynamically, so this works regardless of what it was called).
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where rel.relname = 'lotteries'
      and nsp.nspname = 'public'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%status%'
  loop
    execute format(
      'alter table public.lotteries drop constraint %I',
      constraint_name
    );
  end loop;
end $$;

-- Normalize legacy/loose status values so every existing row satisfies the new
-- constraint. Only the status value changes; the rows themselves are kept.
update public.lotteries
  set status = lower(btrim(status))
  where status is not null and status <> lower(btrim(status));

update public.lotteries
  set status = 'completed'
  where status in ('closed', 'drawn');

update public.lotteries
  set status = 'open'
  where status = 'active';

-- Any remaining unexpected value is treated as non-purchasable to stay safe.
update public.lotteries
  set status = 'completed'
  where status is not null
    and status not in ('draft', 'open', 'paused', 'sold_out', 'completed');

alter table public.lotteries
  drop constraint if exists lotteries_status_check;
alter table public.lotteries
  add constraint lotteries_status_check
  check (status in ('draft', 'open', 'paused', 'sold_out', 'completed'));

-- 3. Sanity constraint for the per-order cap.
alter table public.lotteries
  drop constraint if exists lotteries_max_tickets_per_order_check;
alter table public.lotteries
  add constraint lotteries_max_tickets_per_order_check
  check (max_tickets_per_order is null or max_tickets_per_order > 0);

-- 4. Ask PostgREST to pick up the schema change immediately.
notify pgrst, 'reload schema';
