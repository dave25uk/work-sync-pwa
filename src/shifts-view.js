/**
 * The Shifts screen: add, edit, retire and delete shift types.
 *
 * Pure like the calendar view - it returns HTML, app.js handles the events.
 */

import {
    MAX_LABEL_LENGTH,
    SHIFT_COLOUR_KEYS,
    colourFor,
    displayLabel,
    formatTime,
    isPatternShift,
    orderedDefinitions,
} from './shifts.js';
import { esc, ICONS, sheetShell } from './ui.js';

const TIME_FIELD =
    'w-full rounded-xl border px-3 py-2 text-[13px] font-medium tabular text-slate-800 shadow-sm transition focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/** '06:30–13:30', or '' when the shift has no fixed times. */
function timesOf(definition) {
    const start = formatTime(definition.start_time);
    const end = formatTime(definition.end_time);
    return start && end ? `${start}–${end}` : '';
}

function badge(text, tone = 'slate') {
    const tones = {
        slate: 'bg-slate-100 text-slate-500',
        amber: 'bg-amber-100 text-amber-700',
        blue: 'bg-blue-50 text-blue-600',
    };
    return `<span class="rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${tones[tone] ?? tones.slate}">${esc(text)}</span>`;
}

function renderRow(definition, reordering) {
    const times = timesOf(definition);
    const chips = [
        isPatternShift(definition.name) ? badge('In roster', 'blue') : '',
        definition.is_active ? '' : badge('Retired', 'amber'),
    ].join('');

    // The handle only exists while the list is unlocked: a permanent grip reads as
    // decoration and steals width from the shift name.
    const handle = reordering
        ? `<button type="button" data-drag-handle data-name="${esc(definition.name)}"
                aria-label="Reorder ${esc(definition.name)}. Use the arrow keys to move it."
                class="grid h-10 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-slate-300 transition hover:bg-slate-100 hover:text-slate-500 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">${ICONS.grip}</button>`
        : '';

    return `
        <li data-shift-row data-name="${esc(definition.name)}"
            class="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-card ${reordering ? 'select-none' : ''}">
            ${handle}
            <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[12px] font-bold uppercase ring-1 ring-inset ${colourFor(definition.colour).chip}">${esc(displayLabel(definition))}</span>

            <div class="min-w-0 flex-1">
                <p class="truncate text-[13px] font-semibold text-slate-900">${esc(definition.name)}</p>
                <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-medium text-slate-400">
                    ${times ? `<span class="tabular">${esc(times)}</span><span aria-hidden="true">&middot;</span>` : ''}
                    <span>${definition.is_work ? 'Work day' : 'Not a work day'}</span>
                    ${chips}
                </p>
            </div>

            <button type="button" data-action="edit-shift" data-name="${esc(definition.name)}" aria-label="Edit ${esc(definition.name)}"
                class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">${ICONS.pencil}</button>
        </li>`;
}

/** The lock that arms drag-to-reorder, and explains itself while it is open. */
function reorderControls(reordering) {
    const label = reordering ? 'Lock the shift order' : 'Unlock the shift order';

    return `
        <button type="button" data-action="toggle-reorder" aria-pressed="${reordering}" aria-label="${label}" title="${label}"
            class="grid h-9 w-9 shrink-0 place-items-center rounded-full shadow-card ring-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-95 ${
                reordering
                    ? 'bg-blue-600 text-white ring-blue-600'
                    : 'bg-white text-slate-500 ring-slate-200/80 hover:text-slate-900'
            }">${reordering ? ICONS.unlock : ICONS.lock}</button>`;
}

/** The Shifts screen. */
export function renderShifts(state) {
    const definitions = orderedDefinitions(state.definitions);
    const reordering = Boolean(state.reorderMode);

    let banner = '';
    if (!state.isConfigured) {
        banner = `
            <div class="mb-3 rounded-2xl border border-rose-200 bg-rose-50 p-3">
                <p class="text-[12px] font-semibold text-rose-900">Supabase is not configured</p>
                <p class="mt-0.5 text-[11px] leading-relaxed text-rose-700">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file, then rebuild. Shifts shown here come from the built-in list.</p>
            </div>`;
    } else if (state.definitionsError) {
        banner = `
            <div class="mb-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                <p class="text-[12px] font-semibold text-amber-900">Could not load your shifts</p>
                <p class="mt-0.5 text-[11px] leading-relaxed text-amber-700">Showing the built-in list until this loads. ${esc(state.definitionsError.message ?? '')}</p>
            </div>`;
    }

    const rows = definitions.length
        ? definitions.map((definition) => renderRow(definition, reordering)).join('')
        : `<li class="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-[12px] font-medium text-slate-400">No shifts yet. Add your first one below.</li>`;

    // Unlocked, the list becomes a list of positions, so say what moving one does
    // to the rest of the app - the legend order is the whole point of this.
    const hint = reordering
        ? `<div class="mb-3 flex items-start gap-2 rounded-xl bg-blue-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-blue-700">
                <span class="mt-0.5 shrink-0">${ICONS.gripSm}</span>
                <span>Drag a shift by its handle, or use the arrow keys, to set the order. This is also the order of the shift times legend under the calendar.</span>
            </div>`
        : '';

    return `
        <section class="animate-fade-in">
            <div class="mb-4 flex items-center gap-2.5">
                <a href="#/" aria-label="Back to the calendar"
                    class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-slate-500 shadow-card ring-1 ring-slate-200/80 transition hover:text-slate-900 active:scale-95">${ICONS.arrowLeft}</a>
                <div class="min-w-0 flex-1">
                    <h2 class="text-[21px] font-semibold tracking-tight text-slate-900">Shift types</h2>
                    <p class="truncate text-[11px] font-medium text-slate-400">${reordering ? 'Reorder the list, then lock it again.' : 'Add, edit and retire the shifts you can pick.'}</p>
                </div>
                ${reorderControls(reordering)}
            </div>

            ${banner}
            ${hint}

            <ul class="space-y-2">${rows}</ul>

            <button type="button" data-action="add-shift"
                class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 bg-white/60 py-3.5 text-[13px] font-semibold text-slate-500 transition hover:border-blue-400 hover:bg-white hover:text-blue-600 active:scale-[0.99]">
                ${ICONS.plus}<span>Add shift</span>
            </button>

            <p class="mt-5 px-1 text-[11px] leading-relaxed text-slate-400">
                Shift names are matched by the iCloud sync and used by existing calendar entries, so a name cannot be changed once saved.
                To rename a shift, add the new one and retire the old one here.
            </p>
        </section>`;
}

/* -------------------------------------------------------------------------
 * Add / edit sheet
 * ---------------------------------------------------------------------- */

function fieldError(errors, key) {
    if (!errors || !errors[key]) return '';
    return `<p class="mt-1 text-[11px] font-medium text-rose-600">${esc(errors[key])}</p>`;
}

function borderFor(errors, key) {
    return errors && errors[key] ? 'border-rose-300 focus:ring-rose-500/20' : 'border-slate-200 focus:border-blue-500';
}

/** iOS-style on/off switch driven by a real checkbox. */
function toggleField({ name, label, checked }) {
    return `
        <label class="mt-2.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-inset ring-slate-200/70">
            <span class="text-[12px] font-medium text-slate-700">${esc(label)}</span>
            <input type="checkbox" data-field="${name}" class="peer sr-only" ${checked ? 'checked' : ''}>
            <span class="relative h-6 w-10 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition after:content-[''] peer-checked:after:translate-x-4"></span>
        </label>`;
}

/**
 * The add/edit form.
 *
 * `draft` carries whatever the user has typed, so a validation failure can
 * re-render the sheet without losing their input.
 */
export function renderShiftFormSheet({ mode, draft, errors }) {
    const isEdit = mode === 'edit';
    const errorCount = errors ? Object.keys(errors).length : 0;

    const summary = errorCount
        ? `<p class="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">Please check the highlighted ${errorCount === 1 ? 'field' : 'fields'}.</p>`
        : '';

    const nameHint = isEdit
        ? `<p class="mt-1 text-[11px] leading-relaxed text-slate-400">Names are matched by the iCloud sync, so they cannot be changed here.</p>`
        : `<p class="mt-1 text-[11px] leading-relaxed text-slate-400">Saved exactly as typed, e.g. <span class="font-medium text-slate-500">Dave Work (N)</span>.</p>`;

    const swatches = SHIFT_COLOUR_KEYS.map((key) => {
        const selected = key === draft.colour;
        return `
            <button type="button" data-action="pick-colour" data-colour="${key}" aria-label="${key}" aria-pressed="${selected}"
                class="h-8 w-8 rounded-full ring-offset-2 transition active:scale-90 ${colourFor(key).dot} ${selected ? 'ring-2 ring-slate-900' : 'ring-1 ring-slate-200 hover:ring-slate-300'}"></button>`;
    }).join('');

    const body = `
        <form data-form="shift" novalidate class="px-5 pb-6 pt-1">
            <div class="flex items-start justify-between gap-3">
                <div>
                    <h3 id="shiftFormTitle" class="text-[17px] font-semibold tracking-tight text-slate-900">${isEdit ? 'Edit shift' : 'New shift'}</h3>
                    <p class="mt-0.5 text-[11px] font-medium text-slate-400">${isEdit ? 'Changes apply everywhere this shift is used.' : 'It appears in the picker straight away.'}</p>
                </div>
                <button type="button" data-action="close-sheet" aria-label="Close" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">${ICONS.close}</button>
            </div>

            <div class="mt-4">${summary}</div>

            <label class="block">
                <span class="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Name</span>
                <input type="text" data-field="name" data-autofocus value="${esc(draft.name)}" maxlength="64" ${isEdit ? 'disabled' : ''}
                    class="w-full rounded-xl border px-3 py-2 text-[13px] font-medium text-slate-800 shadow-sm transition focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 ${borderFor(errors, 'name')}">
                ${fieldError(errors, 'name')}${nameHint}
            </label>

            <div class="mt-3">
                <span class="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Calendar label</span>
                <div class="flex items-center gap-2">
                    <input type="text" data-field="label" value="${esc(draft.label)}" maxlength="${MAX_LABEL_LENGTH}" placeholder="M"
                        class="w-full flex-1 rounded-xl border px-3 py-2 text-[13px] font-medium text-slate-800 shadow-sm transition focus:outline-none focus:ring-2 ${borderFor(errors, 'label')}">
                    <span data-label-preview
                        class="grid h-[38px] w-12 shrink-0 place-items-center rounded-xl text-[12px] font-bold uppercase ring-1 ring-inset ${colourFor(draft.colour).chip}">${esc(draft.label || '–')}</span>
                </div>
                ${fieldError(errors, 'label')}
                <p class="mt-1 text-[11px] text-slate-400">Two characters work best in the grid.</p>
            </div>

            <div class="mt-3">
                <span class="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Colour</span>
                <div class="flex flex-wrap gap-2">${swatches}</div>
            </div>

            <div class="mt-3 grid grid-cols-2 gap-2">
                <label class="block">
                    <span class="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Starts</span>
                    <input type="time" data-field="start_time" value="${esc(draft.start_time ?? '')}"
                        class="${TIME_FIELD} ${borderFor(errors, 'start_time')}">
                    ${fieldError(errors, 'start_time')}
                </label>
                <label class="block">
                    <span class="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Ends</span>
                    <input type="time" data-field="end_time" value="${esc(draft.end_time ?? '')}"
                        class="${TIME_FIELD} ${borderFor(errors, 'end_time')}">
                    ${fieldError(errors, 'end_time')}
                </label>
            </div>
            <p class="mt-1 text-[11px] text-slate-400">Leave both blank for an all-day shift, like Annual Leave.</p>

            ${toggleField({ name: 'is_work', label: 'Counts as a work day', checked: draft.is_work })}
            ${isEdit ? toggleField({ name: 'is_active', label: 'Show in the shift picker', checked: draft.is_active }) : ''}

            <div class="mt-4 flex gap-2">
                <button type="button" data-action="close-sheet"
                    class="flex-1 rounded-xl bg-slate-100 py-2.5 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-200 active:scale-[0.99]">Cancel</button>
                <button type="submit"
                    class="flex-[1.5] rounded-xl bg-blue-600 py-2.5 text-[13px] font-semibold text-white shadow-sm shadow-blue-600/25 transition hover:bg-blue-700 active:scale-[0.99]">${isEdit ? 'Save changes' : 'Add shift'}</button>
            </div>

            ${isEdit ? `<button type="button" data-action="request-delete" data-name="${esc(draft.name)}" class="mt-2 w-full rounded-xl py-2.5 text-[13px] font-semibold text-rose-600 transition hover:bg-rose-50">Delete this shift</button>` : ''}
        </form>`;

    return sheetShell({ titleId: 'shiftFormTitle', body });
}

/* -------------------------------------------------------------------------
 * Confirmation sheet
 * ---------------------------------------------------------------------- */

/**
 * A single-question sheet, used instead of window.confirm() so the app keeps its
 * styling (and stays usable when the browser blocks modal dialogs).
 *
 * `message` is trusted HTML so callers can bold the shift name.
 */
export function renderConfirmSheet({ title, message, confirmLabel, action, name }) {
    const body = `
        <div class="px-5 pb-6 pt-1">
            <h3 id="confirmTitle" class="text-[17px] font-semibold tracking-tight text-slate-900">${esc(title)}</h3>
            <p class="mt-1.5 text-[12px] leading-relaxed text-slate-500">${message}</p>
            <div class="mt-4 flex gap-2">
                <button type="button" data-action="close-sheet"
                    class="flex-1 rounded-xl bg-slate-100 py-2.5 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-200 active:scale-[0.99]">Cancel</button>
                <button type="button" data-action="${esc(action)}" data-name="${esc(name ?? '')}"
                    class="flex-1 rounded-xl bg-rose-600 py-2.5 text-[13px] font-semibold text-white shadow-sm shadow-rose-600/25 transition hover:bg-rose-700 active:scale-[0.99]">${esc(confirmLabel)}</button>
            </div>
        </div>`;

    return sheetShell({ titleId: 'confirmTitle', body });
}


