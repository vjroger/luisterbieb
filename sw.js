/* Luisterbieb service worker: app offline starten + audio van Google Drive streamen met het inlogtoken. */
const VERSION = 'lb-5';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac',
  ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' };

let tok = null, tokExp = 0;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('lb-') && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'token') { tok = e.data.token; tokExp = e.data.exp || Date.now() + 50 * 60e3; }
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  const m = u.pathname.match(/\/stream\/([^/]+)\/(\d+)\/([^/]+)$/);
  if (m) { e.respondWith(stream(e.request, m[1], +m[2], decodeURIComponent(m[3]))); return; }
  if (e.request.method !== 'GET') return;
  // app-bestanden: eerst netwerk (updates), anders uit de cache
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });  // altijd hervalideren: html en js blijven bij elkaar passen
      if (r.ok && SHELL.some(s => u.pathname.endsWith('/' + s.replace('./', '')))) (await caches.open(VERSION)).put(e.request, r.clone());
      return r;
    } catch (err) {
      const c = await caches.match(e.request, { ignoreSearch: true });
      if (c) return c;
      throw err;
    }
  })());
});

function ask(client, force) {
  return new Promise(res => {
    const ch = new MessageChannel();
    const to = setTimeout(() => res(null), 8000);
    ch.port1.onmessage = ev => { clearTimeout(to); res(ev.data && ev.data.token ? ev.data : null); };
    client.postMessage({ type: 'need-token', force }, [ch.port2]);
  });
}

async function getToken(force) {
  if (!force && tok && tokExp > Date.now() + 30e3) return tok;
  const cl = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of cl) {
    const t = await ask(c, force);
    if (t) { tok = t.token; tokExp = t.exp || Date.now() + 50 * 60e3; return tok; }
  }
  return force ? null : tok;
}

async function stream(req, id, size, name) {
  const range = req.headers.get('range');
  const ext = (name.split('.').pop() || '').toLowerCase();
  for (let a = 0; a < 2; a++) {
    const t = await getToken(a > 0);
    if (!t) return new Response('niet ingelogd', { status: 401 });
    const h = { Authorization: 'Bearer ' + t };
    if (range) h.Range = range;
    let r;
    try {
      r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media', { headers: h });
    } catch (err) {
      return new Response('netwerkfout', { status: 504 });
    }
    if ((r.status === 401 || r.status === 403) && a === 0) continue;
    const H = new Headers({ 'content-type': MIME[ext] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
    const len = r.headers.get('content-length');
    if (len) H.set('content-length', len);
    let cr = r.headers.get('content-range');
    if (r.status === 206 && !cr && range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        const s = +m[1];
        const end = len ? s + (+len) - 1 : (m[2] ? +m[2] : size - 1);
        cr = `bytes ${s}-${end}/${size}`;
      }
    }
    if (cr) H.set('content-range', cr);
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: H });
  }
  return new Response('geen toegang', { status: 401 });
}
