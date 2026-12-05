/**
 * Pure rota logic.
 *
 * This module is deliberately dependency-free (no DOM, no Supabase) so it can be
 * unit tested with `node --test` and reused anywhere.
 */

/**
 * First day of the repeating rota.
 * Date-only on purpose: no time component means no timezone/DST surprises.
 */
export const ANCHOR_DATE = '2026-04-02';

/** The 9-day rota, starting on ANCHOR_DATE. `null` means "no shift". */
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
 * Rota shift for a 'YYYY-MM-DD' key, or `null` when the day has no shift.
 *
 * Uses whole-day arithmetic in UTC rather than subtracting local `Date`s, so a
 * DST change can never shift the rota by a day.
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
