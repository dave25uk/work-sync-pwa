/**
 * Every Supabase call the app makes.
 *
 * Keeping them here means views never import the client (so they stay pure and
 * testable), and it makes the iCloud contract easy to see in one place.
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const supabase = isConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

export const NOT_CONFIGURED = 'Supabase is not configured, so changes cannot be saved.';

/** Columns the app reads from shift_definitions. */
const DEFINITION_COLUMNS = 'shift_name, start_time, end_time, is_all_day, label, colour, sort_order, is_work, is_active';

/* -------------------------------------------------------------------------
 * Shift definitions
 * ---------------------------------------------------------------------- */

/**
 * All shift types, ordered for display.
 *
 * Returns `rows: null` when the read failed, which tells the caller to fall back
 * to the built-in list instead of showing an empty picker.
 */
export async function fetchDefinitions() {
    if (!supabase) return { rows: null, error: null };

    const { data, error } = await supabase
        .from('shift_definitions')
        .select(DEFINITION_COLUMNS)
        .order('sort_order', { ascending: true });

    return { rows: error ? null : data ?? [], error };
}

export async function insertDefinition(row) {
    const { error } = await supabase.from('shift_definitions').insert(row);
    return { error };
}

export async function updateDefinition(shiftName, patch) {
    const { error } = await supabase.from('shift_definitions').update(patch).eq('shift_name', shiftName);
    return { error };
}

export async function removeDefinition(shiftName) {
    const { error } = await supabase.from('shift_definitions').delete().eq('shift_name', shiftName);
    return { error };
}

/** How many calendar days use a shift, so a delete can't silently orphan them. */
export async function countOverridesUsing(shiftName) {
    const { count, error } = await supabase
        .from('shift_overrides')
        .select('shift_date', { count: 'exact', head: true })
        .eq('shift_name', shiftName);

    return { count: count ?? 0, error };
}

/* -------------------------------------------------------------------------
 * Calendar data
 * ---------------------------------------------------------------------- */

/** Whether the month has been pushed to iCloud. No row is a normal result. */
export async function fetchMonthSynced(year, month) {
    if (!supabase) return { synced: false, error: null };

    const { data, error } = await supabase
        .from('sync_history')
        .select('year, month')
        .eq('year', year)
        .eq('month', month)
        .maybeSingle();

    return { synced: Boolean(data) && !error, error };
}

/** Every override inside the given month. */
export async function fetchOverrides(year, month) {
    if (!supabase) return { rows: [], error: null };

    const monthKey = String(month + 1).padStart(2, '0');
    const first = `${year}-${monthKey}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const last = `${year}-${monthKey}-${String(lastDay).padStart(2, '0')}`;

    const { data, error } = await supabase
        .from('shift_overrides')
        .select('*')
        .gte('shift_date', first)
        .lte('shift_date', last);

    return { rows: error ? [] : data ?? [], error };
}

/* -------------------------------------------------------------------------
 * Writing overrides
 * ---------------------------------------------------------------------- */

/**
 * Saves a preset shift.
 *
 * The custom columns are cleared explicitly so a day that used to be a custom
 * shift can never keep stale times behind a preset.
 */
export async function saveOverride(dateKey, shiftName) {
    return supabase
        .from('shift_overrides')
        .upsert(
            {
                shift_date: dateKey,
                shift_name: shiftName,
                custom_start_time: null,
                custom_end_time: null,
                is_overtime: false,
            },
            { onConflict: 'shift_date' },
        )
        .select()
        .maybeSingle();
}

/** Saves a one-off shift with its own times. */
export async function saveCustomOverride(dateKey, shiftName, start, end, isOvertime) {
    return supabase
        .from('shift_overrides')
        .upsert(
            {
                shift_date: dateKey,
                shift_name: shiftName,
                custom_start_time: start,
                custom_end_time: end,
                is_overtime: isOvertime,
            },
            { onConflict: 'shift_date' },
        )
        .select()
        .maybeSingle();
}

/** Drops the override so the day falls back to the generated roster. */
export async function deleteOverride(dateKey) {
    const { error } = await supabase.from('shift_overrides').delete().eq('shift_date', dateKey);
    return { error };
}

/* -------------------------------------------------------------------------
 * iCloud
 * ---------------------------------------------------------------------- */

/**
 * Pushes a month to iCloud.
 *
 * CONTRACT - deliberately unchanged: the function name, the `{ year, month }`
 * payload and the 0-indexed month must stay exactly as they are. `sync_history`
 * is unique on (year, month) rather than on its id, hence the explicit
 * `onConflict`.
 *
 * Throws on failure so the caller can report it in one place.
 */
export async function syncToIcloud(year, month) {
    const { error: invokeError } = await supabase.functions.invoke('sync-to-icloud', {
        body: { year, month },
    });
    if (invokeError) throw invokeError;

    const { error: historyError } = await supabase
        .from('sync_history')
        .upsert({ year, month, last_synced_at: new Date().toISOString() }, { onConflict: 'year,month' });
    if (historyError) throw historyError;
}

