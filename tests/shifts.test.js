import assert from 'node:assert/strict';
import test from 'node:test';

import {
    ANCHOR_DATE,
    CUSTOM_SHIFT,
    PATTERN,
    SHIFTS,
    formatShiftDisplay,
    formatTime,
    formatTimeRange,
    getPatternShift,
    isWorkShift,
    showsCustomTimes,
    toDateKey,
} from '../src/shifts.js';

const MS_PER_DAY = 86400000;

/** 'YYYY-MM-DD' from a UTC timestamp, so the tests never depend on the machine TZ. */
function dateKeyFromMs(ms) {
    const date = new Date(ms);
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${date.getUTCFullYear()}-${month}-${day}`;
}

test('the anchor date is the first day of the roster', () => {
    assert.equal(getPatternShift(ANCHOR_DATE), PATTERN[0]);
});

test('the roster repeats every 9 days', () => {
    const anchorMs = Date.UTC(2026, 3, 2);

    for (let offset = 0; offset < PATTERN.length; offset += 1) {
        const current = dateKeyFromMs(anchorMs + offset * MS_PER_DAY);
        const nextCycle = dateKeyFromMs(anchorMs + (offset + PATTERN.length) * MS_PER_DAY);
        assert.equal(getPatternShift(nextCycle), getPatternShift(current), nextCycle);
    }
});

test('three years of dates match a pure-UTC 9-day cycle (DST-safe)', () => {
    const anchorMs = Date.UTC(2026, 3, 2);
    const startMs = Date.UTC(2025, 0, 1);

    for (let i = 0; i < 1095; i += 1) {
        const ms = startMs + i * MS_PER_DAY;
        const key = dateKeyFromMs(ms);
        const diffDays = Math.round((ms - anchorMs) / MS_PER_DAY);
        const expected = PATTERN[((diffDays % 9) + 9) % 9];

        assert.equal(getPatternShift(key), expected, `roster mismatch on ${key}`);
    }
});

test('dates either side of UK daylight-saving changes keep the roster continuous', () => {
    // Hand-checked against the 9-day cycle (anchor 2026-04-02 = 'Dave Work (M)').
    assert.equal(getPatternShift('2026-03-29'), 'Dave Work (A)'); // clocks go forward
    assert.equal(getPatternShift('2026-10-25'), null); // clocks go back
    assert.equal(getPatternShift('2026-04-08'), null);
    assert.equal(getPatternShift('2026-04-10'), null);
    assert.equal(getPatternShift('2026-04-11'), 'Dave Work (M)');
    assert.equal(getPatternShift('2026-12-05'), 'Dave Work (A)');
    assert.equal(getPatternShift('2027-01-01'), 'Dave Work (A)');
    assert.equal(getPatternShift('2025-03-30'), 'Dave Work (M)');
});

test('toDateKey always produces a zero-padded key', () => {
    assert.equal(toDateKey(2026, 0, 5), '2026-01-05');
    assert.equal(toDateKey(2026, 11, 31), '2026-12-31');
});

test('formatShiftDisplay shortens every known shift', () => {
    assert.equal(formatShiftDisplay('Dave Work (M)'), 'M');
    assert.equal(formatShiftDisplay('Dave Work (A)'), 'A');
    assert.equal(formatShiftDisplay('Dave Work (D1)'), 'D1');
    assert.equal(formatShiftDisplay('Annual Leave'), 'AL');
    assert.equal(formatShiftDisplay(CUSTOM_SHIFT.day), 'D');
    assert.equal(formatShiftDisplay(CUSTOM_SHIFT.overtime), 'OT');
    assert.equal(formatShiftDisplay('Off'), '-');
    assert.equal(formatShiftDisplay(null), '-');
});

test('every selectable shift renders a non-empty label', () => {
    SHIFTS.forEach((shift) => {
        assert.ok(formatShiftDisplay(shift).length > 0, `${shift} has no label`);
    });
});

test('isWorkShift excludes rest days, leave and empty values', () => {
    assert.equal(isWorkShift('Dave Work (M)'), true);
    assert.equal(isWorkShift(CUSTOM_SHIFT.overtime), true);
    assert.equal(isWorkShift('Annual Leave'), false);
    assert.equal(isWorkShift('Off'), false);
    assert.equal(isWorkShift('-'), false);
    assert.equal(isWorkShift(null), false);
});

test('only custom shifts are allowed to display a time range', () => {
    assert.equal(showsCustomTimes(CUSTOM_SHIFT.day), true);
    assert.equal(showsCustomTimes(CUSTOM_SHIFT.overtime), true);
    // Preset rows can still carry stale custom times from older builds.
    assert.equal(showsCustomTimes('Dave Work (A)'), false);
    assert.equal(showsCustomTimes('Annual Leave'), false);
    assert.equal(showsCustomTimes('Off'), false);
    assert.equal(showsCustomTimes(null), false);
});

test('formatTimeRange renders Postgres time values', () => {
    assert.equal(formatTime('07:00:00'), '07:00');
    assert.equal(formatTimeRange({ custom_start_time: '07:00:00', custom_end_time: '19:30:00' }), '07:00–19:30');
    assert.equal(formatTimeRange({ custom_start_time: '07:00:00' }), '');
    assert.equal(formatTimeRange({ custom_start_time: null, custom_end_time: null }), '');
    assert.equal(formatTimeRange(null), '');
});
