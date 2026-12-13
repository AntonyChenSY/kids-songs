// Service Worker：讓網站可安裝到手機、播過的歌沒有網路也能聽
// 更新網頁程式時，把版本號加 1，家長端就會換成新版
const VERSION = 'v3';                                    // 程式版本
const SHELL = 'shell-' + VERSION;                        // 網頁本體的快取名稱
const AUDIO = 'audio-v1';                                // 音檔快取名稱（不隨版本清除）
const SHELL_FILES = [                                    // 網頁本體檔案清單
  './',                                                  // 首頁
  'index.html',                                          // 主畫面
  'manifest.webmanifest',                                // 安裝設定
  'icons/icon-192.png',                                  // 圖示
  'icons/icon-512.png',                                  // 大圖示
  'icons/apple-touch-icon.png'                           // iPhone 圖示
];

// 安裝：先把網頁本體存起來
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES))); // 存入快取
  self.skipWaiting();                                    // 新版立即生效
});

// 啟用：刪除舊版網頁快取
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(              // 取得所有快取
      keys.filter(k => k.startsWith('shell-') && k !== SHELL) // 找出舊版
          .map(k => caches.delete(k))                    // 刪除
    )).then(() => self.clients.claim())                  // 立即接管已開啟的頁面
  );
});

// 攔截網路請求
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);                    // 解析網址
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 只處理本站 GET
  if (url.pathname.endsWith('songs.json')) {             // 歌曲清單：先上網拿最新，失敗才用快取
    e.respondWith(
      fetch(e.request).then(r => {                       // 上網取得
        const copy = r.clone();                          // 複製一份
        caches.open(SHELL).then(c => c.put('songs.json', copy)); // 存入快取
        return r;                                        // 回傳最新清單
      }).catch(() => caches.match('songs.json'))         // 沒網路時用快取
    );
    return;
  }
  if (url.pathname.includes('/video/')) return;          // 影片檔案大，不存快取，直接上網播放
  if (url.pathname.includes('/audio/') || url.pathname.includes('/acc/')) { // 範唱與伴奏
    e.respondWith(serveAudio(e, url));                   // 交給音檔處理函式
    return;
  }
  e.respondWith(                                         // 其他檔案：先用快取，沒有才上網
    caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))
  );
});

// 音檔處理：有快取就從快取播，沒有就上網播並在背景存一份
async function serveAudio(e, url) {
  const key = url.origin + url.pathname;                 // 快取用的網址（去掉參數）
  const cache = await caches.open(AUDIO);                // 開啟音檔快取
  const hit = await cache.match(key);                    // 查詢是否已存
  if (!hit) {                                            // 還沒存過
    e.waitUntil(                                         // 背景下載完整檔案
      fetch(key).then(r => { if (r.ok) return cache.put(key, r); }).catch(() => {})
    );
    return fetch(e.request);                             // 這次直接上網播放
  }
  const range = e.request.headers.get('range');          // iPhone 會分段要求音檔
  if (!range) return hit;                                // 沒有分段要求就回傳整個檔案
  const buf = await hit.arrayBuffer();                   // 讀出完整檔案
  const m = /bytes=(\d*)-(\d*)/.exec(range);             // 解析要求的範圍
  const total = buf.byteLength;                          // 檔案大小
  let start = m && m[1] ? parseInt(m[1], 10) : 0;        // 起點
  let end = m && m[2] ? parseInt(m[2], 10) : total - 1;  // 終點
  if (m && !m[1] && m[2]) { start = total - parseInt(m[2], 10); end = total - 1; } // 處理「最後 N bytes」格式
  end = Math.min(end, total - 1);                        // 終點不超過檔案大小
  return new Response(buf.slice(start, end + 1), {       // 回傳指定範圍
    status: 206,                                         // 部分內容
    headers: {
      'Content-Type': 'audio/mp4',                       // m4a 格式
      'Content-Range': `bytes ${start}-${end}/${total}`, // 範圍資訊
      'Content-Length': String(end - start + 1),         // 本次長度
      'Accept-Ranges': 'bytes'                           // 支援分段
    }
  });
}
