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

-- Shift types. `shift_name` predates the in-app editor: it is the string stored
-- in shift_overrides.shift_name and the key the sync-to-icloud function matches
-- on, which is why it doubles as the primary key and is never renamed. The five
-- presentation columns were added by supabase/migrations/0001_shift_definitions.sql
-- and are what the Shifts screen edits.
create table if not exists public.shift_definitions (
    shift_name  varchar primary key,
    start_time  time,
    end_time    time,
    is_all_day  boolean default false,          -- derived: no time range
    label       text not null default '',       -- 'M', 'AL', 'D1'
    colour      text not null default 'blue',   -- palette key
    sort_order  integer not null default 900,
    is_work     boolean not null default true,
    is_active   boolean not null default true   -- false = retired
);

-- ---------------------------------------------------------------------------
-- Row level security  *** ENABLED ***
-- ---------------------------------------------------------------------------
--
-- Enabled on 2026-12-05. All three tables report relrowsecurity = true and are
-- gated by these policies, all granted to anon and authenticated:
--
--   shift_overrides   : SELECT, INSERT, UPDATE, DELETE
--   sync_history      : SELECT, INSERT, UPDATE
--                       (no DELETE policy - deliberate. The app never removes
--                       sync records, so the browser cannot delete them.)
--   shift_definitions : SELECT, INSERT, UPDATE, DELETE
--                       (enabled with the shift editor; the table was previously
--                       wide open with RLS off)
--
-- Reproduced here for reference; these already exist in the project.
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
-- BE CLEAR ABOUT WHAT THIS BUYS. It does not restrict access: every policy is
-- `using (true)`, and the anon key is public because it is compiled into the JS
-- bundle. Anyone who finds the site can still read and rewrite the rota. What
-- it gives you is an explicit, auditable declaration of intent rather than two
-- wide-open tables, and it stops a future table from being exposed by accident.
--
-- Verified on 2026-12-05 as the `anon` role, i.e. the same path the browser
-- takes: insert (201), upsert existing (200), custom-time save (200), range
-- select (200), reset/delete (200), and the sync_history upsert doing
-- insert (201) then update (200) on repeat syncs.
--
-- The real security upgrade is Path B below.
--
-- Path B - shared/multi-device with real accounts: add a `user_id uuid
-- references auth.users` column, turn on Supabase Auth, change the primary key
-- to (user_id, shift_date) and the sync_history constraint to (user_id, year,
-- month), and write policies that compare user_id to auth.uid(). The
-- sync-to-icloud edge function would then need to scope its queries by user too,
-- so this is a coordinated change, not a dashboard-only one.

-- ---------------------------------------------------------------------------
-- Useful indexes
-- ---------------------------------------------------------------------------
-- shift_overrides is queried by date range and the primary key already covers
-- it. sync_history is queried by (year, month) and the unique constraint covers
-- that too. No extra indexes are needed.
