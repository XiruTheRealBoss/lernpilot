// Keeps the program itself on the device, so that it opens without internet. Never an answer of the API: what a student may read
// offline is decided in offlineCopy.ts. The build (vite.config.ts) fills in the two lists and writes this to /sw.js.
const CACHE = 'lernpilot-app-__VERSION__';
/* global __FILES__ */
const FILES = __FILES__;
const PAGE = '/index.html';
const PATIENCE = 4000;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name.startsWith('lernpilot-app-') && name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

/** The newest page while the server answers, otherwise the kept one. */
async function page(request) {
  try {
    const answer = await fetch(request, { signal: AbortSignal.timeout(PATIENCE) });
    if (answer.status < 500) return answer;
  } catch { /* no answer */ }
  return await caches.match(PAGE) ?? Response.error();
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (FILES.includes(url.pathname)) event.respondWith(caches.match(url.pathname).then(kept => kept ?? fetch(request)));
});
