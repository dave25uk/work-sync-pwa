/**
 * Small DOM helpers shared by every view.
 *
 * The views are pure functions that return HTML strings; this module is the only
 * place that reaches into the document, which keeps the views easy to reason
 * about and test without a browser.
 */

/** Escapes a value for safe interpolation into HTML text or an attribute. */
export function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const svg = (paths, size = 20) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

/** Filled dots: a stroked shape at this size turns into a smudge. */
const GRIP_PATHS = [
    [9, 5],
    [15, 5],
    [9, 12],
    [15, 12],
    [9, 19],
    [15, 19],
]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="currentColor" stroke="none"/>`)
    .join('');

export const ICONS = {
    chevronLeft: svg('<path d="m15 18-6-6 6-6"/>'),
    chevronRight: svg('<path d="m9 18 6-6-6-6"/>'),
    arrowLeft: svg('<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>'),
    sync: svg('<path d="M21 12a9 9 0 0 1-9 9 9 9 0 0 1-6.36-2.64"/><path d="M3 12a9 9 0 0 1 9-9 9 9 0 0 1 6.36 2.64"/><path d="M21 3v6h-6"/><path d="M3 21v-6h6"/>'),
    sliders: svg('<path d="M4 6h10"/><path d="M18 6h2"/><path d="M4 12h4"/><path d="M12 12h8"/><path d="M4 18h10"/><path d="M18 18h2"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>'),
    plus: svg('<path d="M12 5v14"/><path d="M5 12h14"/>'),
    pencil: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'),
    close: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    unlock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-1.9"/>'),
    grip: svg(GRIP_PATHS),
    gripSm: svg(GRIP_PATHS, 14),
};

/* -------------------------------------------------------------------------
 * Toast
 * ---------------------------------------------------------------------- */

const TOAST_VARIANTS = {
    info: 'bg-slate-900',
    success: 'bg-emerald-600',
    error: 'bg-rose-600',
};

let toastTimer = null;

/** Shows a short, non-blocking message. Replaces the old blocking alert(). */
export function showToast(message, variant = 'info') {
    const toastEl = document.getElementById('toast');
    if (!toastEl) return;

    window.clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.className = [
        'fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white',
        'shadow-lg shadow-slate-900/20 transition-all duration-200',
        TOAST_VARIANTS[variant] ?? TOAST_VARIANTS.info,
    ].join(' ');
    toastEl.classList.remove('hidden', 'opacity-0', 'translate-y-2');

    toastTimer = window.setTimeout(() => {
        toastEl.classList.add('opacity-0', 'translate-y-2');
        window.setTimeout(() => toastEl.classList.add('hidden'), 200);
    }, 2800);
}

/** Logs the full error for debugging, shows something short and human. */
export function reportError(message, error) {
    console.error(message, error);
    showToast(`${message}. Please try again.`, 'error');
}

/* -------------------------------------------------------------------------
 * Bottom sheets
 *
 * One sheet at a time: it is mounted into #sheetRoot, focus moves inside, Tab is
 * trapped, Escape and the backdrop close it, and focus returns to whatever
 * opened it.
 * ---------------------------------------------------------------------- */

let lastFocused = null;
let backdropBound = false;

/** Shared shell: grabber, rounded top, scrollable body, iOS safe-area padding. */
export function sheetShell({ titleId, body }) {
    return `
        <div data-sheet-backdrop class="animate-fade-in fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 backdrop-blur-[2px]">
            <div data-sheet-panel class="animate-slide-up safe-bottom max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[26px] bg-white shadow-sheet ring-1 ring-slate-900/5" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
                <div class="sticky top-0 z-10 flex justify-center bg-white/95 pb-1 pt-2.5 backdrop-blur">
                    <span class="h-1.5 w-10 rounded-full bg-slate-200"></span>
                </div>
                ${body}
            </div>
        </div>`;
}

export function isSheetOpen() {
    return Boolean(document.getElementById('sheetRoot')?.firstElementChild);
}

/** Mounts `html` (a full `sheetShell(...)`) as the current sheet. */
export function openSheet(html) {
    const root = document.getElementById('sheetRoot');
    if (!root) return;

    if (!lastFocused) lastFocused = document.activeElement;

    root.innerHTML = html;
    document.addEventListener('keydown', onSheetKeydown);

    if (!backdropBound) {
        root.addEventListener('click', (event) => {
            if (event.target?.hasAttribute?.('data-sheet-backdrop')) closeSheet();
        });
        backdropBound = true;
    }

    const panel = root.querySelector('[data-sheet-panel]');
    const target = panel?.querySelector(
        '[data-autofocus]:not([disabled]), input:not([type="checkbox"]):not([disabled]), button:not([disabled])',
    );
    if (target && typeof target.focus === 'function') {
        // Wait a frame so the slide-up animation does not fight the scroll.
        window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
    }
}

export function closeSheet() {
    const root = document.getElementById('sheetRoot');
    if (root) root.innerHTML = '';
    document.removeEventListener('keydown', onSheetKeydown);

    if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
        lastFocused.focus({ preventScroll: true });
    }
    lastFocused = null;
}

/** Escape closes; Tab cycles inside the panel. */
function onSheetKeydown(event) {
    const panel = document.querySelector('[data-sheet-panel]');
    if (!panel) return;

    if (event.key === 'Escape') {
        event.preventDefault();
        closeSheet();
        return;
    }

    if (event.key !== 'Tab') return;

    const focusable = [...panel.querySelectorAll(
        'button, input:not([type="hidden"]), select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    )].filter((el) => !el.disabled && el.offsetParent !== null);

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

