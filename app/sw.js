/* Biblia — PWA Service Worker (離線快取引擎)
 *
 * 兩個快取分開管理：
 *   SHELL_CACHE  介面外殼（HTML/CSS/JS、首頁小資料）。每次發佈改版號；
 *                採 stale-while-revalidate：先給快取秒開，背景再更新。
 *   DATA_CACHE   經文分層、Strong 索引與字典。內容固定不變，
 *                採 cache-first、永不背景重抓，且外殼改版時「不」清除，
 *                讀過的書卷與預存的和合本一直留著。經文資料真的重建時才改它的版號。
 */
const SHELL_CACHE = 'biblia-shell-v71';
const DATA_CACHE = 'biblia-data-v1';
const MAPS_CACHE = 'biblia-maps-v55';
const FONT_CACHE = 'biblia-fonts-v1';
const KEEP = [SHELL_CACHE, DATA_CACHE, MAPS_CACHE, FONT_CACHE];

// 只預存首屏必要的小檔；研經導讀等大型參考資料改為用到時才進快取
// 頁面以 ?v=NN 引用的檔案要以「同一網址」預存，否則 staleWhileRevalidate 的精確比對永遠不命中
const ASSET_V = '67';
const MAP_UI = ['./map-view.js','./map-view.css','./style.css','./reader.js','./architecture-page.js',
  './data/geography_atlas_renderer.js','./data/jesus_footsteps_map.js'];
const VERSIONED = [
  './map-view.js',
  './map-view.css',
  './style.css',
  './architecture.css',
  './architecture.js',
  './architecture-page.js',
  './architecture-viewer.js',
  './learning.css',
  './reader.js',
  './learning_engine.js',
  './memory.js',
  './challenge.js',
  './data/challenge_data.js',
  './data/books.js',
  './data/memory_777.js',
  './data/plan_2026_q4.js',
  './data/plan_2026_q3.js',
  './data/plan_su101_2026.js',
  './data/golden_verses.js',
  './data/morph_codes.js',
  './data/bible_chronology.js',
  './data/ref_infographics.js',
  './data/knowledge_base.js',
  './data/word_studies.js',
  './data/bible_geography_dem.js',
  './data/bible_geography_atlas.js',
  './data/trajectory_routes.js',
  './data/geography_atlas_renderer.js',
  './data/jesus_red_letter.js',
  './data/jesus_footsteps_routes.js',
  './data/jesus_footsteps_map.js',
  './data/jesus_footsteps_data.js',
  './data/jesus_footsteps_renderer.js'
];
const SHELL_ASSETS = [
  './',
  './index.html',
  './architecture.html',
  './challenge.html',
  './memory.html',
  './book_guide.html',
  './schedule.html',
  './manifest.json',
  './icons/icon.svg',
  './data/hermeneutics_guide.js'
].concat(VERSIONED.map((u) => u + '?v=' + (MAP_UI.includes(u) ? '71' : u.startsWith('./architecture') ? '70' : ASSET_V)));

const DATA_PATH = /\/data\/(text|words)\/|\/data\/strong_(index|dict)_/;
const MAPS_PATH = /\/assets\/maps\//;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      // cache: 'reload' 繞過瀏覽器 HTTP 快取，確保存進來的是這一版的檔案
      .then(async (cache) => {
        // 逐檔存入：網路不穩時單一檔案失敗不可讓整個更新作廢，否則使用者會一直停在舊版
        await Promise.allSettled(SHELL_ASSETS.map(async (u) => {
          const req = new Request(u, { cache: 'reload' });
          const res = await fetch(req);
          if (res.ok) await cache.put(u, res);
        }));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // 舊版（biblia-cache-vNN）的頁面還在跑舊 reader.js，會去抓已移除的整卷檔；升級後重新整理一次即可
    const fromLegacy = names.some((n) => n.indexOf('biblia-cache-') === 0);
    await Promise.all(names.filter((n) => KEEP.indexOf(n) === -1).map((n) => caches.delete(n)));
    await self.clients.claim();
    if (fromLegacy) {
      const wins = await self.clients.matchAll({ type: 'window' });
      wins.forEach((c) => { if ('navigate' in c) c.navigate(c.url).catch(() => {}); });
    }
  })());
});

function putIfOk(cacheName, req, res) {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(cacheName).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
}

async function cacheFirst(cacheName, req) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  return putIfOk(cacheName, req, await fetch(req));
}

/* 頁面（HTML）網路優先：連得上就一定是最新版；逾時或離線才用快取 */
async function networkFirstPage(req) {
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 4000));
  const network = fetch(req, { cache: 'no-cache' }).then((res) => putIfOk(SHELL_CACHE, req, res)).catch(() => null);
  const res = await Promise.race([network, timeout]);
  if (res) return res;
  const hit = await caches.match(req, { ignoreSearch: true }) || await caches.match('./index.html');
  if (hit) return hit;
  return (await network) || Response.error();
}

async function staleWhileRevalidate(req, event) {
  // 帶版本號的檔案只接受同版本快取；離線時才退回任何版本
  const hit = await caches.match(req, { ignoreSearch: !new URL(req.url).searchParams.has('v') });
  const network = fetch(req).then((res) => putIfOk(SHELL_CACHE, req, res));
  if (hit) {
    event.waitUntil(network.catch(() => {}));
    return hit;
  }
  try {
    return await network;
  } catch (err) {
    const anyVersion = await caches.match(req, { ignoreSearch: true });
    if (anyVersion) return anyVersion;
    if (req.mode === 'navigate') {
      const shell = await caches.match('./index.html');
      if (shell) return shell;
    }
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (DATA_PATH.test(url.pathname)) {
      event.respondWith(cacheFirst(DATA_CACHE, req));
    } else if (MAPS_PATH.test(url.pathname)) {
      event.respondWith(cacheFirst(MAPS_CACHE, req));
    } else {
      event.respondWith(req.mode === 'navigate' ? networkFirstPage(req) : staleWhileRevalidate(req, event));
    }
    return;
  }

  // Google 字型：字型檔網址帶雜湊、內容永不變，cache-first；樣式表則背景更新
  if (url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(FONT_CACHE, req));
  } else if (url.hostname === 'fonts.googleapis.com') {
    event.respondWith(caches.open(FONT_CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      const network = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
      if (hit) { event.waitUntil(network.catch(() => {})); return hit; }
      return network;
    }));
  }
});

/* 頁面閒置時送來 { type: 'WARM', urls }：在背景把整本和合本存進 DATA_CACHE，
 * 一次兩個、已存在的跳過，不跟使用者正在讀的章節搶頻寬。 */
async function warm(urls) {
  const cache = await caches.open(DATA_CACHE);
  const queue = urls.map((u) => new URL(u, self.registration.scope).href);
  async function worker() {
    while (queue.length) {
      const u = queue.shift();
      try {
        if (await cache.match(u)) continue;
        const res = await fetch(u);
        if (res.ok) await cache.put(u, res);
      } catch (e) { /* 斷線就下次再補 */ }
    }
  }
  await Promise.all([worker(), worker()]);
}

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'WARM' && Array.isArray(msg.urls)) event.waitUntil(warm(msg.urls));
});
