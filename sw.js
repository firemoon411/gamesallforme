/* 离线缓存（service worker）
 * - 放在网站根目录，作用范围就是整个站（GitHub Pages 上是 /gamesallforme/）。
 * - 安装时把下面 FILES 里的文件全部缓存，之后断网也能打开所有游戏。
 * - 网页（HTML）优先走网络，拿不到再用缓存；css/js/图片先用缓存，同时在后台更新。
 * - 改了文件后把 VERSION 加 1：新版本安装时会重新下载全部文件，并删掉旧缓存。
 * - 新增游戏时，把它的文件加进 FILES，并把 VERSION 加 1。
 */
var VERSION = 'v1';
var CACHE = 'gaf-' + VERSION;

var GAMES = {
  sudoku: 'sudoku.js', blocks: 'blocks.js', snake: 'snake.js', merge: 'merge.js',
  stack: 'stack.js', match: 'match.js', pairs: 'pairs.js', memory: 'memory.js', klotski: 'klotski.js'
};
var FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'assets/home.css', 'assets/layout.css', 'assets/layout.js', 'assets/pwa.js',
  'assets/icons/icon.svg', 'assets/icons/favicon-32.png', 'assets/icons/apple-touch-icon.png',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/maskable-192.png', 'assets/icons/maskable-512.png'
];
Object.keys(GAMES).forEach(function (g) {
  var d = 'games/' + g + '/';
  FILES.push(d, d + 'index.html', d + 'style.css', d + GAMES[g]);
});

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache: 'reload' 绕过浏览器 HTTP 缓存，确保拿到的是最新文件
    return Promise.all(FILES.map(function (f) {
      return fetch(new Request(f, { cache: 'reload' })).then(function (r) {
        if (!r.ok) throw new Error(f + ' ' + r.status);
        return c.put(f, r);
      });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) {
      return k.indexOf('gaf-') === 0 && k !== CACHE;
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function putCopy(req, res) {
  if (res && res.ok && res.type === 'basic') {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  var isPage = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') !== -1;
  if (isPage) {
    // 网页：网络优先（3 秒超时），失败用缓存，再不行回首页
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      function fromCache() {
        return caches.match(req, { ignoreSearch: true }).then(function (r) {
          return r || caches.match('./');
        });
      }
      var timer = setTimeout(function () {
        fromCache().then(function (r) { if (r && !done) { done = true; resolve(r); } });
      }, 3000);
      fetch(req).then(function (res) {
        putCopy(req, res);
        if (!done) { done = true; clearTimeout(timer); resolve(res); }
      }).catch(function () {
        clearTimeout(timer);
        fromCache().then(function (r) {
          if (!done) { done = true; resolve(r || Response.error()); }
        });
      });
    }));
    return;
  }

  // 其它文件：先用缓存，后台更新
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (cached) {
    var net = fetch(req).then(function (res) { return putCopy(req, res); });
    if (cached) { net.catch(function () {}); return cached; }
    return net;
  }));
});
