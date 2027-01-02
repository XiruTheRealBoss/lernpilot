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

// The signal is empty. The text was left here when the student asked for reminders (reminders.ts) and never names a lesson or a grade.
self.addEventListener('push', event => {
  event.waitUntil(caches.match('/lembrete.json').then(kept => kept?.json()).catch(() => undefined).then(text => text
    && self.registration.showNotification('Lernpilot', { body: String(text.body), tag: 'lembrete', icon: '/icons/192.png' })));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(windows => {
    const open = windows.find(client => new URL(client.url).pathname.startsWith('/account'));
    return open ? open.focus() : self.clients.openWindow('/account');
  }));
});
