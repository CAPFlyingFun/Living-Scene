/* Living Scene · service worker
   Makes the app work offline. Every file below is saved on install.
   Bump VERSION with each release: the new worker installs, takes over,
   and the page reloads once onto the new version. */
const VERSION = "2.9.4";
const CACHE = "living-scene-v" + VERSION;
const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/areas2d.js",
  "js/core.js",
  "js/editor2d.js",
  "js/export.js",
  "js/handles2d.js",
  "js/library.js",
  "js/mesh2d.js",
  "js/motion2d.js",
  "js/numinput.js",
  "js/pwa.js",
  "js/render2d.js",
  "js/scene.js",
  "js/stage3d.js",
  "js/storage.js",
  "js/transport.js",
  "js/undo.js",
  "js/view2d.js",
  "js/viewport.js",
  "js/water.js",
  "js/sky.js",
  "js/texture/tex-core.js",
  "js/texture/tex-engine.js",
  "js/texture/tex-big.js",
  "js/texture/tex-export.js",
  "js/texture/tex-send.js",
  "js/texture/tex-sky.js",
  "js/texture/tex-look.js",
  "js/texture/tex-store.js",
  "js/texture/tex-ui.js",
  "js/texture/tex-worker.js",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "vendor/gifenc/gifenc.esm.js",
  "vendor/three/three.module.min.js",
  "vendor/three/addons/controls/OrbitControls.js",
  "vendor/three/addons/controls/TransformControls.js",
  "vendor/three/addons/loaders/GLTFLoader.js",
  "vendor/three/addons/utils/BufferGeometryUtils.js",
  "vendor/mp4-muxer/mp4-muxer.mjs"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("living-scene-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// cache first (fast + offline); anything not cached is fetched and kept for next time
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => req.mode === "navigate" ? caches.match("index.html") : Response.error());
    })
  );
});
