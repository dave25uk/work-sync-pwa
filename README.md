# WorkSync

An installable roster calendar with an in-app shift editor. It draws a 9-day shift
pattern for the visible month, lets you override individual days in Supabase,
manages the shift types themselves from a Shifts screen, and can push the month
to an iCloud calendar through a Supabase edge function.

Built with Vite, Tailwind CSS and `@supabase/supabase-js`. No framework: the two
screens are hash routes (`#/` and `#/shifts`) over pure view functions.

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

If either value is missing the app still renders the roster, but shows a red banner
and refuses to save or sync instead of failing silently.

### Scripts

| Command         | What it does                                        |
| --------------- | --------------------------------------------------- |
| `npm run dev`   | Vite dev server (service worker is **not** enabled) |
| `npm run build` | Production bundle into `dist/`                      |
| `npm run preview` | Serve the built bundle locally                    |
| `npm test`      | Unit tests via `node --test` (roster, definitions, views) |

## Project layout

```
index.html                App shell, header, manifest + icon links
src/app.js                Controller: routing, state, event wiring
src/calendar.js           Month grid + day sheet (pure: state in, HTML out)
src/shifts-view.js        Shifts screen + add/edit and confirm sheets
src/shifts.js             Pure roster, definition and validation logic (no DOM)
src/data.js               Every Supabase call, incl. the iCloud contract
src/ui.js                 Toast, HTML escaping, bottom-sheet manager
src/index.css             Tailwind entrypoint + a few small utilities
tests/shifts.test.js      Roster maths, formatting, DST boundaries
tests/definitions.test.js Shift-definition mapping, fallbacks, validation
tests/calendar.test.js    Rendered month grid and day sheet
tests/shifts-view.test.js Rendered Shifts screen and its forms
public/sw.js              Service worker (served from the site root)
public/manifest.webmanifest, public/icons/, public/favicon.png
supabase/migrations/      Shift-definition migration
supabase/schema.sql       Reference schema + the outstanding RLS work
```

The views are pure functions that return HTML strings, and `app.js` handles every
interaction by delegation. That is why the whole calendar can be rendered and
asserted on in `node --test` without a browser.

`public/` is copied verbatim into `dist/`, which is why `sw.js` lives there: a
service worker must be served from the site root to control the whole origin.

## How it works

### The roster

`src/shifts.js` holds `ANCHOR_DATE` (`2026-04-02`), the 9-entry `PATTERN`
starting on that date, and `getPatternShift(dateKey)`.

Date maths is done in whole UTC days (`Date.UTC(...) / 86_400_000`), never by
subtracting local `Date` objects. Subtracting local dates across a DST boundary
loses (or gains) an hour, and flooring that difference shifts the whole roster by a
day. `tests/shifts.test.js` sweeps three years of dates and pins the days either
side of both UK clock changes, so a regression here fails the build.

### Overrides

`shift_overrides` has `shift_date` as its primary key, so writes upsert with
`{ onConflict: 'shift_date' }`. Saving a preset shift explicitly clears
`custom_start_time`, `custom_end_time` and `is_overtime`, so a day that used to be
a custom shift cannot keep stale times behind the preset label.

"Reset to the roster" deletes the row, which makes the day fall back to the
generated pattern.

### The month grid

Each cell shows the date, a coloured chip with the shift label, and the shift's
**start** time only. Seven columns on a phone leaves roughly 45px per day, which
cannot hold `06:30-13:30` without wrapping onto two ragged lines, so the full
ranges live in the legend under the grid. `dayStartTime` trims the range;
`dayTimes` keeps it for the day sheet and the cell's `aria-label`.

Cells are flat white and the chip carries the colour. Tinting every working day
amber made the loudest ink mark the *majority* of the month. A day that no longer
matches the roster carries a small orange dot, and the status row above the grid
carries the key: **Changed from roster**. That key only appears when the month
actually has one, and an override that repeats what the roster already said is not
marked at all - nothing changed, so nothing is claimed.

The legend is a reference, not just a key: it lists every pickable shift with its
hours. A dot per shift could not be read at all when several shifts share a
colour, which is why the palette carries extra hues (`sky`, `cyan`, `fuchsia`,
`indigo`) beyond the original eight.

### Shift types

`shift_definitions` holds the shift types offered in the picker and drawn on the
calendar. The Shifts screen (`#/shifts`, the sliders button in the header) adds,
edits, retires and deletes them, so the list no longer lives in code.

**A shift's `shift_name` is its identity, not a label.** It is the exact string
written to `shift_overrides.shift_name`, it is what `sync-to-icloud` matches on,
and it is what the 9-day `PATTERN` refers to. The editor therefore locks the name
once a shift exists, and lets you change everything else:

| Field                     | Effect                                                  |
| ------------------------- | ------------------------------------------------------- |
| `label`                   | Short text in the cell chip (`M`, `AL`, `D1`); `-` renders as `Off` |
| `start_time`/`end_time`   | Shown under the label, and the times iCloud is given     |
| `colour`                  | Palette key for the cell chip and the legend             |
| `is_work`                 | Whether the day counts as work (`isWorkShift`); not a cell tint |
| `is_active`               | `false` retires it: hidden from the picker, history kept |

Deleting is guarded rather than blocked: a shift the roster or any day still uses is
offered "Retire it" instead, because deleting it would leave those days pointing
at a name that no longer resolves.

`src/shifts.js` keeps `DEFAULT_DEFINITIONS`, a mirror of the live rows. It is the
fallback whenever the table is missing or unreachable (offline, no credentials),
so the calendar and picker never render blank. Keep it in step with the real
shifts if you change them.

`is_all_day` is derived, never typed in: it is true whenever the shift has no time
range, which is what makes leave and rest days all-day events in iCloud.

### Reordering the shifts

The padlock in the top right of the Shifts screen opens the list for dragging.
Each row then grows a grip; dragging one (or pressing the arrow keys while its grip
has focus) writes the new position as `sort_order` = `10, 20, 30...`. That column is
what `orderedDefinitions` sorts by, so one order drives the Shifts screen, the day
picker and the shift-times legend under the calendar.

The gestures use pointer events, not HTML5 drag-and-drop, because `dragstart` never
fires on a touch screen and this app is used on a phone. The list is locked by
default and re-locks when you leave the screen, so scrolling can never turn into a
reorder by accident; the move is painted immediately and only then written, with a
failed write reloading the stored order.

`moveDefinition` and `sortOrderChanges` in `src/shifts.js` hold the maths and are
unit tested: a drop is expressed as "insert at this index once the row is lifted
out", and a shift dropped back where it started writes nothing.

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
security notes, and `supabase/migrations/` for the shift-definition migration
(adds `label`, `colour`, `sort_order`, `is_work`, `is_active` and turns on RLS).

RLS is enabled on all three tables (`shift_overrides`: select/insert/update/delete,
`sync_history`: select/insert/update — no delete, deliberately,
`shift_definitions`: select/insert/update/delete). Note that the policies are
`using (true)` for `anon`, and the anon key is public because it ships in the
bundle: this declares intent and keeps future tables from being exposed by
accident, but it does **not** stop anyone who finds the site from rewriting the
roster. Locking it down properly means real accounts (`user_id` + `auth.uid()`
policies), which also requires the `sync-to-icloud` function to scope its queries
per user.
