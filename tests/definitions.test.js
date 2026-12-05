import assert from 'node:assert/strict';
import test from 'node:test';

import {
    CUSTOM_SHIFT,
    DEFAULT_DEFINITIONS,
    MAX_LABEL_LENGTH,
    SHIFT_COLOUR_KEYS,
    colourFor,
    dayStartTime,
    dayTimes,
    displayLabel,
    fromDatabaseRow,
    indexDefinitions,
    isPatternShift,
    moveDefinition,
    nextSortOrder,
    normaliseTimeInput,
    orderedDefinitions,
    resolveDefinition,
    selectableDefinitions,
    shiftLabel,
    shiftTimes,
    sortOrderChanges,
    toDatabaseRow,
    validateDefinition,
} from '../src/shifts.js';

/** Two rows shaped like the real table, one timed and one all-day. */
const ROWS = [
    {
        shift_name: 'Dave Work (M)',
        label: 'M',
        start_time: '06:30:00',
        end_time: '13:30:00',
        is_all_day: false,
        colour: 'blue',
        sort_order: 10,
        is_work: true,
        is_active: true,
    },
    {
        shift_name: 'Annual Leave',
        label: 'AL',
        start_time: null,
        end_time: null,
        is_all_day: true,
        colour: 'emerald',
        sort_order: 20,
        is_work: false,
        is_active: true,
    },
];

test('fromDatabaseRow maps shift_name onto the app field name', () => {
    const definition = fromDatabaseRow(ROWS[0]);

    assert.equal(definition.name, 'Dave Work (M)');
    assert.equal(definition.label, 'M');
    assert.equal(definition.start_time, '06:30:00');
    assert.equal(definition.is_work, true);
    assert.equal(fromDatabaseRow({ label: 'no name' }), null);
});

test('indexDefinitions uses the built-in list when the table is unavailable', () => {
    const fromNull = indexDefinitions(null);

    assert.equal(fromNull.get('Dave Work (M)').label, 'M');
    assert.equal(fromNull.get('Off').label, '-');
    assert.equal(fromNull.size, DEFAULT_DEFINITIONS.length);
});

test('an empty result also falls back, so the picker is never empty', () => {
    assert.equal(indexDefinitions([]).size, DEFAULT_DEFINITIONS.length);
});

test('rows are authoritative, so a deleted shift stays deleted', () => {
    const map = indexDefinitions(ROWS);

    assert.equal(map.size, 2);
    assert.equal(map.has('Dave Work (A)'), false);
});

test('orderedDefinitions sorts by sort_order', () => {
    const ordered = orderedDefinitions(indexDefinitions([ROWS[1], ROWS[0]]));
    assert.deepEqual(ordered.map((definition) => definition.label), ['M', 'AL']);
});

test('selectableDefinitions hides custom-only and retired shifts', () => {
    const map = indexDefinitions([
        ...ROWS,
        { ...ROWS[0], shift_name: 'Old Shift', label: 'OS', is_active: false, sort_order: 30 },
    ]);

    assert.deepEqual(selectableDefinitions(map).map((definition) => definition.label), ['M', 'AL']);

    // The two custom shifts only ever exist in the built-in list.
    const defaults = selectableDefinitions(indexDefinitions(null)).map((definition) => definition.name);
    assert.equal(defaults.includes(CUSTOM_SHIFT.day), false);
    assert.equal(defaults.includes(CUSTOM_SHIFT.overtime), false);
});

test('resolveDefinition survives a shift that was deleted from the table', () => {
    const definition = resolveDefinition('Dave Work (A)', indexDefinitions(ROWS));

    assert.ok(definition);
    assert.equal(definition.label, 'A');
});

test('resolveDefinition derives something meaningful for a brand new name', () => {
    const definition = resolveDefinition('Training Day', indexDefinitions(ROWS));

    assert.equal(definition.label, 'Training Day');
    assert.equal(definition.colour, 'blue');
    assert.equal(definition.is_work, true);
    assert.equal(resolveDefinition(null, null), null);
});

test('shiftLabel and shiftTimes read from the definitions', () => {
    const map = indexDefinitions(ROWS);

    assert.equal(shiftLabel('Dave Work (M)', map), 'M');
    assert.equal(shiftTimes('Dave Work (M)', map), '06:30–13:30');
    assert.equal(shiftTimes('Annual Leave', map), '');
    // Unknown names fall back to the old behaviour.
    assert.equal(shiftLabel('Dave Work (M1)', map), 'M1');
});

test('dayTimes keeps per-day times for custom shifts and definition times otherwise', () => {
    const map = indexDefinitions(ROWS);
    const customRow = { shift_name: CUSTOM_SHIFT.day, custom_start_time: '09:00:00', custom_end_time: '17:00:00' };

    assert.equal(dayTimes(CUSTOM_SHIFT.day, customRow, map), '09:00–17:00');
    assert.equal(dayTimes('Dave Work (M)', { shift_name: 'Dave Work (M)' }, map), '06:30–13:30');
    assert.equal(dayTimes(null, undefined, map), '');
});

test('colourFor falls back to blue for an unknown key', () => {
    assert.equal(colourFor('nope').chip, colourFor('blue').chip);
    SHIFT_COLOUR_KEYS.forEach((key) => {
        assert.ok(colourFor(key).dot.length > 0, `${key} has no dot class`);
    });
});

test('every built-in shift uses a colour that exists in the palette', () => {
    DEFAULT_DEFINITIONS.forEach((definition) => {
        assert.ok(
            SHIFT_COLOUR_KEYS.includes(definition.colour),
            `${definition.name} uses '${definition.colour}', which is not in SHIFT_PALETTE`,
        );
    });
});

test('the palette has enough hues for one colour per shift', () => {
    // Shifts sharing a colour can only be told apart by reading the label, so the
    // picker needs at least a hue per shift. There are 9 active shifts and 11
    // colours - sky, cyan, fuchsia and indigo were added because the original 8
    // ran out.
    const active = DEFAULT_DEFINITIONS.filter(
        (definition) => definition.is_active !== false && definition.is_selectable !== false,
    );

    assert.ok(SHIFT_COLOUR_KEYS.length >= active.length);
});

test('dayStartTime keeps only the start of the range', () => {
    const map = indexDefinitions(ROWS);

    assert.equal(dayStartTime('Dave Work (M)', { shift_name: 'Dave Work (M)' }, map), '06:30');
    assert.equal(
        dayStartTime(CUSTOM_SHIFT.day, { custom_start_time: '09:00:00', custom_end_time: '17:00:00' }, map),
        '09:00',
    );
    // All-day and empty days have no start time to print.
    assert.equal(dayStartTime('Annual Leave', null, map), '');
    assert.equal(dayStartTime(null, undefined, map), '');
});

test('displayLabel spells out Off so no cell shows a lone dash', () => {
    assert.equal(displayLabel({ label: '-' }), 'Off');
    assert.equal(displayLabel({ label: 'M' }), 'M');
    assert.equal(displayLabel(null), '');
});

test('isPatternShift is true only for shifts used by the roster', () => {
    assert.equal(isPatternShift('Dave Work (M)'), true);
    assert.equal(isPatternShift('Dave Work (A)'), true);
    assert.equal(isPatternShift('Dave Work (D1)'), false);
    assert.equal(isPatternShift('Annual Leave'), false);
});

test('normaliseTimeInput tolerates Postgres times and junk', () => {
    assert.equal(normaliseTimeInput('06:30:00'), '06:30');
    assert.equal(normaliseTimeInput(' 08:00 '), '08:00');
    assert.equal(normaliseTimeInput(''), '');
    assert.equal(normaliseTimeInput(null), '');
});

test('validateDefinition accepts a complete shift and trims the text', () => {
    const result = validateDefinition({
        name: '  Dave Work (N)  ',
        label: ' N ',
        colour: 'teal',
        start_time: '08:00',
        end_time: '16:00',
        is_work: true,
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.errors, {});
    assert.equal(result.value.name, 'Dave Work (N)');
    assert.equal(result.value.label, 'N');
    assert.equal(result.value.colour, 'teal');
    assert.equal(result.value.is_active, true);
});

test('validateDefinition requires a name and a label', () => {
    const result = validateDefinition({ name: '   ', label: '' });

    assert.equal(result.ok, false);
    assert.ok(result.errors.name);
    assert.ok(result.errors.label);
});

test('validateDefinition rejects duplicate names on create but allows them on edit', () => {
    const existingNames = new Set(['Dave Work (M)']);
    const input = { name: 'Dave Work (M)', label: 'M' };

    assert.ok(validateDefinition(input, { existingNames }).errors.name);
    assert.equal(Object.keys(validateDefinition(input, { existingNames, isEdit: true }).errors).length, 0);
});

test('validateDefinition only accepts a complete, valid time range', () => {
    assert.ok(validateDefinition({ name: 'X', label: 'X', start_time: '08:00' }).errors.end_time);
    assert.ok(validateDefinition({ name: 'X', label: 'X', end_time: '16:00' }).errors.start_time);
    assert.ok(validateDefinition({ name: 'X', label: 'X', start_time: '8:00', end_time: '16:00' }).errors.start_time);
    // Both blank is fine: that is an all-day shift.
    assert.equal(validateDefinition({ name: 'X', label: 'X' }).ok, true);
});

test('validateDefinition caps the label length and repairs an unknown colour', () => {
    const tooLong = validateDefinition({ name: 'X', label: 'X'.repeat(MAX_LABEL_LENGTH + 1) });
    assert.ok(tooLong.errors.label);

    const oddColour = validateDefinition({ name: 'X', label: 'X', colour: 'chartreuse' });
    assert.equal(oddColour.value.colour, 'blue');
});

test('toDatabaseRow derives is_all_day from the presence of times', () => {
    const timed = toDatabaseRow({ ...ROWS[0], name: 'Dave Work (M)' });
    assert.equal(timed.shift_name, 'Dave Work (M)');
    assert.equal(timed.is_all_day, false);
    assert.equal('name' in timed, false);

    const allDay = toDatabaseRow({ name: 'Off', label: '-', start_time: null, end_time: null });
    assert.equal(allDay.is_all_day, true);
    assert.equal(allDay.start_time, null);
});

test('a row survives a round trip through the database shape', () => {
    const original = fromDatabaseRow(ROWS[1]);
    const row = toDatabaseRow(original);
    const back = fromDatabaseRow({ ...row, is_all_day: true });

    assert.equal(back.name, original.name);
    assert.equal(back.label, original.label);
    assert.equal(back.colour, original.colour);
    assert.equal(back.is_work, original.is_work);
});

test('nextSortOrder places a new shift after the last one', () => {
    assert.equal(nextSortOrder(indexDefinitions(ROWS)), 30);
    assert.equal(nextSortOrder(new Map()), 10);
});

const names = (list) => list.map((definition) => definition.name);

test('moveDefinition drops a shift into the slot it was dragged to', () => {
    const ordered = orderedDefinitions(indexDefinitions(ROWS)); // M, AL

    assert.deepEqual(names(moveDefinition(ordered, 'Dave Work (M)', 1)), ['Annual Leave', 'Dave Work (M)']);
    // Dropped back on its own slot, and it lands exactly where it was.
    assert.deepEqual(names(moveDefinition(ordered, 'Dave Work (M)', 0)), ['Dave Work (M)', 'Annual Leave']);
    // Out-of-range and unknown input is survived, never thrown on.
    assert.deepEqual(names(moveDefinition(ordered, 'Dave Work (M)', 99)), ['Annual Leave', 'Dave Work (M)']);
    assert.deepEqual(names(moveDefinition(ordered, 'Nope', 1)), ['Dave Work (M)', 'Annual Leave']);
    // Pure: the list that was passed in is untouched.
    assert.deepEqual(names(ordered), ['Dave Work (M)', 'Annual Leave']);
});

test('sortOrderChanges renumbers in tens and reports only real changes', () => {
    const ordered = orderedDefinitions(indexDefinitions(ROWS)); // already 10, 20
    assert.deepEqual(sortOrderChanges(ordered), []);

    const swapped = moveDefinition(ordered, 'Dave Work (M)', 1);
    assert.deepEqual(sortOrderChanges(swapped), [
        { name: 'Annual Leave', sort_order: 10 },
        { name: 'Dave Work (M)', sort_order: 20 },
    ]);
});

