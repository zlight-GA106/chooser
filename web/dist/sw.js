/* Static app shell stays on device; user banks and answers never leave IndexedDB.
 * AI endpoints are POST-only and deliberately excluded from every cache path. */
var VERSION = 'chooser-shell-1.6.4-picker';
var FILES = ['./index.html', './help.html', './example.xml?v=1.6.4', './example.csv?v=1.6.4', './fill-blank-example.xml?v=1.6.4', './ai-prompt.txt?v=1.6.4', './default.xml?v=1.6.4', './guide.json?v=1.6.4', './style.css?v=1.6.4-picker', './ai-style.css?v=1.6.4-picker', './core.js?v=1.6.4', './csv.js?v=1.6.4', './storage.js?v=1.6.4', './ai.js?v=1.6.4', './site.js?v=1.6.4', './app.js?v=1.6.4-picker', './icon.svg?v=1.6.4-picker', './icon.ico?v=1.6.4-picker', './manifest.webmanifest?v=1.6.4-picker', './icon-192.png?v=1.6.4-picker', './icon-512.png?v=1.6.4-picker'];
// Replace the whole scoped shell in one batch. If any download fails the old
// entries stay usable. Other sites' caches and IndexedDB are never cleared.
function refreshFiles() {
  return caches.open(VERSION).then(function (cache) {
    var urls = FILES.map(function (file) { return new URL(file, self.registration.scope).href; });
    return cache.addAll(urls.map(function (url) {
      return new Request(url, {cache:'reload', redirect:'error'});
    })).then(function () {
      return cache.keys().then(function (keys) {
        return Promise.all(keys.filter(function (request) {
          return request.url.indexOf(self.registration.scope) === 0 && urls.indexOf(request.url) < 0;
        }).map(function (request) { return cache.delete(request); }));
      });
    });
  });
}
self.addEventListener('install', function (event) {
  event.waitUntil(refreshFiles());
});
self.addEventListener('message', function (event) {
  if (event.data === 'activate-shell') event.waitUntil(self.skipWaiting());
  if (event.data === 'refresh-shell' && event.ports[0]) {
    var port = event.ports[0];
    event.waitUntil(refreshFiles().then(function () { port.postMessage('ready'); },
      function () { port.postMessage('failed'); }));
  }
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key.indexOf('chooser-shell-') === 0 && key !== VERSION; }).map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.cache === 'reload' || request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  var scope = self.registration.scope;
  if (request.url.indexOf(scope) !== 0) return;
  var path = new URL(request.url).pathname;
  // site-config.js is deployer-editable and must always be revalidated.
  if (path.indexOf('/site-config.js') >= 0) return;
  if (request.mode === 'navigate') {
    var base = new URL(scope).pathname;
    if (path !== base && path !== base + 'index.html' && path !== base + 'help.html') return;
    var document = path === base + 'help.html' ? './help.html' : './index.html';
    event.respondWith(caches.open(VERSION).then(function (cache) { return cache.match(document); }).then(function (response) { return response || fetch(request); }));
    return;
  }
  // Only cache our static files. Never cache APIs, authentication, AI payloads or unrelated hosts.
  if (!/\/(?:index\.html|help\.html|ai-style\.css|style\.css|core\.js|csv\.js|storage\.js|ai\.js|site\.js|app\.js|default\.xml|example\.xml|example\.csv|fill-blank-example\.xml|guide\.json|ai-prompt\.txt|icon(?:-192\.png|-512\.png|\.ico|\.svg)|manifest\.webmanifest)$/.test(path)) return;
  event.respondWith(caches.open(VERSION).then(function (cache) {
      return cache.match(request, { ignoreSearch: true }).then(function (response) {
      if (response) return response;
      return fetch(request).then(function (fresh) { if (fresh.ok && fresh.type === 'basic') cache.put(request, fresh.clone()); return fresh; });
    });
  }));
});
