-- ---------------------------------------------------------------------------
-- Shift definitions: editable shift types
-- ---------------------------------------------------------------------------
--
-- `public.shift_definitions` already existed before this migration and is read
-- by the `sync-to-icloud` edge function to turn a shift name into a calendar
-- event. Its four original columns are therefore a contract:
--
--     shift_name  (PK)  the exact string stored in shift_overrides.shift_name
--     start_time        event start, NULL when the shift has no fixed time
--     end_time          event end
--     is_all_day        create an all-day event instead of a timed one
--
-- This migration does NOT touch those. It only adds the columns the in-app
-- editor needs, backfills them from the existing names, and turns on RLS to
-- match the other two tables.
--
-- Safe to re-run: every column is `if not exists`, the backfill is idempotent
-- and the policies are dropped before being created.

-- 1. Presentation / behaviour columns -------------------------------------
alter table public.shift_definitions
    add column if not exists label      text,
    add column if not exists colour     text,
    add column if not exists sort_order integer,
    add column if not exists is_work    boolean,
    add column if not exists is_active  boolean;

comment on column public.shift_definitions.label is
    'Short text shown inside a calendar day cell, e.g. M, A, AL, D1.';
comment on column public.shift_definitions.colour is
    'Palette key used by the app: blue, violet, sky, teal, emerald, amber, rose, slate.';
comment on column public.shift_definitions.is_work is
    'Whether the day counts as a working day. Only affects the calendar tint, not iCloud.';
comment on column public.shift_definitions.is_active is
    'Retire a shift without deleting it: it disappears from the picker but history still renders.';

-- 2. Backfill from the existing names -------------------------------------
update public.shift_definitions
set
    label = coalesce(nullif(trim(label), ''), case shift_name
        when 'Annual Leave' then 'AL'
        when 'Off'          then '-'
        else coalesce(substring(shift_name from '\((.*)\)'), shift_name)
    end),
    colour = coalesce(colour, case shift_name
        when 'Dave Work (A)'  then 'violet'
        when 'Dave Work (A1)' then 'violet'
        when 'Dave Work (A2)' then 'violet'
        when 'Annual Leave'   then 'emerald'
        when 'Off'            then 'slate'
        else 'blue'
    end),
    sort_order = coalesce(sort_order, case shift_name
        when 'Dave Work (M)'  then 10
        when 'Dave Work (A)'  then 20
        when 'Dave Work (D1)' then 30
        when 'Dave Work (D4)' then 40
        when 'Dave Work (A1)' then 50
        when 'Dave Work (A2)' then 60
        when 'Dave Work (M1)' then 70
        when 'Annual Leave'   then 80
        when 'Off'            then 90
        else 900
    end),
    is_work = coalesce(is_work, shift_name not in ('Annual Leave', 'Off', '-')),
    is_active = coalesce(is_active, true);

-- 3. Lock the shape so the app can rely on it -----------------------------
alter table public.shift_definitions
    alter column label      set default '',
    alter column label      set not null,
    alter column colour     set default 'blue',
    alter column colour     set not null,
    alter column sort_order set default 900,
    alter column sort_order set not null,
    alter column is_work    set default true,
    alter column is_work    set not null,
    alter column is_active  set default true,
    alter column is_active  set not null;

-- 4. RLS, consistent with shift_overrides and sync_history ---------------
-- NOTE: like those tables these policies are `using (true)`, so they document
-- the intended access rather than restricting it. See README.
alter table public.shift_definitions enable row level security;

drop policy if exists "public read shift definitions"   on public.shift_definitions;
drop policy if exists "public write shift definitions"  on public.shift_definitions;
drop policy if exists "public update shift definitions" on public.shift_definitions;
drop policy if exists "public delete shift definitions" on public.shift_definitions;

create policy "public read shift definitions" on public.shift_definitions
    for select to anon, authenticated using (true);
create policy "public write shift definitions" on public.shift_definitions
    for insert to anon, authenticated with check (true);
create policy "public update shift definitions" on public.shift_definitions
    for update to anon, authenticated using (true) with check (true);
create policy "public delete shift definitions" on public.shift_definitions
    for delete to anon, authenticated using (true);

