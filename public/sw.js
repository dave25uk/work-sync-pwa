/**
 * WorkSync service worker.
 *
 * Strategy:
 *  - Navigations (the HTML shell)  -> network first, falling back to the cache.
 *    This is what stops an installed app being pinned to an old build forever.
 *  - Same-origin assets            -> cache first (they are content-hashed by Vite).
 *  - Anything cross-origin         -> straight to the network (Supabase API etc).
 *
 * Bump VERSION when you deploy: it drops the previous caches on activation,
 * which also clears out old content-hashed bundles.
 */

const VERSION = 'worksync-v4';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const CURRENT_CACHES = [SHELL_CACHE, ASSET_CACHE];

/** The minimum needed to open the app while offline. */
const SHELL_ASSETS = [
    '/',
    '/index.html',
    '/manifest.webmanifest',
    '/favicon.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(SHELL_CACHE);

            // allSettled: one missing/blocked asset must not fail the install.
            await Promise.allSettled(
                SHELL_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' }))),
            );

            await self.skipWaiting();
        })(),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys();
            await Promise.all(
                keys.filter((key) => !CURRENT_CACHES.includes(key)).map((key) => caches.delete(key)),
            );

            await self.clients.claim();
        })(),
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;

    // Never touch non-GET requests (Supabase writes, edge function calls, ...)
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return; // let the network handle it

    if (request.mode === 'navigate') {
        event.respondWith(networkFirstShell(request));
        return;
    }

    event.respondWith(cacheFirstAsset(request));
});

async function networkFirstShell(request) {
    const cache = await caches.open(SHELL_CACHE);

    try {
        const response = await fetch(request);
        if (response && response.ok) {
            cache.put('/index.html', response.clone());
        }
        return response;
    } catch (error) {
        return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error();
    }
}

async function cacheFirstAsset(request) {
    const cache = await caches.open(ASSET_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
            cache.put(request, response.clone());
        }
        return response;
    } catch (error) {
        return Response.error();
    }
}
