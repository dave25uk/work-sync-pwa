/**
 * The calendar view.
 *
 * Pure: takes the current state and returns an HTML string. No DOM access, no
 * Supabase, no event listeners - app.js handles interactions by delegation. That
 * makes the whole month renderable in a unit test.
 */

import {
    colourFor,
    dayStartTime,
    dayTimes,
    displayLabel,
    formatTime,
    getPatternShift,
    resolveDefinition,
    selectableDefinitions,
    toDateKey,
} from './shifts.js';
import { esc, ICONS, sheetShell } from './ui.js';

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const monthFormatter = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dayFormatter = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const accessibleFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Index of the 1st of the month in a Monday-first week (0 = Mon ... 6 = Sun). */
export function firstWeekdayIndex(year, month) {
    const jsDay = new Date(year, month, 1).getDay(); // 0 = Sunday
    return jsDay === 0 ? 6 : jsDay - 1;
}

/** Local 'YYYY-MM-DD' for a Date, avoiding toISOString's UTC shift. */
export function localDateKey(date) {
    return toDateKey(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateFromKey(dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Date(year, month - 1, day);
}

/** '06:30–13:30', or '' when a shift has no fixed times. */
function definitionTimes(definition) {
    const start = formatTime(definition?.start_time);
    const end = formatTime(definition?.end_time);
    return start && end ? `${start}–${end}` : '';
}

/* -------------------------------------------------------------------------
 * Month view
 * ---------------------------------------------------------------------- */

function syncStatusLine(state) {
    if (!state.isConfigured) {
        return `<span class="inline-flex items-center gap-1.5 text-rose-500"><span class="h-1.5 w-1.5 rounded-full bg-rose-500"></span>Not connected</span>`;
    }

    if (state.monthSynced) {
        return `<span class="inline-flex items-center gap-1.5 text-emerald-600"><span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>Synced to iCloud</span>`;
    }

    return `<span class="inline-flex items-center gap-1.5 text-slate-400"><span class="h-1.5 w-1.5 rounded-full bg-slate-300"></span>Not synced yet</span>`;
}

/**
 * The key for the orange dot in the grid.
 *
 * Only shown when the month has a day that was actually changed away from the
 * roster: a key for something that is not on screen is just noise.
 */
function changedKeyLine(changedCount) {
    if (!changedCount) return '';

    return `<span class="inline-flex items-center gap-1.5 text-orange-600"><span class="h-1.5 w-1.5 rounded-full bg-orange-500"></span>Changed from roster</span>`;
}

/**
 * True when a day no longer matches the roster.
 *
 * An override that repeats what the roster already says is not a change - picking
 * the shift a day was already on leaves the grid identical - so those days stay
 * unmarked instead of claiming an edit that changed nothing. Custom shifts are
 * stored under their own names, which the roster never uses, so they always show.
 */
function differsFromRoster(override, dateKey) {
    if (!override) return false;
    return override.shift_name !== getPatternShift(dateKey);
}

function renderDayCell(day, year, month, state) {
    const dateKey = toDateKey(year, month, day);
    const override = state.overrides.get(dateKey);
    const shift = override ? override.shift_name : getPatternShift(dateKey);
    const changed = differsFromRoster(override, dateKey);
    const definition = resolveDefinition(shift, state.definitions);

    const label = displayLabel(definition);
    const times = dayTimes(shift, override, state.definitions);
    const startTime = dayStartTime(shift, override, state.definitions);
    const palette = colourFor(definition?.colour);

    const date = new Date(year, month, day);
    const isToday = dateKey === state.today;
    const weekday = (day - 1 + firstWeekdayIndex(year, month)) % 7;
    const isWeekend = weekday >= 5;

    // One flat white surface. An earlier version tinted every working day amber,
    // which meant the loudest ink marked the *majority* of the month; the coloured
    // chip says the same thing without shouting.
    const surface = isToday
        ? 'bg-white ring-2 ring-blue-600 shadow-card'
        : 'bg-white ring-1 ring-slate-200/80 hover:ring-slate-300';

    const dateNumber = isToday
        ? `<span class="grid h-[17px] min-w-[17px] place-items-center rounded-full bg-blue-600 px-1 text-[10px] font-bold leading-none text-white tabular">${day}</span>`
        : `<span class="text-[11px] font-semibold leading-none tabular ${isWeekend ? 'text-slate-600' : 'text-slate-500'}">${day}</span>`;

    // Orange, not grey: this marks a day that no longer matches the roster, and a
    // 4px grey tick on a white cell was invisible until you already knew it was
    // there. The key in the status row above the grid says what it means.
    const changedDot = changed
        ? '<span class="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" aria-hidden="true"></span>'
        : '';

    const shiftChip = shift
        ? `<span class="mt-1 block w-full truncate rounded-[5px] bg-clip-padding px-0.5 py-[2px] text-center text-[10px] font-bold uppercase leading-[1.15] tracking-tight ring-1 ring-inset ${palette.chip}">${esc(label)}</span>`
        : '';

    // Start time only - see dayStartTime(). mt-auto keeps the time on the floor of
    // the cell so rows line up whether or not a day has a shift.
    const startBlock = startTime
        ? `<span class="mt-auto block w-full whitespace-nowrap pt-1 text-center text-[10px] font-semibold leading-none text-slate-400 tabular">${esc(startTime)}</span>`
        : '';

    const aria = [accessibleFormatter.format(date), shift ? label : 'no shift', times, changed ? 'changed from roster' : '']
        .filter(Boolean)
        .join(', ');

    return `
        <button type="button" data-action="open-day" data-date="${dateKey}" aria-label="${esc(aria)}"
            class="group flex min-h-[62px] w-full flex-col rounded-xl p-1 text-left transition duration-150 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 active:scale-[0.97] ${surface}">
            <span class="flex items-center justify-between gap-1">
                ${dateNumber}
                ${changedDot}
            </span>
            ${shiftChip}
            ${startBlock}
        </button>`;
}

function renderLegend(definitions) {
    const items = selectableDefinitions(definitions);
    if (!items.length) return '';

    // Plain dots could not tell M, D1, D4 and M1 apart - they were all blue. A
    // mini chip carries the label itself, and adding the hours turns the legend
    // into a shift reference you can read without opening a single day.
    const rows = items
        .map((definition) => {
            const times = definitionTimes(definition);
            return `<span class="inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
                <span class="grid h-[17px] min-w-[19px] place-items-center rounded px-1 text-[9px] font-bold uppercase leading-none ring-1 ring-inset ${colourFor(definition.colour).chip}">${esc(displayLabel(definition))}</span>
                <span class="${times ? 'tabular' : 'text-slate-400'}">${times ? esc(times) : 'All day'}</span>
            </span>`;
        })
        .join('');

    return `
        <div class="mt-5 border-t border-slate-200/70 pt-3.5">
            <p class="mb-2 px-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Shift times</p>
            <div class="flex flex-wrap gap-x-3 gap-y-2 px-0.5">${rows}</div>
        </div>`;
}

/** The whole month screen. */
export function renderCalendar(state) {
    const year = state.viewDate.getFullYear();
    const month = state.viewDate.getMonth();
    const startingPoint = firstWeekdayIndex(year, month);
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const todayDate = dateFromKey(state.today);
    const onCurrentMonth = todayDate.getFullYear() === year && todayDate.getMonth() === month;

    const blanks = Array.from({ length: startingPoint }, () => '<div aria-hidden="true"></div>').join('');

    const cells = Array.from({ length: daysInMonth }, (_, index) =>
        renderDayCell(index + 1, year, month, state),
    ).join('');

    // Counted here, not per cell, because the key that explains the dots is drawn
    // once - and it should only appear when there is something to explain.
    const changedCount = [...state.overrides.entries()].filter(([dateKey, override]) =>
        differsFromRoster(override, dateKey),
    ).length;

    const weekdays = WEEKDAY_SHORT.map(
        (name, index) =>
            `<div class="text-[10px] font-semibold uppercase tracking-wider ${index >= 5 ? 'text-slate-500' : 'text-slate-400'}">${name}</div>`,
    ).join('');

    const chevron =
        'grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-95';

    const todayButton = onCurrentMonth
        ? '<span></span>'
        : '<button type="button" data-action="today" class="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-600 shadow-card ring-1 ring-blue-600/15 transition hover:bg-blue-50 active:scale-95">Today</button>';

    return `
        <section class="animate-fade-in" data-calendar>
            <div class="flex items-center justify-between gap-2">
                <button type="button" data-action="prev-month" aria-label="Previous month" class="${chevron}">${ICONS.chevronLeft}</button>
                <h2 id="currentMonthLabel" aria-live="polite" class="text-[22px] font-semibold tracking-tight text-slate-900">${monthFormatter.format(state.viewDate)}</h2>
                <button type="button" data-action="next-month" aria-label="Next month" class="${chevron}">${ICONS.chevronRight}</button>
            </div>

            <div class="mb-3 mt-1 flex h-6 items-center justify-between gap-2 px-1 text-[11px] font-medium">
                ${syncStatusLine(state)}
                <span class="flex items-center gap-2.5">
                    ${changedKeyLine(changedCount)}
                    ${todayButton}
                </span>
            </div>

            <div class="mb-1.5 grid grid-cols-7 gap-x-1 px-0.5 text-center" aria-hidden="true">${weekdays}</div>
            <div class="grid grid-cols-7 gap-x-1 gap-y-1.5" role="group" aria-labelledby="currentMonthLabel">${blanks}${cells}</div>
            ${renderLegend(state.definitions)}
            <p class="mt-4 text-center text-[11px] font-medium text-slate-400">Tap a day to change its shift.</p>
        </section>`;
}

/* -------------------------------------------------------------------------
 * Day sheet (shift picker)
 * ---------------------------------------------------------------------- */

function renderShiftOption(definition, isSelected) {
    const times = definitionTimes(definition);
    const selected = isSelected
        ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600/15'
        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50';

    return `
        <button type="button" data-action="pick-shift" data-shift="${esc(definition.name)}" aria-pressed="${isSelected}"
            class="flex items-center gap-2 rounded-xl border p-2 text-left transition active:scale-[0.98] ${selected}">
            <span class="grid h-7 min-w-[28px] shrink-0 place-items-center rounded-lg px-1 text-[11px] font-bold uppercase ring-1 ring-inset ${colourFor(definition.colour).chip}">${esc(displayLabel(definition))}</span>
            <span class="min-w-0 flex-1">
                <span class="block truncate text-[12px] font-semibold text-slate-800">${esc(definition.name)}</span>
                <span class="block text-[10px] font-medium text-slate-400">${times ? esc(times) : 'All day'}</span>
            </span>
        </button>`;
}

const TIME_FIELD_CLASS =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium tabular text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/** Bottom sheet for setting one day's shift. */
export function renderPickerSheet({ dateKey, state }) {
    const date = dateFromKey(dateKey);
    const override = state.overrides.get(dateKey);
    const patternShift = getPatternShift(dateKey);
    const currentShift = override ? override.shift_name : patternShift;

    const patternDefinition = resolveDefinition(patternShift, state.definitions);
    const patternLabel = displayLabel(patternDefinition) || 'no shift';
    const patternTimes = patternShift ? dayTimes(patternShift, null, state.definitions) : '';

    const options = selectableDefinitions(state.definitions)
        .map((definition) => renderShiftOption(definition, definition.name === currentShift))
        .join('');

    const rosterLine = [
        `Roster: ${esc(patternLabel)}`,
        patternTimes ? esc(patternTimes) : '',
        override ? 'edited' : '',
    ].filter(Boolean).join(' &middot; ');

    const resetButton = override
        ? `<button type="button" data-action="reset-day" class="mt-3 w-full rounded-xl bg-white py-2.5 text-[13px] font-semibold text-rose-600 ring-1 ring-inset ring-rose-200 transition hover:bg-rose-50 active:scale-[0.99]">Reset to the roster</button>`
        : '';

    const startValue = esc(formatTime(override?.custom_start_time));
    const endValue = esc(formatTime(override?.custom_end_time));

    const header = `
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                    <h3 id="pickerTitle" class="text-[17px] font-semibold tracking-tight text-slate-900">${dayFormatter.format(date)}</h3>
                    <p class="mt-0.5 text-[11px] font-medium text-slate-400">${rosterLine}</p>
                </div>
                <button type="button" data-action="close-sheet" aria-label="Close" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">${ICONS.close}</button>
            </div>

            <div class="mt-4 grid grid-cols-2 gap-2">${options}</div>`;

    const customBlock = `
            <div class="mt-4 rounded-2xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-200/70">
                <p class="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">One-off times</p>
                <div class="flex items-center gap-2">
                    <label class="sr-only" for="customStart">Start time</label>
                    <input id="customStart" type="time" value="${startValue}" class="${TIME_FIELD_CLASS}">
                    <span class="text-[11px] font-medium text-slate-400">to</span>
                    <label class="sr-only" for="customEnd">End time</label>
                    <input id="customEnd" type="time" value="${endValue}" class="${TIME_FIELD_CLASS}">
                </div>
                <label class="mt-2.5 flex items-center gap-2 text-[12px] font-medium text-slate-600">
                    <input type="checkbox" id="isOvertime" ${override?.is_overtime ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                    Mark as overtime
                </label>
                <button type="button" data-action="save-custom" class="mt-2.5 w-full rounded-xl bg-slate-900 py-2.5 text-[13px] font-semibold text-white transition hover:bg-slate-800 active:scale-[0.99]">Save one-off shift</button>
            </div>`;

    const footer = `
            ${resetButton}
            <button type="button" data-action="close-sheet" class="mt-2 w-full rounded-xl py-2.5 text-[13px] font-medium text-slate-500 transition hover:bg-slate-100">Cancel</button>`;

    return sheetShell({
        titleId: 'pickerTitle',
        body: `<div class="px-5 pb-6 pt-1">${header}${customBlock}${footer}</div>`,
    });
}



