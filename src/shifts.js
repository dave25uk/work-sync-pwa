/**
 * Pure roster logic.
 *
 * This module is deliberately dependency-free (no DOM, no Supabase) so it can be
 * unit tested with `node --test` and reused anywhere.
 */

/**
 * First day of the repeating roster.
 * Date-only on purpose: no time component means no timezone/DST surprises.
 */
export const ANCHOR_DATE = '2026-04-02';

/** The 9-day roster, starting on ANCHOR_DATE. `null` means "no shift". */
export const PATTERN = [
    'Dave Work (M)',
    'Dave Work (M)',
    'Dave Work (M)',
    'Dave Work (A)',
    'Dave Work (A)',
    'Dave Work (A)',
    null,
    null,
    null,
];

/**
 * Every value written to `shift_overrides.shift_name`.
 * NOTE: the `sync-to-icloud` edge function matches on these exact strings, so
 * they must not be renamed without updating that function too.
 */
export const SHIFTS = [
    'Dave Work (M)',
    'Dave Work (A)',
    'Dave Work (D1)',
    'Dave Work (D4)',
    'Dave Work (A1)',
    'Dave Work (A2)',
    'Dave Work (M1)',
    'Annual Leave',
    'Off',
];

/** Shift names used for the "custom times" form. Same values as before. */
export const CUSTOM_SHIFT = {
    day: 'Dave Work (D)',
    overtime: 'Dave Work (Overtime)',
};

const MS_PER_DAY = 86400000;

/** 'YYYY-MM-DD' -> whole days since the Unix epoch, computed in UTC. */
function utcDayNumber(dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** Build a 'YYYY-MM-DD' key from a local calendar date. */
export function toDateKey(year, monthIndex, day) {
    const month = String(monthIndex + 1).padStart(2, '0');
    const date = String(day).padStart(2, '0');
    return `${year}-${month}-${date}`;
}

/**
 * Roster shift for a 'YYYY-MM-DD' key, or `null` when the day has no shift.
 *
 * Uses whole-day arithmetic in UTC rather than subtracting local `Date`s, so a
 * DST change can never shift the roster by a day.
 */
export function getPatternShift(dateKey) {
    const diff = utcDayNumber(dateKey) - utcDayNumber(ANCHOR_DATE);
    const index = ((diff % PATTERN.length) + PATTERN.length) % PATTERN.length;
    return PATTERN[index] ?? null;
}

/** Short label shown inside a day card. */
export function formatShiftDisplay(fullTitle) {
    if (!fullTitle || fullTitle === 'Off' || fullTitle === '-') return '-';
    if (fullTitle === 'Annual Leave') return 'AL';
    if (fullTitle === CUSTOM_SHIFT.overtime) return 'OT';
    if (fullTitle === CUSTOM_SHIFT.day) return 'D';

    const match = fullTitle.match(/\((.*?)\)/);
    return match ? match[1] : fullTitle;
}

/** True when the shift counts as a working day (used for the amber tint). */
export function isWorkShift(fullTitle) {
    if (!fullTitle) return false;
    return fullTitle !== 'Off' && fullTitle !== '-' && fullTitle !== 'Annual Leave';
}

/**
 * Only the two custom shifts carry meaningful times.
 * Older rows could keep `custom_start_time`/`custom_end_time` after being
 * switched back to a preset, so the shift name - not the columns - decides
 * whether a time range is shown.
 */
export function showsCustomTimes(fullTitle) {
    return fullTitle === CUSTOM_SHIFT.day || fullTitle === CUSTOM_SHIFT.overtime;
}

/** Postgres `time` ('07:00:00') -> '07:00'. */
export function formatTime(value) {
    return typeof value === 'string' && value.length >= 5 ? value.slice(0, 5) : '';
}

/** '07:00–15:00' for a custom-shift row, or '' when it has no times. */
export function formatTimeRange(row) {
    if (!row) return '';

    const start = formatTime(row.custom_start_time);
    const end = formatTime(row.custom_end_time);
    if (!start || !end) return '';

    return `${start}–${end}`;
}

/* -------------------------------------------------------------------------
 * Shift definitions
 *
 * The shifts used to live only in the SHIFTS array above. They are now stored
 * in `shift_definitions` so they can be edited from the app, and SHIFTS stays
 * behind as the fallback for a database that has not been migrated yet.
 *
 * Everything here is pure: pass rows in, get normalised objects out. That keeps
 * it unit testable without a network or a DOM.
 * ---------------------------------------------------------------------- */

/**
 * Colours a shift label can use.
 *
 * There are enough hues for every shift to have its own, which matters: the
 * month grid is read at a glance, and two shifts sharing a colour people can
 * only tell apart by reading the label defeats the point.
 *
 * The values are complete class strings on purpose. Tailwind only emits classes
 * it can find as literal text, so `bg-${colour}-50` would be silently dropped
 * from the production build.
 */
export const SHIFT_PALETTE = {
    blue: {
        chip: 'bg-blue-50 text-blue-700 ring-blue-600/10',
        solid: 'bg-blue-600 text-white ring-blue-600',
        dot: 'bg-blue-500',
    },
    sky: {
        chip: 'bg-sky-50 text-sky-700 ring-sky-600/10',
        solid: 'bg-sky-600 text-white ring-sky-600',
        dot: 'bg-sky-500',
    },
    cyan: {
        chip: 'bg-cyan-50 text-cyan-700 ring-cyan-600/10',
        solid: 'bg-cyan-600 text-white ring-cyan-600',
        dot: 'bg-cyan-500',
    },
    teal: {
        chip: 'bg-teal-50 text-teal-700 ring-teal-600/10',
        solid: 'bg-teal-600 text-white ring-teal-600',
        dot: 'bg-teal-500',
    },
    emerald: {
        chip: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10',
        solid: 'bg-emerald-600 text-white ring-emerald-600',
        dot: 'bg-emerald-500',
    },
    amber: {
        chip: 'bg-amber-50 text-amber-700 ring-amber-600/10',
        solid: 'bg-amber-500 text-white ring-amber-500',
        dot: 'bg-amber-500',
    },
    rose: {
        chip: 'bg-rose-50 text-rose-700 ring-rose-600/10',
        solid: 'bg-rose-600 text-white ring-rose-600',
        dot: 'bg-rose-500',
    },
    fuchsia: {
        chip: 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-600/10',
        solid: 'bg-fuchsia-600 text-white ring-fuchsia-600',
        dot: 'bg-fuchsia-500',
    },
    violet: {
        chip: 'bg-violet-50 text-violet-700 ring-violet-600/10',
        solid: 'bg-violet-600 text-white ring-violet-600',
        dot: 'bg-violet-500',
    },
    indigo: {
        chip: 'bg-indigo-50 text-indigo-700 ring-indigo-600/10',
        solid: 'bg-indigo-600 text-white ring-indigo-600',
        dot: 'bg-indigo-500',
    },
    slate: {
        chip: 'bg-slate-100 text-slate-600 ring-slate-500/10',
        solid: 'bg-slate-700 text-white ring-slate-700',
        dot: 'bg-slate-400',
    },
};

/** Valid values for `shift_definitions.colour`. */
export const SHIFT_COLOUR_KEYS = Object.keys(SHIFT_PALETTE);

/** Longest label that still fits a day cell, e.g. 'AL' or 'M1'. */
export const MAX_LABEL_LENGTH = 6;

/** Whether a colour key is one we can render. */
export function isValidColour(colour) {
    return typeof colour === 'string' && Object.prototype.hasOwnProperty.call(SHIFT_PALETTE, colour);
}

/** Palette entry for a colour key, falling back to blue. */
export function colourFor(key) {
    return SHIFT_PALETTE[key] ?? SHIFT_PALETTE.blue;
}

/**
 * The built-in shifts, used when `shift_definitions` is missing, empty or
 * unreachable (offline, no credentials).
 *
 * These mirror the live table as of the last check-in - names, labels, times,
 * colours and work flags - so the calendar looks the same whether or not the
 * fetch succeeded. The table is the source of truth: nothing here overrides it,
 * it only fills the gap when the fetch fails, so treat it as a snapshot rather
 * than a list to keep perfect.
 */
export const DEFAULT_DEFINITIONS = [
    { name: 'Dave Work (M)', label: 'M', start_time: '06:30', end_time: '13:30', colour: 'sky', is_work: true, sort_order: 10 },
    { name: 'Dave Work (A)', label: 'A', start_time: '12:30', end_time: '19:30', colour: 'amber', is_work: true, sort_order: 20 },
    { name: 'Dave Work (D1)', label: 'D1', start_time: '08:00', end_time: '15:00', colour: 'blue', is_work: true, sort_order: 30 },
    { name: 'Dave Work (D4)', label: 'D4', start_time: '11:30', end_time: '18:30', colour: 'blue', is_work: true, sort_order: 40 },
    { name: 'Dave Work (A1)', label: 'A1', start_time: '11:30', end_time: '19:30', colour: 'rose', is_work: true, sort_order: 50 },
    { name: 'Dave Work (A2)', label: 'A2', start_time: '10:30', end_time: '19:30', colour: 'rose', is_work: true, sort_order: 60 },
    // M1 has been retired in the table, so it is hidden from the picker here too.
    { name: 'Dave Work (M1)', label: 'M1', start_time: '07:30', end_time: '14:30', colour: 'blue', is_work: true, sort_order: 70, is_active: false },
    { name: 'Annual Leave', label: 'AL', start_time: null, end_time: null, colour: 'emerald', is_work: false, sort_order: 80 },
    { name: 'Off', label: '-', start_time: null, end_time: null, colour: 'slate', is_work: false, sort_order: 90 },
    { name: 'Dave Work (A3)', label: 'A3', start_time: '12:00', end_time: '19:30', colour: 'rose', is_work: true, sort_order: 100 },
    // Written by the custom-times form, never picked from the list.
    { name: CUSTOM_SHIFT.day, label: 'D', start_time: null, end_time: null, colour: 'amber', is_work: true, sort_order: 110, is_selectable: false },
    { name: CUSTOM_SHIFT.overtime, label: 'OT', start_time: null, end_time: null, colour: 'rose', is_work: true, sort_order: 120, is_selectable: false },
];

/**
 * Fills in defaults for every column so callers never have to null-check.
 *
 * Note `name`: the database column is `shift_name` (it predates this code and is
 * read by the sync-to-icloud function), but everything in the UI thinks in terms
 * of `name`. Rows are mapped once, in `indexDefinitions`.
 */
export function normaliseDefinition(row, index = 0) {
    const name = typeof row?.name === 'string' ? row.name : '';

    return {
        name,
        label: typeof row?.label === 'string' && row.label.trim() ? row.label.trim() : formatShiftDisplay(name),
        start_time: row?.start_time ?? null,
        end_time: row?.end_time ?? null,
        is_work: row?.is_work === undefined || row?.is_work === null ? isWorkShift(name) : Boolean(row.is_work),
        colour: isValidColour(row?.colour) ? row.colour : 'blue',
        sort_order: Number.isFinite(row?.sort_order) ? row.sort_order : index * 10,
        is_selectable: row?.is_selectable === undefined ? true : Boolean(row.is_selectable),
        is_active: row?.is_active === undefined ? true : Boolean(row.is_active),
    };
}

/**
 * Maps a row onto the app's shape.
 *
 * Accepts both the database column (`shift_name`) and the app field (`name`), so
 * the built-in DEFAULT_DEFINITIONS can go through exactly the same path.
 */
export function fromDatabaseRow(row, index = 0) {
    const name =
        typeof row?.shift_name === 'string'
            ? row.shift_name
            : typeof row?.name === 'string'
              ? row.name
              : '';

    if (!name) return null;
    return normaliseDefinition({ ...row, name }, index);
}

/** Maps the app's shape back onto the database columns. */
export function toDatabaseRow(definition) {
    const hasTimes = Boolean(definition.start_time && definition.end_time);

    return {
        shift_name: definition.name,
        start_time: definition.start_time || null,
        end_time: definition.end_time || null,
        // `is_all_day` is read by the iCloud sync: an all-day event when there
        // is no time range, a timed one otherwise.
        is_all_day: !hasTimes,
        label: definition.label,
        colour: definition.colour,
        sort_order: definition.sort_order,
        is_work: definition.is_work,
        is_active: definition.is_active,
    };
}

/**
 * Builds the lookup map used throughout the UI.
 *
 * An array of rows is treated as authoritative, so deleting a shift really does
 * remove it. Anything else - a failed fetch, no credentials, a missing table -
 * falls back to DEFAULT_DEFINITIONS so the calendar still renders.
 */
export function indexDefinitions(rows) {
    const source = Array.isArray(rows) && rows.length > 0 ? rows : DEFAULT_DEFINITIONS;
    const map = new Map();

    source.forEach((row, index) => {
        const definition = fromDatabaseRow(row, index);
        if (definition) map.set(definition.name, definition);
    });

    return map;
}

/** Every definition as an array, in the order the UI shows them. */
export function orderedDefinitions(definitions) {
    if (!definitions || typeof definitions.values !== 'function') return [];

    return [...definitions.values()].sort(
        (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
    );
}

/** Definitions offered in the shift picker: active and not custom-only. */
export function selectableDefinitions(definitions) {
    return orderedDefinitions(definitions).filter((def) => def.is_selectable && def.is_active);
}

/**
 * The definition for a shift name, always returning an object.
 *
 * Unknown names - an old override, a shift since deleted from the table - get a
 * definition derived from the name, so a cell is never left blank.
 */
export function resolveDefinition(name, definitions) {
    if (!name) return null;

    const found = definitions && typeof definitions.get === 'function' ? definitions.get(name) : null;
    if (found) return found;

    const fallback = DEFAULT_DEFINITIONS.find((def) => def.name === name);
    return normaliseDefinition(fallback ?? { name });
}

/** Short label for a shift name, e.g. 'M' or 'AL'. */
export function shiftLabel(name, definitions) {
    const def = definitions?.get?.(name);
    return def?.label || formatShiftDisplay(name);
}

/**
 * The label to print in a calendar cell.
 *
 * `Off` is stored as '-' because that is what the original grid drew. Spelling it
 * out reads better now that the label sits in its own chip, and an en dash on its
 * own looks like a rendering glitch.
 */
export function displayLabel(definition) {
    if (!definition) return '';
    const label = typeof definition.label === 'string' ? definition.label : '';
    return label === '-' ? 'Off' : label;
}

/** Whether a shift name counts as a working day (drives the day-cell tint). */
export function shiftIsWork(name, definitions) {
    const def = definitions?.get?.(name);
    return def ? Boolean(def.is_work) : isWorkShift(name);
}

/** '06:30–13:30' from a definition, or '' when either time is missing. */
export function shiftTimes(name, definitions) {
    const def = definitions?.get?.(name);
    if (!def) return '';

    const start = formatTime(def.start_time);
    const end = formatTime(def.end_time);
    return start && end ? `${start}–${end}` : '';
}

/**
 * Times to show under a day cell.
 *
 * Custom shifts keep the per-day times stored on the override. Every other shift
 * uses the times defined for its type, so the calendar reflects the real times
 * held in `shift_definitions`.
 */
export function dayTimes(shiftName, override, definitions) {
    if (showsCustomTimes(shiftName)) return formatTimeRange(override);
    return shiftTimes(shiftName, definitions);
}

/**
 * Just the start of `dayTimes`, for the narrow month cells.
 *
 * A 7-column grid gives each day about 45px, and '06:30–13:30' needs roughly
 * 55px. Printing the whole range there wraps it onto two ragged lines, so cells
 * show the start time and the full ranges are spelled out in the legend instead.
 */
export function dayStartTime(shiftName, override, definitions) {
    const range = dayTimes(shiftName, override, definitions);
    return range ? range.split('–')[0] : '';
}

/** '07:00:00' | '07:00' -> '07:00'; anything else -> ''. */
export function normaliseTimeInput(value) {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, 5);
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Validates the add/edit form.
 *
 * Returns `{ ok, errors, value }`, where `value` is safe to send to Supabase.
 * Times are optional but must be supplied as a pair, so a day can never show a
 * start with no end.
 */
export function validateDefinition(input, options = {}) {
    const errors = {};
    const isEdit = Boolean(options.isEdit);
    const existingNames = options.existingNames instanceof Set ? options.existingNames : new Set();

    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    const label = typeof input?.label === 'string' ? input.label.trim() : '';
    const start = normaliseTimeInput(input?.start_time);
    const end = normaliseTimeInput(input?.end_time);

    if (!name) errors.name = 'Give the shift a name.';
    else if (name.length > 64) errors.name = 'Keep the name under 64 characters.';
    else if (!isEdit && existingNames.has(name)) errors.name = 'A shift with that name already exists.';

    if (!label) errors.label = 'Add a short label for the calendar cell.';
    else if (label.length > MAX_LABEL_LENGTH) errors.label = `Use ${MAX_LABEL_LENGTH} characters or fewer.`;

    if (start && !TIME_PATTERN.test(start)) errors.start_time = 'Use 24-hour time, e.g. 06:30.';
    if (end && !TIME_PATTERN.test(end)) errors.end_time = 'Use 24-hour time, e.g. 13:30.';
    if (start && !end) errors.end_time = 'Add an end time, or leave both blank.';
    if (!start && end) errors.start_time = 'Add a start time, or leave both blank.';

    return {
        ok: Object.keys(errors).length === 0,
        errors,
        value: {
            name,
            label,
            start_time: start || null,
            end_time: end || null,
            colour: isValidColour(input?.colour) ? input.colour : 'blue',
            is_work: Boolean(input?.is_work),
            is_active: input?.is_active === false ? false : true,
        },
    };
}

/** True when the 9-day roster refers to this shift, so deleting it would break the pattern. */
export function isPatternShift(name) {
    return PATTERN.includes(name);
}

/** Next free `sort_order`, so a new shift lands at the bottom of the list. */
export function nextSortOrder(definitions) {
    const orders = orderedDefinitions(definitions).map((def) => def.sort_order);
    return orders.length ? Math.max(...orders) + 10 : 10;
}

/**
 * Moves a shift to a new position in a displayed list.
 *
 * `toIndex` counts positions in the list *with the shift taken out* - which is
 * what a drag naturally produces: "drop it where that slot is now". Dropping a
 * shift back where it started therefore returns exactly the list it came from.
 *
 * Pure: the array passed in is never mutated, and an unknown name is a no-op.
 */
export function moveDefinition(ordered, name, toIndex) {
    const list = Array.isArray(ordered) ? [...ordered] : [];
    const from = list.findIndex((definition) => definition.name === name);
    if (from === -1) return list;

    const [moved] = list.splice(from, 1);
    const index = Number(toIndex);
    const target = Math.min(Math.max(Number.isFinite(index) ? Math.trunc(index) : 0, 0), list.length);
    list.splice(target, 0, moved);

    return list;
}

/**
 * Renumbers a list 10, 20, 30... and reports only what needs writing.
 *
 * Gaps of ten leave room to squeeze a shift between two others later without
 * renumbering everything. Returns `[]` when the stored order already matches the
 * list, so dropping a shift on the spot it already occupies writes nothing.
 */
export function sortOrderChanges(ordered) {
    if (!Array.isArray(ordered)) return [];

    return ordered
        .map((definition, index) => ({ definition, sort_order: (index + 1) * 10 }))
        .filter(({ definition, sort_order }) => definition.sort_order !== sort_order)
        .map(({ definition, sort_order }) => ({ name: definition.name, sort_order }));
}



