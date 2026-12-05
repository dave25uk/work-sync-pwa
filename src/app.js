import { createClient } from '@supabase/supabase-js';

import {
    CUSTOM_SHIFT,
    SHIFTS,
    formatShiftDisplay,
    formatTimeRange,
    getPatternShift,
    isWorkShift,
    showsCustomTimes,
    toDateKey,
} from './shifts.js';

/* -------------------------------------------------------------------------
 * Supabase client
 * ---------------------------------------------------------------------- */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const supabase = isConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

/* -------------------------------------------------------------------------
 * State
 * ---------------------------------------------------------------------- */

/** First day of the month currently on screen. */
let currentViewDate = new Date();
currentViewDate.setDate(1);

/** Incremented on every render so stale responses can be discarded. */
let renderToken = 0;

/** Whether the visible month has been synced to iCloud. */
let monthSynced = false;

/** dateKey ('YYYY-MM-DD') -> shift_overrides row */
const overrides = new Map();

/** The day (as a dateKey) the last render drew its "today" highlight for. */
let renderedToday = '';

/* -------------------------------------------------------------------------
 * Elements
 * ---------------------------------------------------------------------- */

const calendarEl = document.getElementById('calendar');
const monthLabel = document.getElementById('currentMonthLabel');
const syncBtn = document.getElementById('fetchBtn');
const appErrorEl = document.getElementById('appError');
const toastEl = document.getElementById('toast');
const pickerEl = document.getElementById('shiftPicker');
const pickerSheetEl = document.getElementById('shiftPickerSheet');
const optionsGrid = document.getElementById('optionsGrid');
const selectedDateLabel = document.getElementById('selectedDateLabel');
const closePickerBtn = document.getElementById('closePickerBtn');

/* -------------------------------------------------------------------------
 * Small UI helpers (toast instead of blocking alert())
 * ---------------------------------------------------------------------- */

const TOAST_COLOURS = {
    info: 'bg-slate-900',
    success: 'bg-emerald-600',
    error: 'bg-red-600',
};

let toastTimer = null;

function showToast(message, variant = 'info') {
    if (!toastEl) return;

    window.clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.className = `fixed left-1/2 -translate-x-1/2 bottom-6 z-30 max-w-[90%] px-4 py-3 rounded-xl text-sm font-bold text-white shadow-xl transition-opacity duration-200 ${TOAST_COLOURS[variant] ?? TOAST_COLOURS.info}`;

    toastTimer = window.setTimeout(() => {
        toastEl.classList.add('opacity-0');
        window.setTimeout(() => toastEl.classList.add('hidden'), 200);
    }, 2800);
}

/** Log the full error for debugging, show a short message to the user. */
function reportError(message, error) {
    console.error(message, error);
    showToast(`${message}. Please try again.`, 'error');
}

function todayKey() {
    const now = new Date();
    return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function monthName(year, monthIndex) {
    return new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(year, monthIndex, 1));
}

/** Index of the 1st of the month in a Monday-first week (0 = Mon ... 6 = Sun). */
function firstWeekdayIndex(year, month) {
    const jsDay = new Date(year, month, 1).getDay(); // 0 = Sunday
    return jsDay === 0 ? 6 : jsDay - 1;
}

/* -------------------------------------------------------------------------
 * Data access
 * ---------------------------------------------------------------------- */

/**
 * Reads the "this month has been synced" flag.
 * `maybeSingle()` because zero rows is a normal, expected result.
 */
async function fetchMonthSynced(year, month, token) {
    if (!supabase) return false;

    const { data, error } = await supabase
        .from('sync_history')
        .select('year, month')
        .eq('year', year)
        .eq('month', month)
        .maybeSingle();

    if (error) {
        if (token === renderToken) reportError('Could not load the sync status', error);
        return false;
    }

    return Boolean(data);
}

/** All overrides that fall inside the given month. */
async function fetchOverrides(year, month, token) {
    if (!supabase) return [];

    const first = toDateKey(year, month, 1);
    const last = toDateKey(year, month, new Date(year, month + 1, 0).getDate());

    const { data, error } = await supabase
        .from('shift_overrides')
        .select('*')
        .gte('shift_date', first)
        .lte('shift_date', last);

    if (error) {
        if (token === renderToken) reportError("Could not load this month's shifts", error);
        return [];
    }

    return data ?? [];
}

/* -------------------------------------------------------------------------
 * Rendering
 * ---------------------------------------------------------------------- */

/**
 * Fetches the month's data and draws the grid.
 *
 * Both queries run in parallel and the whole render is guarded by a token, so
 * quickly swiping between months can never paint one month's data into another.
 */
async function renderMonth() {
    const token = ++renderToken;
    const year = currentViewDate.getFullYear();
    const month = currentViewDate.getMonth();

    monthLabel.textContent = new Intl.DateTimeFormat('en-GB', {
        month: 'long',
        year: 'numeric',
    }).format(currentViewDate);

    const [synced, rows] = await Promise.all([
        fetchMonthSynced(year, month, token),
        fetchOverrides(year, month, token),
    ]);

    if (token !== renderToken) return; // a newer render won

    monthSynced = synced;
    overrides.clear();
    rows.forEach((row) => overrides.set(row.shift_date, row));

    buildGrid(year, month);
}

function buildGrid(year, month) {
    const startingPoint = firstWeekdayIndex(year, month);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = todayKey();

    renderedToday = today;
    calendarEl.innerHTML = '';

    // Empty slots so day 1 lands on the right weekday
    for (let i = 0; i < startingPoint; i += 1) {
        calendarEl.appendChild(document.createElement('div'));
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
        const dateKey = toDateKey(year, month, day);
        const dayOfWeek = (day - 1 + startingPoint) % 7;
        const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;

        let dateClass = 'text-slate-400 font-semibold';
        if (dateKey === today) dateClass = 'text-blue-600 font-bold';
        else if (isWeekend) dateClass = 'text-slate-900 font-black';

        const card = document.createElement('button');
        card.type = 'button';
        card.className = [
            'day-card', 'border', 'rounded-xl', 'p-1.5', 'min-h-[85px]',
            'flex', 'flex-col', 'justify-between', 'cursor-pointer', 'text-left',
            'shadow-sm', 'transition-all', 'duration-200',
        ].join(' ');
        if (dateKey === today) card.classList.add('today-card');

        card.innerHTML = `
            <span class="text-[10px] ${dateClass} tracking-wide">${day}</span>
            <span id="shift-display-${dateKey}" class="text-[15px] font-black text-center uppercase"></span>
            <span id="shift-times-${dateKey}" class="hidden text-[9px] font-bold text-center text-orange-500"></span>
        `;

        card.addEventListener('click', () => openPicker(year, month, day));

        calendarEl.appendChild(card);
        paintCard(dateKey);
    }
}

/** Repaints a single day card from the pattern + any override. */
function paintCard(dateKey) {
    const mainEl = document.getElementById(`shift-display-${dateKey}`);
    const timesEl = document.getElementById(`shift-times-${dateKey}`);
    const card = mainEl?.closest('.day-card');
    if (!mainEl || !timesEl || !card) return;

    const override = overrides.get(dateKey);
    const shift = override ? override.shift_name : getPatternShift(dateKey);
    const display = formatShiftDisplay(shift);
    const times = showsCustomTimes(shift) ? formatTimeRange(override) : '';

    mainEl.textContent = display;
    mainEl.classList.remove('opacity-30', 'opacity-100', 'text-slate-400', 'text-blue-600', 'text-orange-500');
    if (override) {
        mainEl.classList.add('opacity-100', isWorkShift(shift) ? 'text-orange-500' : 'text-slate-400');
    } else if (monthSynced) {
        mainEl.classList.add('opacity-100', 'text-blue-600');
    } else {
        mainEl.classList.add('opacity-30', 'text-slate-400');
    }

    const work = isWorkShift(shift);
    card.classList.remove('bg-amber-50/70', 'bg-white', 'border-amber-100', 'border-slate-200');
    card.classList.add(work ? 'bg-amber-50/70' : 'bg-white', work ? 'border-amber-100' : 'border-slate-200');

    timesEl.textContent = times;
    timesEl.classList.toggle('hidden', !times);

    const day = Number(dateKey.slice(8, 10));
    const monthIndex = Number(dateKey.slice(5, 7)) - 1;
    const shiftLabel = display === '-' ? 'no shift' : `${display}${times ? `, ${times}` : ''}`;
    card.setAttribute('aria-label', `${day} ${monthName(Number(dateKey.slice(0, 4)), monthIndex)}, ${shiftLabel}`);
}

/* -------------------------------------------------------------------------
 * Writing overrides
 * ---------------------------------------------------------------------- */

const NOT_CONFIGURED = 'Supabase is not configured, so changes cannot be saved.';

/**
 * Saves a preset shift.
 *
 * `custom_start_time`/`custom_end_time`/`is_overtime` are reset explicitly so a
 * day that used to be a custom shift never keeps stale times behind a preset.
 */
async function saveOverride(dateKey, shiftName) {
    if (!supabase) {
        showToast(NOT_CONFIGURED, 'error');
        return false;
    }

    const { data, error } = await supabase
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

    if (error) {
        reportError('Could not save that shift', error);
        return false;
    }

    overrides.set(dateKey, data ?? { shift_date: dateKey, shift_name: shiftName });
    paintCard(dateKey);
    showToast('Shift saved', 'success');
    return true;
}

async function saveCustomShift(dateKey, start, end, isOvertime) {
    if (!supabase) {
        showToast(NOT_CONFIGURED, 'error');
        return false;
    }

    // These two names are read by the sync-to-icloud function - do not change.
    const shiftName = isOvertime ? CUSTOM_SHIFT.overtime : CUSTOM_SHIFT.day;

    const { data, error } = await supabase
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

    if (error) {
        reportError('Could not save that shift', error);
        return false;
    }

    overrides.set(
        dateKey,
        data ?? { shift_date: dateKey, shift_name: shiftName, custom_start_time: start, custom_end_time: end },
    );
    paintCard(dateKey);
    showToast(isOvertime ? 'Overtime saved' : 'Custom shift saved', 'success');
    return true;
}

/** Drops the override so the day falls back to the generated rota. */
async function resetOverride(dateKey) {
    if (!supabase) {
        showToast(NOT_CONFIGURED, 'error');
        return false;
    }

    const { error } = await supabase.from('shift_overrides').delete().eq('shift_date', dateKey);

    if (error) {
        reportError('Could not reset that shift', error);
        return false;
    }

    overrides.delete(dateKey);
    paintCard(dateKey);
    showToast('Reset to the rota', 'success');
    return true;
}

/* -------------------------------------------------------------------------
 * Shift picker (bottom sheet)
 * ---------------------------------------------------------------------- */

let lastFocused = null;

function openPicker(year, month, day) {
    const dateKey = toDateKey(year, month, day);
    selectedDateLabel.textContent = `Shift for ${day}/${month + 1}/${year}`;
    optionsGrid.innerHTML = '';

    SHIFTS.forEach((shift) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bg-slate-50 border border-slate-100 py-4 px-2 rounded-xl text-xs font-bold text-slate-700 active:bg-blue-600 active:text-white transition-all';
        btn.textContent = shift;
        btn.addEventListener('click', async () => {
            if (await saveOverride(dateKey, shift)) closePicker();
        });
        optionsGrid.appendChild(btn);
    });

    const custom = document.createElement('div');
    custom.className = 'col-span-2 mt-4 p-4 bg-slate-100 rounded-xl flex flex-col gap-3';
    custom.innerHTML = `
        <span class="text-xs font-bold text-slate-500 uppercase">Custom shift</span>
        <div class="flex gap-2">
            <input type="time" id="customStart" aria-label="Start time" class="flex-1 p-2 rounded-lg border-none text-sm">
            <input type="time" id="customEnd" aria-label="End time" class="flex-1 p-2 rounded-lg border-none text-sm">
        </div>
        <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" id="isOvertime" class="rounded text-blue-600">
            <span class="text-xs font-bold text-slate-700">Mark as overtime</span>
        </label>
        <button id="saveCustomBtn" type="button" class="bg-blue-600 text-white py-3 rounded-lg font-bold text-sm">Save custom shift</button>
    `;
    optionsGrid.appendChild(custom);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'col-span-2 py-3 rounded-xl text-xs font-bold text-red-600 bg-red-50 border border-red-100 active:bg-red-600 active:text-white transition-all';
    resetBtn.textContent = 'Reset to rota';
    resetBtn.addEventListener('click', async () => {
        if (await resetOverride(dateKey)) closePicker();
    });
    optionsGrid.appendChild(resetBtn);

    document.getElementById('saveCustomBtn').addEventListener('click', async () => {
        const start = document.getElementById('customStart').value;
        const end = document.getElementById('customEnd').value;
        const isOvertime = document.getElementById('isOvertime').checked;

        if (!start || !end) {
            showToast('Set both a start and an end time.', 'error');
            return;
        }

        if (await saveCustomShift(dateKey, start, end, isOvertime)) closePicker();
    });

    lastFocused = document.activeElement;
    pickerEl.classList.remove('hidden');
    pickerEl.classList.add('flex');
    document.addEventListener('keydown', onPickerKeydown);
    optionsGrid.querySelector('button')?.focus();
}

function closePicker() {
    pickerEl.classList.add('hidden');
    pickerEl.classList.remove('flex');
    document.removeEventListener('keydown', onPickerKeydown);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    lastFocused = null;
}

/** Escape to close, Tab kept inside the dialog. */
function onPickerKeydown(event) {
    if (event.key === 'Escape') {
        event.preventDefault();
        closePicker();
        return;
    }

    if (event.key !== 'Tab') return;

    const focusable = pickerSheetEl.querySelectorAll(
        'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

pickerEl.addEventListener('click', (event) => {
    if (event.target === pickerEl) closePicker(); // tap the backdrop
});
closePickerBtn.addEventListener('click', closePicker);

/* -------------------------------------------------------------------------
 * Month navigation (buttons + swipe)
 * ---------------------------------------------------------------------- */

const SWIPE_THRESHOLD = 70;
let touchStartX = 0;

function showPreviousMonth() {
    currentViewDate.setMonth(currentViewDate.getMonth() - 1);
    renderMonth();
}

function showNextMonth() {
    currentViewDate.setMonth(currentViewDate.getMonth() + 1);
    renderMonth();
}

document.getElementById('prevMonth').addEventListener('click', showPreviousMonth);
document.getElementById('nextMonth').addEventListener('click', showNextMonth);

calendarEl.addEventListener(
    'touchstart',
    (event) => {
        touchStartX = event.changedTouches[0].screenX;
    },
    { passive: true },
);

calendarEl.addEventListener(
    'touchend',
    (event) => {
        const delta = event.changedTouches[0].screenX - touchStartX;
        if (Math.abs(delta) < SWIPE_THRESHOLD) return;

        if (delta < 0) showNextMonth();
        else showPreviousMonth();
    },
    { passive: true },
);

/* -------------------------------------------------------------------------
 * iCloud sync
 * ---------------------------------------------------------------------- */

function setSyncBusy(busy) {
    syncBtn.disabled = busy;
    syncBtn.textContent = busy ? 'Syncing…' : 'Sync iCloud';
}

syncBtn.addEventListener('click', async () => {
    if (!supabase) {
        showToast(NOT_CONFIGURED, 'error');
        return;
    }

    if (syncBtn.disabled) return; // ignore double taps

    const year = currentViewDate.getFullYear();
    const month = currentViewDate.getMonth(); // 0-indexed, as the function expects

    setSyncBusy(true);

    try {
        // iCloud integration. This contract is intentionally unchanged:
        // the function name, the { year, month } payload and the 0-indexed
        // month must stay exactly as they are.
        const { error: invokeError } = await supabase.functions.invoke('sync-to-icloud', {
            body: { year, month },
        });
        if (invokeError) throw invokeError;

        // sync_history is unique on (year, month), not on the id primary key,
        // so the conflict target has to be named explicitly.
        const { error: historyError } = await supabase
            .from('sync_history')
            .upsert({ year, month, last_synced_at: new Date().toISOString() }, { onConflict: 'year,month' });
        if (historyError) throw historyError;

        showToast('iCloud sync request sent', 'success');
        await renderMonth();
    } catch (error) {
        reportError('iCloud sync failed', error);
    } finally {
        setSyncBusy(false);
    }
});

/* -------------------------------------------------------------------------
 * Boot
 * ---------------------------------------------------------------------- */

if (!isConfigured) {
    appErrorEl?.classList.remove('hidden');
}

renderMonth();

// Re-render when the app is resumed on a new day so "today" stays correct.
document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (todayKey() !== renderedToday) renderMonth();
});

// Production only: registering the service worker in dev caches Vite's dev
// output and makes hot reload confusing.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker
            .register('/sw.js')
            .catch((error) => console.warn('Service worker registration failed', error));
    });
}




