import assert from 'node:assert/strict';
import test from 'node:test';

import { renderConfirmSheet, renderShiftFormSheet, renderShifts } from '../src/shifts-view.js';
import { indexDefinitions } from '../src/shifts.js';

const definitions = indexDefinitions([
    {
        shift_name: 'Dave Work (M)',
        label: 'M',
        start_time: '06:30:00',
        end_time: '13:30:00',
        colour: 'blue',
        sort_order: 10,
        is_work: true,
        is_active: true,
    },
    {
        shift_name: 'Dave Work (D1)',
        label: 'D1',
        start_time: '08:00:00',
        end_time: '15:00:00',
        colour: 'sky',
        sort_order: 30,
        is_work: true,
        is_active: false,
    },
]);

const baseState = {
    definitions,
    definitionsError: null,
    isConfigured: true,
};

test('the Shifts screen lists every shift with its times and status', () => {
    const html = renderShifts(baseState);

    assert.match(html, /Shift types/);
    assert.match(html, /Dave Work \(M\)/);
    assert.match(html, /06:30–13:30/);
    assert.match(html, /Work day/);
    assert.match(html, />M</);
    assert.match(html, /In roster/);
    assert.match(html, /Retired/);
    assert.match(html, /data-action="add-shift"/);
});

test('each shift has an edit control, and there is a way back', () => {
    const html = renderShifts(baseState);

    assert.match(html, /data-action="edit-shift" data-name="Dave Work \(M\)"/);
    assert.match(html, /href="#\/"/);
});

test('retired shifts are still listed, so they can be brought back', () => {
    assert.match(renderShifts(baseState), /Dave Work \(D1\)/);
});

test('the list is locked until the padlock is opened', () => {
    const html = renderShifts(baseState);

    assert.match(html, /data-action="toggle-reorder"[^>]*aria-pressed="false"/);
    assert.match(html, /Unlock the shift order/);
    // No grips, so a stray drag cannot reorder anything.
    assert.equal(html.includes('data-drag-handle'), false);
});

test('unlocking the padlock gives every shift a drag handle', () => {
    const html = renderShifts({ ...baseState, reorderMode: true });

    assert.match(html, /data-action="toggle-reorder"[^>]*aria-pressed="true"/);
    assert.match(html, /Lock the shift order/);
    assert.equal((html.match(/data-drag-handle/g) ?? []).length, 2);
    assert.match(html, /data-drag-handle data-name="Dave Work \(M\)"/);
    // The screen says what the order is actually for.
    assert.match(html, /order of the shift times legend/);
});

test('rows follow sort_order, which is what the legend reads', () => {
    const html = renderShifts(baseState);

    // M is sort_order 10 and D1 is 30, whatever order the rows arrived in.
    assert.ok(html.indexOf('Dave Work (M)') < html.indexOf('Dave Work (D1)'));
});

test('a failed load explains itself and still shows the built-in list', () => {
    const html = renderShifts({
        ...baseState,
        definitions: indexDefinitions(null),
        definitionsError: { message: 'permission denied' },
    });

    assert.match(html, /Could not load your shifts/);
    assert.match(html, /permission denied/);
    assert.match(html, /Annual Leave/);
});

test('without credentials the screen says so', () => {
    const html = renderShifts({ ...baseState, isConfigured: false });
    assert.match(html, /Supabase is not configured/);
});

test('an empty table shows an inviting empty state', () => {
    const html = renderShifts({ ...baseState, definitions: new Map() });
    assert.match(html, /No shifts yet/);
});

test('the add form asks for everything a shift needs', () => {
    const html = renderShiftFormSheet({
        mode: 'create',
        draft: { name: '', label: '', colour: 'blue', start_time: null, end_time: null, is_work: true, is_active: true },
        errors: null,
    });

    assert.match(html, /New shift/);
    assert.match(html, /data-field="name"/);
    assert.match(html, /data-field="label"/);
    assert.match(html, /data-field="start_time"/);
    assert.match(html, /data-field="end_time"/);
    assert.match(html, /data-field="is_work"/);
    assert.match(html, /data-action="pick-colour" data-colour="teal"/);
    assert.match(html, /type="submit"/);
    // Nothing to delete or retire yet.
    assert.equal(html.includes('request-delete'), false);
});

test('the edit form locks the name and offers delete plus the active toggle', () => {
    const html = renderShiftFormSheet({
        mode: 'edit',
        draft: { name: 'Dave Work (M)', label: 'M', colour: 'blue', start_time: '06:30', end_time: '13:30', is_work: true, is_active: true },
        errors: null,
    });

    assert.match(html, /disabled/);
    assert.match(html, /cannot be changed/);
    assert.match(html, /data-field="is_active"/);
    assert.match(html, /data-action="request-delete"/);
    assert.match(html, /Save changes/);
});

test('validation errors are shown per field, and the draft is kept', () => {
    const html = renderShiftFormSheet({
        mode: 'create',
        draft: { name: 'Night', label: '', colour: 'rose', start_time: '22:00', end_time: '', is_work: true, is_active: true },
        errors: { label: 'Add a short label.', end_time: 'Add an end time.' },
    });

    assert.match(html, /Add a short label\./);
    assert.match(html, /Add an end time\./);
    assert.match(html, /check the highlighted fields/);
    // The typed values survive the round trip.
    assert.match(html, /value="Night"/);
    assert.match(html, /value="22:00"/);
    assert.match(html, /data-colour="rose"[^>]*aria-pressed="true"/);
});

test('the confirmation sheet wires the action and the shift name', () => {
    const html = renderConfirmSheet({
        title: 'Delete this shift?',
        message: 'This cannot be undone.',
        confirmLabel: 'Delete',
        action: 'delete-shift',
        name: 'Dave Work (M)',
    });

    assert.match(html, /data-action="delete-shift" data-name="Dave Work \(M\)"/);
    assert.match(html, /data-action="close-sheet"/);
    assert.match(html, /Delete this shift\?/);
});
