/**
 * The calendar view.
 *
 * Pure: takes the current state and returns an HTML string. No DOM access, no
 * Supabase, no event listeners - app.js handles interactions by delegation. That
 * makes the whole month renderable in a unit test.
 */

import {
    colourFor,
    dayTimes,
    formatTime,
    getPatternShift,
    resolveDefinition,
    selectableDefinitions,
    shiftIsWork,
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

/** Legend labels read better as words than as the in-cell shorthand. */
function legendLabel(definition) {
    return definition.label === '-' ? 'Off' : definition.label;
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

function renderDayCell(day, year, month, state) {
    const dateKey = toDateKey(year, month, day);
    const override = state.overrides.get(dateKey);
    const shift = override ? override.shift_name : getPatternShift(dateKey);
    const definition = resolveDefinition(shift, state.definitions);

    const label = definition?.label ?? '';
    const times = dayTimes(shift, override, state.definitions);
    const isWork = shiftIsWork(shift, state.definitions);
    const palette = colourFor(definition?.colour);

    const date = new Date(year, month, day);
    const isToday = dateKey === state.today;
    const weekday = (day - 1 + firstWeekdayIndex(year, month)) % 7;
    const isWeekend = weekday >= 5;

    const surface = isWork ? 'border-amber-200/70 bg-amber-50/40' : 'border-slate-200/80 bg-white';
    const weekendWash = !isWork && isWeekend ? 'bg-slate-50/80' : '';
    const todayRing = isToday ? 'border-blue-500 ring-2 ring-blue-600/25' : '';

    const dateNumber = isToday
        ? `<span class="grid h-[19px] w-[19px] place-items-center rounded-full bg-blue-600 text-[10px] font-bold text-white tabular shadow-sm shadow-blue-600/30">${day}</span>`
        : `<span class="text-[11px] font-medium tabular ${isWeekend ? 'font-semibold text-slate-500' : 'text-slate-400'}">${day}</span>`;

    const shiftBlock = shift
        ? `<span class="mt-0.5 self-center rounded-md px-1.5 py-px text-[11px] font-bold uppercase leading-[15px] tracking-tight ring-1 ring-inset ${palette.chip}">${esc(label)}</span>`
        : `<span class="mt-0.5 self-center text-[13px] leading-[15px] text-slate-300">&ndash;</span>`;

    const timesBlock = times
        ? `<span class="self-center text-[9px] font-medium leading-none text-slate-400 tabular">${esc(times)}</span>`
        : '';

    const aria = [accessibleFormatter.format(date), shift ? label : 'no shift', times]
        .filter(Boolean)
        .join(', ');

    return `
        <button type="button" data-action="open-day" data-date="${dateKey}" aria-label="${esc(aria)}"
            class="group flex min-h-[74px] w-full flex-col rounded-2xl border p-1.5 text-left transition duration-150 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 active:scale-[0.97] ${surface} ${weekendWash} ${todayRing}">
            <span class="flex items-start justify-between gap-1">
                ${dateNumber}
                ${override ? `<span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" aria-hidden="true"></span>` : ''}
            </span>
            ${shiftBlock}
            ${timesBlock}
        </button>`;
}

function renderLegend(definitions) {
    const items = selectableDefinitions(definitions);
    if (!items.length) return '';

    const swatches = items
        .map(
            (definition) =>
                `<span class="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500"><span class="h-2 w-2 rounded-full ${colourFor(definition.colour).dot}"></span>${esc(legendLabel(definition))}</span>`,
        )
        .join('');

    return `<div class="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200/70 px-1 pt-3.5">${swatches}</div>`;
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

    const weekdays = WEEKDAY_SHORT.map(
        (name, index) =>
            `<div class="text-[10px] font-semibold uppercase tracking-wider ${index >= 5 ? 'text-slate-500' : 'text-slate-400'}">${name}</div>`,
    ).join('');

    const chevron =
        'grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-white hover:text-slate-900 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-95';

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

            <div class="mb-3 mt-1 flex h-6 items-center justify-between px-1 text-[11px] font-medium">
                ${syncStatusLine(state)}
                ${todayButton}
            </div>

            <div class="mb-1.5 grid grid-cols-7 gap-1.5 px-0.5 text-center" aria-hidden="true">${weekdays}</div>
            <div class="grid grid-cols-7 gap-1.5" role="group" aria-labelledby="currentMonthLabel">${blanks}${cells}</div>
            ${renderLegend(state.definitions)}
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
            <span class="grid h-7 min-w-[28px] shrink-0 place-items-center rounded-lg px-1 text-[11px] font-bold uppercase ring-1 ring-inset ${colourFor(definition.colour).chip}">${esc(definition.label)}</span>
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
    const patternLabel = patternShift ? patternDefinition.label : 'no shift';
    const patternTimes = patternShift ? dayTimes(patternShift, null, state.definitions) : '';

    const options = selectableDefinitions(state.definitions)
        .map((definition) => renderShiftOption(definition, definition.name === currentShift))
        .join('');

    const rotaLine = [
        `Rota: ${esc(patternLabel)}`,
        patternTimes ? esc(patternTimes) : '',
        override ? 'edited' : '',
    ].filter(Boolean).join(' &middot; ');

    const resetButton = override
        ? `<button type="button" data-action="reset-day" class="mt-3 w-full rounded-xl bg-white py-2.5 text-[13px] font-semibold text-rose-600 ring-1 ring-inset ring-rose-200 transition hover:bg-rose-50 active:scale-[0.99]">Reset to the rota</button>`
        : '';

    const startValue = esc(formatTime(override?.custom_start_time));
    const endValue = esc(formatTime(override?.custom_end_time));

    const header = `
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                    <h3 id="pickerTitle" class="text-[17px] font-semibold tracking-tight text-slate-900">${dayFormatter.format(date)}</h3>
                    <p class="mt-0.5 text-[11px] font-medium text-slate-400">${rotaLine}</p>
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



