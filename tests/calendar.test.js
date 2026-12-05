import assert from 'node:assert/strict';
import test from 'node:test';

import { renderCalendar, renderPickerSheet, firstWeekdayIndex } from '../src/calendar.js';
import { indexDefinitions } from '../src/shifts.js';

/**
 * The views are pure string builders, so the whole month can be rendered and
 * asserted on without a browser.
 */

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
        shift_name: 'Annual Leave',
        label: 'AL',
        start_time: null,
        end_time: null,
        colour: 'emerald',
        sort_order: 20,
        is_work: false,
        is_active: true,
    },
]);

function makeState(overrides = new Map()) {
    return {
        // April 2026 starts on a Wednesday and has 30 days.
        viewDate: new Date(2026, 3, 1),
        today: '2026-04-02',
        overrides,
        definitions,
        monthSynced: true,
        isConfigured: true,
    };
}

test('firstWeekdayIndex is Monday-first', () => {
    assert.equal(firstWeekdayIndex(2026, 3), 2); // Wed 1 April 2026
    assert.equal(firstWeekdayIndex(2026, 5), 0); // Mon 1 June 2026
    assert.equal(firstWeekdayIndex(2026, 10), 6); // Sun 1 November 2026
});

test('the calendar renders one button per day, plus leading blanks', () => {
    const html = renderCalendar(makeState());

    assert.equal((html.match(/data-action="open-day"/g) ?? []).length, 30);
    assert.equal((html.match(/<div aria-hidden="true"><\/div>/g) ?? []).length, 2);
});

test('every day carries its date key and an accessible label', () => {
    const html = renderCalendar(makeState());

    assert.match(html, /data-date="2026-04-01"/);
    assert.match(html, /data-date="2026-04-30"/);
    // 2 April is the anchor day of the roster, so it is 'M' with the real times.
    assert.match(html, /aria-label="2 April 2026, M, 06:30–13:30"/);
});

test('shifts with no times, and days with no shift, still render', () => {
    const html = renderCalendar(makeState());

    // 8 April is a rest day in the 9-day cycle. It used to print a lone en dash,
    // which read as a broken glyph, so the cell is now simply empty.
    assert.match(html, /aria-label="8 April 2026, no shift"/);
    assert.equal(html.includes('&ndash;'), false);
    assert.equal(html.includes('>–<'), false);
});

test('an all-day shift prints no time range', () => {
    const overrides = new Map([
        ['2026-04-05', { shift_date: '2026-04-05', shift_name: 'Annual Leave' }],
    ]);
    const html = renderCalendar(makeState(overrides));
    const cell = html.slice(html.indexOf('data-date="2026-04-05"'));

    assert.match(cell.slice(0, 400), /aria-label="5 April 2026, AL, changed from roster"/);
    assert.equal(cell.slice(0, 400).includes('06:30'), false);
});

test('an override is shown, and marked as changed', () => {
    const overrides = new Map([
        ['2026-04-05', { shift_date: '2026-04-05', shift_name: 'Annual Leave' }],
    ]);
    const html = renderCalendar(makeState(overrides));

    assert.match(html, /aria-label="5 April 2026, AL, changed from roster"/);
    // One orange dot, on the one day that left the roster.
    assert.equal((html.match(/bg-orange-500" aria-hidden="true"/g) ?? []).length, 1);
});

test('the orange dot only marks days that really left the roster', () => {
    // 2 April is already 'Dave Work (M)' in the 9-day cycle, so re-picking it
    // changes nothing and must not be flagged as an edit.
    const same = new Map([
        ['2026-04-02', { shift_date: '2026-04-02', shift_name: 'Dave Work (M)' }],
    ]);
    const html = renderCalendar(makeState(same));

    assert.equal(html.includes('bg-orange-500'), false);
    assert.equal(html.includes('Changed from roster'), false);
});

test('a changed month explains the orange dot above the grid', () => {
    const overrides = new Map([
        ['2026-04-05', { shift_date: '2026-04-05', shift_name: 'Annual Leave' }],
    ]);
    const html = renderCalendar(makeState(overrides));

    assert.match(html, /Changed from roster/);
    // Next to the sync status, not buried in the legend under the grid.
    assert.ok(html.indexOf('Changed from roster') < html.indexOf('Shift times'));
});

test('a month cell prints only the start time, so it cannot wrap', () => {
    const html = renderCalendar(makeState());
    const start = html.indexOf('data-date="2026-04-02"');
    // Skip the opening tag: its aria-label keeps the full range for screen readers.
    const body = html.indexOf('>', start) + 1;
    const cell = html.slice(body, html.indexOf('</button>', body));

    // A 45px column cannot hold '06:30-13:30': it wrapped onto two ragged lines.
    assert.equal(cell.includes('06:30'), true);
    assert.equal(cell.includes('13:30'), false);
    assert.match(cell, /whitespace-nowrap/);
    // The accessible name still spells out the whole range.
    assert.match(html.slice(start, body), /aria-label="2 April 2026, M, 06:30–13:30"/);
});

test('today is highlighted, and a Today button only appears off-month', () => {
    assert.match(renderCalendar(makeState()), /ring-2 ring-blue-600/);
    assert.equal(renderCalendar(makeState()).includes('data-action="today"'), false);

    const nextMonth = { ...makeState(), viewDate: new Date(2026, 5, 1) };
    assert.match(renderCalendar(nextMonth), /data-action="today"[^>]*>Today</);
});

test('the sync status reflects the flag instead of dimming the whole grid', () => {
    assert.match(renderCalendar(makeState()), /Synced to iCloud/);
    assert.match(renderCalendar({ ...makeState(), monthSynced: false }), /Not synced yet/);
    assert.match(renderCalendar({ ...makeState(), isConfigured: false }), /Not connected/);
});

test('the legend lists the pickable shifts', () => {
    const html = renderCalendar(makeState());

    assert.match(html, />M</);
    assert.match(html, />AL</);
});

test('the legend spells out each shift time, so it reads without opening a day', () => {
    const html = renderCalendar(makeState());
    const legend = html.slice(html.indexOf('Shift times'));

    assert.match(legend, /06:30–13:30/);
    assert.match(legend, /All day/);
});

test('the Off shift is spelled out, not drawn as a lone dash', () => {
    const overrides = new Map([
        ['2026-04-06', { shift_date: '2026-04-06', shift_name: 'Off' }],
    ]);
    const html = renderCalendar(makeState(overrides));
    const start = html.indexOf('data-date="2026-04-06"');
    const cell = html.slice(start, html.indexOf('</button>', start));

    assert.match(cell, />Off</);
    assert.match(cell, /aria-label="6 April 2026, Off, changed from roster"/);
});

test('shift labels are escaped before they reach the DOM', () => {
    const nasty = indexDefinitions([
        { shift_name: '<img src=x>', label: '<b>', colour: 'rose', sort_order: 10, is_work: true, is_active: true },
    ]);

    const html = renderCalendar({ ...makeState(), definitions: nasty });

    assert.equal(html.includes('<b>'), false);
    assert.match(html, /&lt;b&gt;/);
    assert.equal(html.includes('<img src=x>'), false);
});

test('the day sheet offers every selectable shift and the custom times form', () => {
    const sheet = renderPickerSheet({ dateKey: '2026-04-02', state: makeState() });

    assert.match(sheet, /id="pickerTitle"/);
    assert.match(sheet, /Thursday 2 April/);
    assert.match(sheet, /data-action="pick-shift" data-shift="Dave Work \(M\)"/);
    assert.match(sheet, /data-shift="Annual Leave"/);
    assert.match(sheet, /id="customStart"/);
    assert.match(sheet, /id="customEnd"/);
    assert.match(sheet, /id="isOvertime"/);
    // Nothing to reset on a day that has no override.
    assert.equal(sheet.includes('Reset to the roster'), false);
});

test('the day sheet marks the current shift and offers a reset once edited', () => {
    const overrides = new Map([
        ['2026-04-05', { shift_date: '2026-04-05', shift_name: 'Annual Leave' }],
    ]);
    const sheet = renderPickerSheet({ dateKey: '2026-04-05', state: makeState(overrides) });

    assert.match(sheet, /data-shift="Annual Leave" aria-pressed="true"/);
    assert.match(sheet, /Reset to the roster/);
    assert.match(sheet, /edited/);
});

test('a retired shift is not offered in the picker', () => {
    const retired = indexDefinitions([
        { shift_name: 'Dave Work (M)', label: 'M', colour: 'blue', sort_order: 10, is_work: true, is_active: false },
    ]);
    const sheet = renderPickerSheet({ dateKey: '2026-04-02', state: { ...makeState(), definitions: retired } });

    assert.equal(sheet.includes('data-shift="Dave Work (M)"'), false);
});
