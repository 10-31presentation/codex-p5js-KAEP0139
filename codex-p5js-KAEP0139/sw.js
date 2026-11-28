const cachePrefix = "hibi-planner-shell-";
const cacheName = cachePrefix + "v18";
const pageUrl = new URL("index.html", self.registration.scope).href;
const assets = [
  "index.html",
  "style.css",
  "sketch.js",
  "manifest.webmanifest",
  "icons/planner-180.png",
  "icons/planner-192.png",
  "icons/planner-512.png",
].map((path) => new URL(path, self.registration.scope).href);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(
    assets.map((url) => new Request(url, { cache: "reload" })),
  )));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const isAppPage = request.mode === "navigate" &&
    (url.pathname === new URL(self.registration.scope).pathname ||
      url.pathname === new URL(pageUrl).pathname) &&
    url.origin === self.location.origin;
  if (!isAppPage && !assets.includes(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(isAppPage ? pageUrl : request);
    return cached ?? fetch(request);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const planner = windows.find((client) => client.url.startsWith(self.registration.scope));
    return planner ? planner.focus() : self.clients.openWindow(self.registration.scope);
  })());
});
