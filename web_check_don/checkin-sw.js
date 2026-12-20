'use strict';
// The site-wide PWA replaces the pilot. Retire only this registration and its cache.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  try{const keys=await caches.keys();await Promise.all(keys.filter(key=>key.startsWith('nc-checkin-pwa-static-')).map(key=>caches.delete(key)));}catch{}
  await self.registration.unregister();
})()));
