'use strict';
// The service worker controls ONLY checkin_khach_hang.html, not the entire site.
const PREFIX = 'nc-checkin-pwa-static-';
const CACHE = PREFIX + 'v1';
const STATIC = new Map([
  ['/css/checkin_khach_hang.css?v=20261219-ui-v2', 'text/css'],
  ['/css/page_nav.css?v=20261220-nav1', 'text/css'],
  ['/css/checkin-pwa.css?v=20261220-pwa1', 'text/css'],
  ['/icons/checkin-180.png', 'image/png'],
  ['/icons/checkin-192.png', 'image/png'],
  ['/icons/checkin-512.png', 'image/png'],
  ['/icons/checkin-maskable-512.png', 'image/png']
]);
const isSafeStatic = (response, type) => response.ok && !response.redirected &&
  (response.headers.get('Content-Type') || '').toLowerCase().startsWith(type);
async function fetchStatic(path, type, cache) {
  const url = new URL(path, self.location.origin).href;
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', cache: 'no-cache' });
  if (isSafeStatic(response, type)) {
    try { await cache.put(url, response.clone()); } catch {}
  }
  return response;
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      await Promise.allSettled([...STATIC].map(([path, type]) => fetchStatic(path, type, cache)));
    } catch {}
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    } catch {}
    await self.clients.claim();
  })());
});
function offlinePage() {
  return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Check-in — Mất kết nối</title><body style="background:#0b1020;color:#eef4ff;font:16px system-ui;margin:0;padding:32px 20px"><main style="max-width:430px;margin:10vh auto"><h1>Chưa có kết nối mạng</h1><p>Vui lòng kết nối internet để đăng nhập, lấy GPS và thực hiện check-in. Dữ liệu khách hàng không được lưu ngoại tuyến.</p><a style="color:#74e7d2" href="/checkin_khach_hang.html?pwa=checkin">Thử lại</a></main></body></html>', {
    status: 503, headers: { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && url.pathname === '/checkin_khach_hang.html') {
    // Never serve cached authenticated HTML. Forward actual redirects and server errors.
    event.respondWith(fetch(req, {cache: 'no-store'}).catch(() => offlinePage()));
    return;
  }
  const path = url.pathname + url.search;
  const type = STATIC.get(path);
  if (!type) return;
  event.respondWith((async () => {
    let cache;
    try {
      cache = await caches.open(CACHE);
      const cached = await cache.match(url.href);
      if (cached && isSafeStatic(cached, type)) return cached;
    } catch {}
    if (!cache) return fetch(req);
    return fetchStatic(path, type, cache);
  })());
});
