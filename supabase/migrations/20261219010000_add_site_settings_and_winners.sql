-- Phase 2: Site Settings CMS + post-draw winner fields (safe & additive).
-- Safe to re-run: every statement uses IF NOT EXISTS / ON CONFLICT guards and
-- nothing here drops or rewrites existing columns or rows.

-- 1) Single-row site settings table (id = 1).
create table if not exists public.site_settings (
  id integer primary key default 1,
  announcement_banner text,
  hero_title text default 'ዕድልህን ዛሬ ቁረጥ',
  hero_subtitle text default 'የሚፈልጉትን ቁጥር ይምረጡና በ Telebirr ወይም በባንክ በቀላሉ ይክፈሉ',
  support_phone text,
  telegram_url text,
  payment_instructions text,
  updated_at timestamptz not null default now()
);

-- Guard against an older/partial table shape.
alter table public.site_settings
  add column if not exists announcement_banner text;
alter table public.site_settings
  add column if not exists hero_title text default 'ዕድልህን ዛሬ ቁረጥ';
alter table public.site_settings
  add column if not exists hero_subtitle text default 'የሚፈልጉትን ቁጥር ይምረጡና በ Telebirr ወይም በባንክ በቀላሉ ይክፈሉ';
alter table public.site_settings
  add column if not exists support_phone text;
alter table public.site_settings
  add column if not exists telegram_url text;
alter table public.site_settings
  add column if not exists payment_instructions text;
alter table public.site_settings
  add column if not exists updated_at timestamptz not null default now();

-- 2) Public read, restricted write. Anon/authenticated may SELECT; writes are
-- only possible through the service-role admin API (which bypasses RLS).
alter table public.site_settings enable row level security;

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read"
  on public.site_settings
  for select
  using (true);

-- 3) Seed the default row once, preserving any existing values.
insert into public.site_settings (
  id,
  announcement_banner,
  hero_title,
  hero_subtitle,
  support_phone,
  telegram_url,
  payment_instructions
) values (
  1,
  null,
  'ዕድልህን ዛሬ ቁረጥ',
  'የሚፈልጉትን ቁጥር ይምረጡና በ Telebirr ወይም በባንክ በቀላሉ ይክፈሉ',
  '+251958560589',
  'https://t.me/aradalottery',
  'Telebirr: 0958560589 (Legesse Dessalegn). CBE: 1000723878415 (Legesse Dessalegn). After paying, upload your receipt screenshot and enter the transaction reference.'
)
on conflict (id) do nothing;

-- 4) Post-draw winner columns on lotteries (all nullable, safe).
alter table public.lotteries
  add column if not exists winner_ticket_number integer;
alter table public.lotteries
  add column if not exists winner_order_ref text;
alter table public.lotteries
  add column if not exists winner_phone_masked text;
alter table public.lotteries
  add column if not exists winner_video_url text;
alter table public.lotteries
  add column if not exists drawn_at timestamptz;

notify pgrst, 'reload schema';
