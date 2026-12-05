# WorkSync

A single-screen installable rota calendar. It draws a 9-day shift pattern for the
visible month, lets you override individual days in Supabase, and can push the
month to an iCloud calendar through a Supabase edge function.

Built with Vite, Tailwind CSS and `@supabase/supabase-js`. No framework, no router.

## Getting started

```bash
npm install
cp .env.example .env   # then fill in your Supabase values
npm run dev
```

### Environment variables

| Name                     | Where it comes from                    |
| ------------------------ | -------------------------------------- |
| `VITE_SUPABASE_URL`      | Supabase dashboard → Project Settings → API |
| `VITE_SUPABASE_ANON_KEY` | Supabase dashboard → Project Settings → API |

Both values are compiled into the browser bundle, so they are public by design.
Never put the `service_role` key in `.env`.

If either value is missing the app still renders the rota, but shows a red banner
and refuses to save or sync instead of failing silently.

### Scripts

| Command         | What it does                                        |
| --------------- | --------------------------------------------------- |
| `npm run dev`   | Vite dev server (service worker is **not** enabled) |
| `npm run build` | Production bundle into `dist/`                      |
| `npm run preview` | Serve the built bundle locally                    |
| `npm test`      | Rota/format unit tests via `node --test`            |

## Project layout

```
index.html              App shell, manifest + icon links
src/app.js              All UI + Supabase wiring
src/shifts.js           Pure rota/formatting logic (unit tested, no DOM)
src/index.css           Tailwind entrypoint + custom component styles
tests/shifts.test.js    Node test runner tests for src/shifts.js
public/sw.js            Service worker (served from the site root)
public/manifest.webmanifest, public/icons/, public/favicon.png
supabase/schema.sql     Reference schema + the outstanding RLS work
```

`public/` is copied verbatim into `dist/`, which is why `sw.js` lives there: a
service worker must be served from the site root to control the whole origin.

## How it works

### The rota

`src/shifts.js` holds `ANCHOR_DATE` (`2026-04-02`), the 9-entry `PATTERN`
starting on that date, and `getPatternShift(dateKey)`.

Date maths is done in whole UTC days (`Date.UTC(...) / 86_400_000`), never by
subtracting local `Date` objects. Subtracting local dates across a DST boundary
loses (or gains) an hour, and flooring that difference shifts the whole rota by a
day. `tests/shifts.test.js` sweeps three years of dates and pins the days either
side of both UK clock changes, so a regression here fails the build.

### Overrides

`shift_overrides` has `shift_date` as its primary key, so writes upsert with
`{ onConflict: 'shift_date' }`. Saving a preset shift explicitly clears
`custom_start_time`, `custom_end_time` and `is_overtime`, so a day that used to be
a custom shift cannot keep stale times behind the preset label.

"Reset to rota" deletes the row, which makes the day fall back to the generated
pattern.

### iCloud sync

The button calls `supabase.functions.invoke('sync-to-icloud', { body: { year, month } })`.
**This contract must not change**: the function name, the `{ year, month }`
payload and the 0-indexed `month` are relied on by the edge function.

`functions.invoke` resolves with `{ data, error }` rather than throwing, so the
error is checked explicitly before the app records anything in `sync_history`.

`sync_history` is unique on `(year, month)`, not on its `id` primary key, so it is
upserted with `{ onConflict: 'year,month' }`. Without that, every repeat sync of a
month fails with a unique violation.

### Offline behaviour

`public/sw.js` uses network-first for navigations (so a new deploy is picked up
immediately) and cache-first for Vite's content-hashed assets. Cross-origin
requests, including all Supabase traffic, are left to the network.

Bump `VERSION` in `public/sw.js` when you want to force-install the new build and
drop the previous caches; Vite's hashed filenames make long-lived asset caching
safe, but the old hashes are only cleaned up on a version bump.

## Database

See [`supabase/schema.sql`](supabase/schema.sql) for the table definitions and the
security notes.

RLS is enabled on both tables (`shift_overrides`: select/insert/update/delete,
`sync_history`: select/insert/update — no delete, deliberately). Note that the
policies are `using (true)` for `anon`, and the anon key is public because it
ships in the bundle: this declares intent and keeps future tables from being
exposed by accident, but it does **not** stop anyone who finds the site from
rewriting the rota. Locking it down properly means real accounts (`user_id` +
`auth.uid()` policies), which also requires the `sync-to-icloud` function to scope
its queries per user.
