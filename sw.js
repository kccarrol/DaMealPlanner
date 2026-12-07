// Bump this version whenever you change the app files, so phones pick up the update.
// It must match <meta name="app-version"> in index.html and APP_VERSION in app.js.
const CACHE = "meal-planner-v10";
const SHELL = ["./", "./index.html", "./app.js", "./foodList.js", "./foods.js", "./store.js", "./pantry.js", "./starterRecipes.js", "./recipes.js", "./planner.js", "./shopping.js", "./share.js", "./week.js", "./manifest.webmanifest",
  "./fonts/inter.woff2", "./fonts/space-grotesk.woff2",
  "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png"];

// Install: fetch every file fresh from the server ({cache: "reload"} skips the browser's own
// short-term cache), so a new version is never stored alongside leftovers from the old one.
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The app's own files: network first (checking with the server every time, which is quick when
// nothing changed), so all files come from the same version; the saved copy is used offline or
// when the connection is too slow (in the store, say). Fonts never change: saved copy first.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const save = res => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  };
  const cached = () => caches.match(e.request, { ignoreSearch: true })
    .then(r => r || (e.request.mode === "navigate" ? caches.match("./index.html") : undefined));
  if (url.pathname.endsWith(".woff2")) { e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(save))); return; }
  e.respondWith(new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done && r) { done = true; resolve(r); } };
    // On a weak signal, don't keep anyone waiting: after 3 s use the saved copy if there is one.
    const timer = setTimeout(() => cached().then(finish), 3000);
    fetch(e.request, { cache: "no-cache" }).then(save)
      .then(r => { clearTimeout(timer); r.ok ? finish(r) : cached().then(c => finish(c || r)); })
      .catch(() => { clearTimeout(timer); cached().then(c => { if (c) finish(c); else if (!done) { done = true; resolve(Response.error()); } }); });
  }));
});
