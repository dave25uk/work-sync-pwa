-- Reference only: this file is documentation, not a migration that runs
-- automatically. It describes the two tables WorkSync uses and the security
-- work that is still outstanding on them.
--
-- The live project (qysscushyrhgrodlpovg) already has both tables with these
-- definitions, so you do NOT need to run the CREATE statements again. They are
-- here so the schema is no longer tribal knowledge.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.shift_overrides (
    shift_date        date primary key,
    shift_name        text not null,
    created_at        timestamptz default now(),
    custom_start_time time,
    custom_end_time   time,
    is_overtime       boolean default false
);

create table if not exists public.sync_history (
    id             uuid primary key default uuid_generate_v4(),
    year           integer not null,
    month          integer not null, -- 0-indexed (January = 0)
    last_synced_at timestamptz default now(),
    constraint sync_history_year_month_key unique (year, month)
);

-- Because sync_history is unique on (year, month) and NOT on the uuid primary
-- key, the client must upsert with { onConflict: 'year,month' }. Without it,
-- every repeat sync of the same month fails with SQLSTATE 23505.

-- ---------------------------------------------------------------------------
-- Row level security  *** NOT YET ENABLED ***
-- ---------------------------------------------------------------------------
--
-- Both tables currently report rls_enabled = false, so anyone holding the anon
-- key (which is public - it ships inside the JS bundle) can read, insert,
-- update and delete every row.
--
-- The app has no sign-in, so simply enabling RLS would break it: with RLS on and
-- no policies, every query returns zero rows and every write is rejected.
--
-- Choose one of these two paths.
--
-- Path A - single-user app, keep it simple: enable RLS but allow anonymous
-- access explicitly. This documents the intent and stops future tables from
-- being silently exposed, without changing behaviour today.
--
--   alter table public.shift_overrides enable row level security;
--   alter table public.sync_history    enable row level security;
--
--   create policy "public read overrides"   on public.shift_overrides
--       for select to anon, authenticated using (true);
--   create policy "public write overrides"  on public.shift_overrides
--       for insert to anon, authenticated with check (true);
--   create policy "public update overrides" on public.shift_overrides
--       for update to anon, authenticated using (true) with check (true);
--   create policy "public delete overrides" on public.shift_overrides
--       for delete to anon, authenticated using (true);
--
--   create policy "public read history"  on public.sync_history
--       for select to anon, authenticated using (true);
--   create policy "public write history" on public.sync_history
--       for insert to anon, authenticated with check (true);
--   create policy "public update history" on public.sync_history
--       for update to anon, authenticated using (true) with check (true);
--
-- Path B - shared/multi-device with real accounts: add a `user_id uuid
-- references auth.users` column, turn on Supabase Auth, change the primary key
-- to (user_id, shift_date), and write policies that compare user_id to
-- auth.uid(). This is the correct end state but it is a larger change and it
-- would also require the sync-to-icloud edge function to scope its queries by
-- user.

-- ---------------------------------------------------------------------------
-- Useful indexes
-- ---------------------------------------------------------------------------
-- shift_overrides is queried by date range and the primary key already covers
-- it. sync_history is queried by (year, month) and the unique constraint covers
-- that too. No extra indexes are needed.
