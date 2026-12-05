/**
 * App controller: routing, state and event wiring.
 *
 * The views (calendar.js, shifts-view.js) only produce HTML; everything that
 * talks to the network or the DOM lives here.
 */

import { renderCalendar, renderPickerSheet } from './calendar.js';
import {
    CUSTOM_SHIFT,
    indexDefinitions,
    isPatternShift,
    moveDefinition,
    nextSortOrder,
    orderedDefinitions,
    sortOrderChanges,
    toDatabaseRow,
    toDateKey,
    validateDefinition,
} from './shifts.js';
import { renderConfirmSheet, renderShiftFormSheet, renderShifts } from './shifts-view.js';
import { closeSheet, esc, openSheet, reportError, showToast } from './ui.js';
import * as data from './data.js';

/* -------------------------------------------------------------------------
 * State
 * ---------------------------------------------------------------------- */

function firstOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
}

function todayKey() {
    const now = new Date();
    return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

const state = {
    /** First of the month on screen. */
    viewDate: firstOfMonth(new Date()),
    /** Today as 'YYYY-MM-DD', kept fresh across midnight resumes. */
    today: todayKey(),
    /** dateKey -> shift_overrides row */
    overrides: new Map(),
    /** name -> shift definition */
    definitions: indexDefinitions(null),
    definitionsError: null,
    monthSynced: false,
    isConfigured: data.isConfigured,
    /** True while the Shifts screen is unlocked for drag-to-reorder. */
    reorderMode: false,
};

/** Bumped on every month load so a slow response can never win a newer one. */
let loadToken = 0;

/** The day the open picker belongs to. */
let pickerDateKey = null;

/** Which mode the open shift sheet is showing. */
let shiftFormMode = 'create';

/* -------------------------------------------------------------------------
 * Elements
 * ---------------------------------------------------------------------- */

const viewEl = document.getElementById('view');
const sheetRoot = document.getElementById('sheetRoot');
const syncBtn = document.getElementById('fetchBtn');
const shiftsNavBtn = document.getElementById('shiftsNavBtn');
const appErrorEl = document.getElementById('appError');

/* -------------------------------------------------------------------------
 * Routing
 * ---------------------------------------------------------------------- */

function currentRoute() {
    const hash = window.location.hash.replace(/^#\/?/, '');
    return hash.startsWith('shifts') ? 'shifts' : 'calendar';
}

function render() {
    const route = currentRoute();

    // Leaving the Shifts screen locks the list again: an armed list should never
    // follow you somewhere else.
    if (route !== 'shifts') state.reorderMode = false;

    viewEl.innerHTML = route === 'shifts' ? renderShifts(state) : renderCalendar(state);

    // The sync button and the Shifts shortcut only make sense on the calendar.
    syncBtn?.classList.toggle('hidden', route !== 'calendar');
    shiftsNavBtn?.classList.toggle('hidden', route !== 'calendar');
}

/* -------------------------------------------------------------------------
 * Loading
 * ---------------------------------------------------------------------- */

/**
 * Fetches the visible month's overrides and sync flag in parallel.
 * The token guard makes fast month swiping safe: only the newest load paints.
 */
async function loadMonth() {
    const token = ++loadToken;
    const year = state.viewDate.getFullYear();
    const month = state.viewDate.getMonth();

    const [synced, overrides] = await Promise.all([
        data.fetchMonthSynced(year, month),
        data.fetchOverrides(year, month),
    ]);

    if (token !== loadToken) return;

    if (synced.error) reportError('Could not load the sync status', synced.error);
    if (overrides.error) reportError("Could not load this month's shifts", overrides.error);

    state.monthSynced = synced.synced;
    state.overrides = new Map(overrides.rows.map((row) => [row.shift_date, row]));
    render();
}

/** Reloads the shift types, falling back to the built-in list on failure. */
async function loadDefinitions() {
    const { rows, error } = await data.fetchDefinitions();

    state.definitionsError = error ?? null;
    state.definitions = indexDefinitions(rows);

    if (error) console.warn('Could not load shift definitions; using the built-in list.', error);

    render();
}

/* -------------------------------------------------------------------------
 * Month navigation
 * ---------------------------------------------------------------------- */

function shiftMonth(delta) {
    const { year, month } = { year: state.viewDate.getFullYear(), month: state.viewDate.getMonth() };
    state.viewDate = new Date(year, month + delta, 1);
    render();
    loadMonth();
}

function goToToday() {
    state.today = todayKey();
    state.viewDate = firstOfMonth(new Date());
    render();
    loadMonth();
}

/* -------------------------------------------------------------------------
 * Setting a day's shift
 * ---------------------------------------------------------------------- */

function openDay(dateKey) {
    pickerDateKey = dateKey;
    openSheet(renderPickerSheet({ dateKey, state }));
}

function requireConnection() {
    if (state.isConfigured) return true;
    showToast(data.NOT_CONFIGURED, 'error');
    return false;
}

/** Picks a defined shift for the day. */
async function applyPreset(dateKey, shiftName) {
    if (!requireConnection()) return;

    const { data: row, error } = await data.saveOverride(dateKey, shiftName);
    if (error) {
        reportError('Could not save that shift', error);
        return;
    }

    state.overrides.set(dateKey, row ?? { shift_date: dateKey, shift_name: shiftName });
    closeSheet();
    render();
    showToast('Shift saved', 'success');
}

/** Saves a one-off shift with its own times. */
async function applyCustomTimes(dateKey) {
    const start = document.getElementById('customStart')?.value ?? '';
    const end = document.getElementById('customEnd')?.value ?? '';
    const isOvertime = Boolean(document.getElementById('isOvertime')?.checked);

    if (!start || !end) {
        showToast('Set both a start and an end time.', 'error');
        return;
    }

    if (!requireConnection()) return;

    // Read by the sync-to-icloud function - do not change these two names.
    const shiftName = isOvertime ? CUSTOM_SHIFT.overtime : CUSTOM_SHIFT.day;

    const { data: row, error } = await data.saveCustomOverride(dateKey, shiftName, start, end, isOvertime);
    if (error) {
        reportError('Could not save that shift', error);
        return;
    }

    state.overrides.set(
        dateKey,
        row ?? { shift_date: dateKey, shift_name: shiftName, custom_start_time: start, custom_end_time: end },
    );
    closeSheet();
    render();
    showToast(isOvertime ? 'Overtime saved' : 'Custom shift saved', 'success');
}

/** Drops the override so the day falls back to the generated roster. */
async function resetDay(dateKey) {
    if (!requireConnection()) return;

    const { error } = await data.deleteOverride(dateKey);
    if (error) {
        reportError('Could not reset that shift', error);
        return;
    }

    state.overrides.delete(dateKey);
    closeSheet();
    render();
    showToast('Reset to the roster', 'success');
}

/* -------------------------------------------------------------------------
 * Shift types: add, edit, retire, delete
 * ---------------------------------------------------------------------- */

function defaultDraft() {
    return {
        name: '',
        label: '',
        colour: 'blue',
        start_time: null,
        end_time: null,
        is_work: true,
        is_active: true,
    };
}

function openShiftForm(mode, name) {
    shiftFormMode = mode;
    const definition = name ? state.definitions.get(name) : null;
    const draft = definition ? { ...definition } : defaultDraft();

    openSheet(renderShiftFormSheet({ mode, draft, errors: null }));
}

/** Reads the open form back into a plain object. */
function readShiftForm() {
    const field = (key) => document.querySelector(`[data-form="shift"] [data-field="${key}"]`);
    const selectedColour = document.querySelector('[data-action="pick-colour"][aria-pressed="true"]');

    return {
        name: field('name')?.value ?? '',
        label: field('label')?.value ?? '',
        colour: selectedColour?.dataset.colour ?? 'blue',
        start_time: field('start_time')?.value ?? '',
        end_time: field('end_time')?.value ?? '',
        is_work: Boolean(field('is_work')?.checked),
        is_active: field('is_active') ? Boolean(field('is_active').checked) : true,
    };
}

async function submitShiftForm() {
    const draft = readShiftForm();
    const isEdit = shiftFormMode === 'edit';
    const result = validateDefinition(draft, {
        isEdit,
        existingNames: new Set(state.definitions.keys()),
    });

    // Re-render with the draft, so nothing the user typed is lost.
    if (!result.ok) {
        openSheet(renderShiftFormSheet({ mode: shiftFormMode, draft, errors: result.errors }));
        return;
    }

    if (!requireConnection()) return;

    if (isEdit) {
        const { error } = await data.updateDefinition(draft.name, {
            label: result.value.label,
            colour: result.value.colour,
            start_time: result.value.start_time,
            end_time: result.value.end_time,
            is_work: result.value.is_work,
            is_active: result.value.is_active,
            is_all_day: !result.value.start_time || !result.value.end_time,
        });

        if (error) {
            reportError('Could not save that shift', error);
            return;
        }

        closeSheet();
        await loadDefinitions();
        showToast('Shift updated', 'success');
        return;
    }

    const row = toDatabaseRow({
        ...result.value,
        sort_order: nextSortOrder(state.definitions),
    });

    const { error } = await data.insertDefinition(row);
    if (error) {
        reportError('Could not add that shift', error);
        return;
    }

    closeSheet();
    await loadDefinitions();
    showToast('Shift added', 'success');
}

/**
 * Deleting is guarded rather than blocked: a shift that the roster or the calendar
 * still points at is offered "retire" instead, so history never renders a name
 * that no longer exists.
 */
async function requestDelete(name) {
    const definition = state.definitions.get(name);
    if (!definition) return;

    if (isPatternShift(name)) {
        openSheet(
            renderConfirmSheet({
                title: 'This shift is in the roster',
                message: `<strong>${esc(name)}</strong> makes up part of your 9-day roster, so deleting it would leave those days blank. Retiring it hides it from the picker while the roster keeps working.`,
                confirmLabel: 'Retire it',
                action: 'retire-shift',
                name,
            }),
        );
        return;
    }

    const { count, error } = await data.countOverridesUsing(name);
    if (error) {
        reportError('Could not check where that shift is used', error);
        return;
    }

    if (count > 0) {
        openSheet(
            renderConfirmSheet({
                title: 'This shift is in use',
                message: `<strong>${esc(name)}</strong> is set on ${count} day${count === 1 ? '' : 's'}, so deleting it would leave ${count === 1 ? 'that day' : 'those days'} pointing at a shift that no longer exists. Retiring it keeps those days intact but removes it from the picker.`,
                confirmLabel: 'Retire it',
                action: 'retire-shift',
                name,
            }),
        );
        return;
    }

    openSheet(
        renderConfirmSheet({
            title: 'Delete this shift?',
            message: `<strong>${esc(name)}</strong> is not part of the roster and is not used by any day, so it can be removed completely. This cannot be undone.`,
            confirmLabel: 'Delete',
            action: 'delete-shift',
            name,
        }),
    );
}

async function retireShift(name) {
    if (!requireConnection()) return;

    const { error } = await data.updateDefinition(name, { is_active: false });
    if (error) {
        reportError('Could not retire that shift', error);
        return;
    }

    closeSheet();
    await loadDefinitions();
    showToast('Shift retired', 'success');
}

async function deleteShift(name) {
    if (!requireConnection()) return;

    const { error } = await data.removeDefinition(name);
    if (error) {
        reportError('Could not delete that shift', error);
        return;
    }

    closeSheet();
    await loadDefinitions();
    showToast('Shift deleted', 'success');
}

/* -------------------------------------------------------------------------
 * Reordering shift types
 *
 * Pointer events, not HTML5 drag-and-drop: `dragstart` never fires on a touch
 * screen and this app lives on a phone. The padlock arms the list, so a drag
 * can never start by accident while someone is scrolling or reaching for edit.
 *
 * The order is the `sort_order` column, which is what `orderedDefinitions`
 * sorts by - so the legend under the calendar follows along for free.
 * ---------------------------------------------------------------------- */

/** Any drag in progress: the row, its geometry, and where it would land. */
let drag = null;

function shiftRows() {
    return [...viewEl.querySelectorAll('[data-shift-row]')];
}

function clearDropMarks() {
    shiftRows().forEach((row) => row.classList.remove('ring-2', 'ring-blue-600'));
}

/**
 * Commits a new position: paints it immediately, then writes the order.
 *
 * Optimistic on purpose - waiting for a dozen round trips before the rows settle
 * makes dragging feel broken. A failed write reloads the stored order instead.
 */
async function applyShiftOrder(name, toIndex, { refocus = false } = {}) {
    const current = orderedDefinitions(state.definitions);
    const moved = moveDefinition(current, name, toIndex);

    // Dropped exactly where it was: nothing moved, so nothing to save.
    if (moved.every((definition, index) => definition.name === current[index]?.name)) return;

    if (!requireConnection()) return;

    const changes = sortOrderChanges(moved);

    // Copy the map rather than mutating it, so a failed render leaves real state.
    const next = new Map(state.definitions);
    changes.forEach(({ name: shiftName, sort_order }) => {
        const definition = next.get(shiftName);
        if (definition) next.set(shiftName, { ...definition, sort_order });
    });

    state.definitions = next;
    render();

    // render() rebuilt the list, so put the cursor back on the row that moved.
    if (refocus) {
        const selector = name.replace(/["\\]/g, '\\$&');
        viewEl.querySelector(`[data-drag-handle][data-name="${selector}"]`)?.focus();
    }

    const results = await Promise.all(
        changes.map(({ name: shiftName, sort_order }) => data.updateDefinition(shiftName, { sort_order })),
    );

    const failure = results.find((result) => result.error);
    if (failure) {
        reportError('Could not save the new order', failure.error);
        await loadDefinitions();
    }
}

function startDrag(handle, event) {
    const rows = shiftRows();
    const row = handle.closest('[data-shift-row]');
    if (!row || rows.length < 2) return;

    const dragRect = row.getBoundingClientRect();

    drag = {
        name: row.dataset.name,
        row,
        fromIndex: rows.indexOf(row),
        targetIndex: rows.indexOf(row),
        startY: event.clientY,
        dragRect,
        // Centres are measured once, up front: rows move under the finger as the
        // list is dragged, so re-measuring would chase its own tail.
        others: rows
            .filter((other) => other !== row)
            .map((other) => {
                const rect = other.getBoundingClientRect();
                return { row: other, centre: rect.top + rect.height / 2 };
            }),
    };

    row.classList.add('relative', 'z-10', 'shadow-lift', 'opacity-95');
    row.style.transition = 'none';

    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
}

function onDragMove(event) {
    if (!drag) return;

    const delta = event.clientY - drag.startY;
    drag.row.style.transform = `translateY(${delta}px)`;

    // Count the rows whose middle the dragged row has passed. That number is also
    // the index to insert at once the row has been lifted out of the list.
    const centre = drag.dragRect.top + drag.dragRect.height / 2 + delta;
    let target = 0;
    drag.others.forEach((other) => {
        if (centre > other.centre) target += 1;
    });

    if (target === drag.targetIndex) return;
    drag.targetIndex = target;

    clearDropMarks();
    drag.others[Math.min(target, drag.others.length - 1)]?.row.classList.add('ring-2', 'ring-blue-600');
}

function endDrag(event) {
    if (!drag) return;

    const { name, fromIndex, targetIndex, row } = drag;

    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);

    row.style.transform = '';
    row.style.transition = '';
    row.classList.remove('relative', 'z-10', 'shadow-lift', 'opacity-95');
    clearDropMarks();

    drag = null;

    // A cancelled gesture (the browser claimed the touch for a scroll) moves nothing.
    if (event.type !== 'pointerup' || targetIndex === fromIndex) return;

    applyShiftOrder(name, targetIndex);
}

/* -------------------------------------------------------------------------
 * iCloud sync
 * ---------------------------------------------------------------------- */

function setSyncBusy(busy) {
    if (!syncBtn) return;

    syncBtn.disabled = busy;
    syncBtn.setAttribute('aria-busy', String(busy));
    syncBtn.classList.toggle('opacity-60', busy);

    const label = syncBtn.querySelector('[data-sync-label]');
    if (label) label.textContent = busy ? 'Syncing…' : 'Sync';
}

async function syncMonth() {
    if (!requireConnection()) return;
    if (syncBtn?.disabled) return; // ignore double taps

    const year = state.viewDate.getFullYear();
    const month = state.viewDate.getMonth(); // 0-indexed, as the function expects

    setSyncBusy(true);

    try {
        await data.syncToIcloud(year, month);
        showToast('iCloud sync request sent', 'success');
        await loadMonth();
    } catch (error) {
        reportError('iCloud sync failed', error);
    } finally {
        setSyncBusy(false);
    }
}

/* -------------------------------------------------------------------------
 * Events
 * ---------------------------------------------------------------------- */

viewEl.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;

    switch (target.dataset.action) {
        case 'prev-month':
            shiftMonth(-1);
            break;
        case 'next-month':
            shiftMonth(1);
            break;
        case 'today':
            goToToday();
            break;
        case 'open-day':
            openDay(target.dataset.date);
            break;
        case 'add-shift':
            openShiftForm('create');
            break;
        case 'edit-shift':
            openShiftForm('edit', target.dataset.name);
            break;
        case 'toggle-reorder':
            state.reorderMode = !state.reorderMode;
            render();
            break;
        default:
            break;
    }
});

/* Reorder gestures. Both are no-ops unless the padlock has armed the list. */

viewEl.addEventListener('pointerdown', (event) => {
    if (!state.reorderMode || drag || event.button > 0) return;

    const handle = event.target.closest('[data-drag-handle]');
    if (!handle) return;

    // Nothing to focus or select: the handle is a drag grip, not a button.
    event.preventDefault();
    startDrag(handle, event);
});

// Arrow keys move a shift one place at a time, so reordering is not drag-only.
viewEl.addEventListener('keydown', (event) => {
    if (!state.reorderMode) return;

    const handle = event.target.closest?.('[data-drag-handle]');
    if (!handle) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

    event.preventDefault();

    const current = orderedDefinitions(state.definitions);
    const from = current.findIndex((definition) => definition.name === handle.dataset.name);
    if (from === -1) return;

    // One place at a time, counted in the list as it looks with the row removed.
    const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
    if (to < 0 || to > current.length - 1) return;

    applyShiftOrder(handle.dataset.name, to, { refocus: true });
});

sheetRoot.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;

    switch (target.dataset.action) {
        case 'close-sheet':
            closeSheet();
            break;
        case 'pick-shift':
            if (pickerDateKey) applyPreset(pickerDateKey, target.dataset.shift);
            break;
        case 'save-custom':
            if (pickerDateKey) applyCustomTimes(pickerDateKey);
            break;
        case 'reset-day':
            if (pickerDateKey) resetDay(pickerDateKey);
            break;
        case 'pick-colour': {
            // Re-render from the live form values so nothing typed is lost.
            const draft = readShiftForm();
            draft.colour = target.dataset.colour;
            openSheet(renderShiftFormSheet({ mode: shiftFormMode, draft, errors: null }));
            break;
        }
        case 'request-delete':
            requestDelete(target.dataset.name);
            break;
        case 'retire-shift':
            retireShift(target.dataset.name);
            break;
        case 'delete-shift':
            deleteShift(target.dataset.name);
            break;
        default:
            break;
    }
});

sheetRoot.addEventListener('submit', (event) => {
    if (!event.target.matches('[data-form="shift"]')) return;
    event.preventDefault();
    submitShiftForm();
});

syncBtn?.addEventListener('click', syncMonth);

/* -------------------------------------------------------------------------
 * Swipe between months
 * ---------------------------------------------------------------------- */

const SWIPE_THRESHOLD = 70;
let touchStartX = 0;

viewEl.addEventListener(
    'touchstart',
    (event) => {
        touchStartX = event.changedTouches[0].screenX;
    },
    { passive: true },
);

viewEl.addEventListener(
    'touchend',
    (event) => {
        if (currentRoute() !== 'calendar') return;

        const delta = event.changedTouches[0].screenX - touchStartX;
        if (Math.abs(delta) < SWIPE_THRESHOLD) return;

        shiftMonth(delta < 0 ? 1 : -1);
    },
    { passive: true },
);

/* -------------------------------------------------------------------------
 * Boot
 * ---------------------------------------------------------------------- */

window.addEventListener('hashchange', render);

// Re-render when the app is resumed on a new day so "today" stays correct.
document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (todayKey() === state.today) return;

    state.today = todayKey();
    render();
});

if (!state.isConfigured) appErrorEl?.classList.remove('hidden');

render(); // paint from the roster immediately, before any network call
loadDefinitions();
loadMonth();

// Production only: registering the service worker in dev caches Vite's dev
// output and makes hot reload confusing.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker
            .register('/sw.js')
            .catch((error) => console.warn('Service worker registration failed', error));
    });
}



