// 只缓存计划与番茄的静态资源。工作台 API、用户内容和 GitHub 请求不经过缓存。
const base = self.registration.scope;
// Several GitHub Pages projects can share one origin. Never clear another project's cache.
const cachePrefix = 'stack-pomo-shell:' + base + ':';
const cacheName = cachePrefix + '5';
const assets = ['index.html','manifest.json','style.css','icon-192.png','icon-512.png',
  ...['index','view','storage','model','timer','stats','decks','review','fsrs'].map(name => '' + name + '.js')]
  .map(path => new URL(path,base).href);
self.addEventListener('install',event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate',event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(base)) return;
  const url = new URL(request.url);
  const home = request.mode==='navigate' && (url.pathname === new URL(base).pathname ||
    url.pathname === new URL('index.html',base).pathname);
  if (!home && !assets.includes(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok && !home) await cache.put(request,response.clone()).catch(()=>{});
      return response;
    } catch {
      return await cache.match(home ? assets[0] : request) || Response.error();
    }
  })());
});
