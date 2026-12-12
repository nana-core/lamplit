const PAGE = 'dd-page-3';
const ASSETS = 'dd-assets-3';
const FIXED = new Set(['/manifest.webmanifest', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/avatar-dd.svg', '/avatar-nana.svg']);
const OLD_MS = 14 * 24 * 3600 * 1000;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k !== PAGE && k !== ASSETS);
    for (const k of old) await caches.delete(k);
    await self.clients.claim();
    if (old.some((k) => k.startsWith('dd-page-'))) for (const c of await self.clients.matchAll({type: 'window'})) if ('navigate' in c) c.navigate(c.url).catch(() => {});
  })());
});

const keep = (res) => res && res.ok && res.status === 200 && res.type === 'basic';

async function page(e) {
  const cache = await caches.open(PAGE);
  const had = await cache.match('/');
  const shown = had ? had.clone().text() : null;
  const net = fetch(e.request).then(async (res) => {
    if (!keep(res)) return res;
    const text = await res.clone().text();
    const old = shown !== null ? await shown : null;
    await cache.put('/', res.clone());
    if (old !== null && old !== text) { await prepare(text); await tell({type: 'dd-new-build'}); }
    return res;
  });
  if (had) { e.waitUntil(net.catch(() => {})); return had; }
  return net;
}

async function tell(msg) {
  for (const c of await self.clients.matchAll({type: 'window'})) { try { c.postMessage(msg); } catch {  } }
}

async function fresh(e, key) {
  const cache = await caches.open(PAGE);
  const had = await cache.match(key);
  const net = fetch(e.request).then(async (res) => {
    if (!keep(res)) return res;
    await cache.put(key, res.clone());
    return res;
  });
  if (had) { e.waitUntil(net.catch(() => {})); return had; }
  return net;
}

async function prepare(html) {
  const cache = await caches.open(ASSETS);
  const names = new Set([...html.matchAll(/\/assets\/[\w.-]+\.(?:js|css)/g)].map((m) => m[0]));
  for (const n of names) {
    if (await cache.match(n)) continue;
    try { const res = await fetch(n); if (keep(res)) await cache.put(n, res); } catch {  }
  }
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (names.has(path)) continue;
    const res = await cache.match(req);
    const at = Date.parse(res?.headers.get('date') ?? '');
    if (!(at > Date.now() - OLD_MS)) await cache.delete(req);
  }
}

async function hashed(e) {
  const cache = await caches.open(ASSETS);
  const had = await cache.match(e.request, {ignoreSearch: true});
  if (had) return had;
  const res = await fetch(e.request);
  if (keep(res)) e.waitUntil(cache.put(e.request, res.clone()).catch(() => {}));
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  if (req.mode === 'navigate' && (p === '/' || p === '/index.html')) return e.respondWith(page(e));
  if (p.startsWith('/assets/')) return e.respondWith(hashed(e));
  if (p.startsWith('/theme/') || FIXED.has(p)) return e.respondWith(fresh(e, p));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const title = typeof d.title === 'string' && d.title ? d.title : 'DD';
  const body = typeof d.body === 'string' ? d.body : '';
  const tag = typeof d.tag === 'string' && d.tag ? d.tag : 'dd';
  e.waitUntil(self.registration.showNotification(title, {body, tag, renotify: true, icon: '/icon-192.png', data: {url: '/'}}));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const w of wins) if ('focus' in w) return w.focus();
    return self.clients.openWindow('/');
  })());
});
