/* Luisterbieb lezer: ebooks (epub, pdf, docx, rtf, txt) van Drive openen, tonen en laten voorlezen
   met de stemmen van het toestel (Web Speech API). Positie wordt per boek bewaard en gesynchroniseerd. */
'use strict';
const Reader = (() => {
  const SUPPORTED = new Set(['epub', 'pdf', 'docx', 'rtf', 'txt', 'htm', 'html', 'mobi', 'azw3', 'azw', 'prc']);
  let book = null;           // { it, chapters: [{ title, paras: [] }] }
  let ci = 0, pi = 0;        // hoofdstuk, alinea
  let speaking = false, utt = null, chunkQ = [], rate = +LS.get('lb_ttsrate', 1), voiceName = LS.get('lb_voice', '');
  const synth = window.speechSynthesis;

  /* ---------- zip (voor epub en docx) zonder bibliotheek ---------- */
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Invalid zip file');
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = new Map();
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      files.set(name, { method, csize, lho });
      p += 46 + nl + xl + cl;
    }
    return {
      names: [...files.keys()],
      async text(name) {
        const f = files.get(name) || files.get(decodeURIComponent(name));
        if (!f) return null;
        const start = f.lho + 30 + dv.getUint16(f.lho + 26, true) + dv.getUint16(f.lho + 28, true);
        const raw = u8.subarray(start, start + f.csize);
        if (f.method === 0) return dec.decode(raw);
        const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return await new Response(s).text();
      }
    };
  }

  /* ---------- tekst uit html halen, per alinea ---------- */
  const BLOCK = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,dd,dt,td,div';
  function htmlParas(html, type = 'application/xhtml+xml') {
    let doc = new DOMParser().parseFromString(html, type);
    if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(html, 'text/html');
    const body = doc.body || doc.documentElement;
    body.querySelectorAll('script,style,nav').forEach(e => e.remove());
    const out = [];
    const blocks = [...body.querySelectorAll(BLOCK)].filter(e => !e.querySelector(BLOCK));
    if (!blocks.length) { const t = clean(body.textContent); if (t) out.push(t); return { title: '', paras: out }; }
    for (const b of blocks) { const t = clean(b.textContent); if (t) out.push(t); }
    const h = body.querySelector('h1,h2,h3');
    return { title: h ? clean(h.textContent).slice(0, 80) : '', paras: out };
  }
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();

  async function parseEpub(buf) {
    const z = await unzip(buf);
    const cont = await z.text('META-INF/container.xml');
    const opfPath = /full-path="([^"]+)"/.exec(cont || '')?.[1] || z.names.find(n => n.endsWith('.opf'));
    const opf = new DOMParser().parseFromString(await z.text(opfPath), 'application/xml');
    const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const man = new Map([...opf.getElementsByTagName('item')].map(i => [i.getAttribute('id'), i.getAttribute('href')]));
    const chapters = [];
    for (const ref of opf.getElementsByTagName('itemref')) {
      const href = man.get(ref.getAttribute('idref'));
      if (!href) continue;
      const path = normPath(base + href.split('#')[0]);
      const html = await z.text(path);
      if (!html) continue;
      const c = htmlParas(html);
      if (c.paras.join('').length < 40) continue;   // omslag, lege pagina's
      chapters.push({ title: c.title || 'Chapter ' + (chapters.length + 1), paras: c.paras });
    }
    return chapters;
  }
  function normPath(p) { const o = []; for (const s of p.split('/')) { if (s === '..') o.pop(); else if (s !== '.') o.push(s); } return o.join('/'); }

  async function parseDocx(buf) {
    const z = await unzip(buf);
    const x = new DOMParser().parseFromString(await z.text('word/document.xml'), 'application/xml');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const paras = [...x.getElementsByTagNameNS(W, 'p')].map(p => clean([...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join(''))).filter(Boolean);
    return split(paras);
  }
  function parseRtf(txt) {
    const t = txt.replace(/\\'([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\u(-?\d+)\??/g, (m, n) => String.fromCharCode(n < 0 ? +n + 65536 : +n))
      .replace(/\\par[d]?\b/g, '\n').replace(/\{\\\*[^{}]*\}/g, '').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
    return split(t.split(/\n+/).map(clean).filter(Boolean));
  }
  function split(paras, size = 60) {  // lange teksten zonder hoofdstukken in stukken van 60 alinea's
    const ch = [];
    for (let i = 0; i < paras.length; i += size) ch.push({ title: 'Part ' + (ch.length + 1), paras: paras.slice(i, i + size) });
    return ch;
  }
  let pdfjs = null;
  async function parsePdf(buf) {
    if (!pdfjs) {
      pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';
    }
    const doc = await pdfjs.getDocument({ data: buf, cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/cmaps/', cMapPacked: true,
      standardFontDataUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/standard_fonts/' }).promise;
    const chapters = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      // regels samenvoegen tot alinea's: nieuwe alinea bij een grote sprong omlaag of een lege regel
      const paras = []; let cur = '', lastY = null, lastH = 10;
      for (const i of tc.items) {
        if (!('str' in i)) continue;
        const y = i.transform[5], h = Math.abs(i.transform[3]) || lastH;
        if (lastY !== null && Math.abs(lastY - y) > h * 1.8 && cur.trim()) { paras.push(clean(cur)); cur = ''; }
        cur += (cur && !cur.endsWith('-') ? ' ' : '') + i.str; if (i.hasEOL) cur += ' ';
        lastY = y; lastH = h;
      }
      if (clean(cur)) paras.push(clean(cur));
      if (paras.length) chapters.push({ title: 'Page ' + n, paras });
    }
    pdfDoc = doc;
    // onleesbare tekst (lettertypen zonder tekenkoppeling of een scan): dan alleen de pagina's tonen
    const all = chapters.flatMap(c => c.paras).join(' ').slice(0, 20000);
    const letters = (all.match(/[a-zà-ÿ]/gi) || []).length;
    if (!chapters.length || letters < all.replace(/\s/g, '').length * 0.6) return [];
    return chapters;
  }
  let pdfDoc = null;

  /* ---------- pdf als pagina's (zoals het boek eruitziet; ook voor scans) ---------- */
  let pageObs = null;
  async function renderPages(startPage) {
    const box = $('#rdText');
    box.classList.add('pages');
    if (pageObs) pageObs.disconnect();
    const n = pdfDoc.numPages;
    const targetPg = Math.min(n, Math.max(1, Math.round(+(startPage || 1))));
    const first = await pdfDoc.getPage(1);
    const vp1 = first.getViewport({ scale: 1 });
    const bodyPg = n >= 2 ? await pdfDoc.getPage(targetPg > 1 ? targetPg : 2) : first;
    const vpBody = bodyPg.getViewport({ scale: 1 });
    box.innerHTML = Array.from({ length: n }, (_, i) => {
      const vp = i === 0 ? vp1 : vpBody;
      return `<div class="pg" data-n="${i + 1}" style="aspect-ratio:${vp.width}/${vp.height}"><span>${i + 1}</span></div>`;
    }).join('');
    const W = Math.max(200, box.clientWidth - 8);
    const busy = new Set();
    pageObs = new IntersectionObserver(async ents => {
      for (const e of ents) {
        const el = e.target, k = +el.dataset.n;
        if (!e.isIntersecting) {  // ver uit beeld: canvas weggooien (geheugen van de telefoon)
          if (el.querySelector('canvas') && Math.abs(el.getBoundingClientRect().top) > box.clientHeight * 6) el.querySelector('canvas').remove();
          continue;
        }
        if (el.querySelector('canvas') || busy.has(k)) continue;
        busy.add(k);
        try {
          const pg = await pdfDoc.getPage(k);
          const vp0 = pg.getViewport({ scale: 1 });
          const sc = W / vp0.width * Math.min(2, devicePixelRatio || 1);
          const vp = pg.getViewport({ scale: sc });
          const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
          await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
          el.style.aspectRatio = `${vp0.width}/${vp0.height}`;
          el.append(cv);
        } catch (err) { /* pagina overslaan */ }
        busy.delete(k);
      }
    }, { root: box, rootMargin: '800px 0px' });
    box.querySelectorAll('.pg').forEach(el => pageObs.observe(el));
    const pgs = [...box.querySelectorAll('.pg')];
    $('#rdChap').textContent = targetPg > 1 ? `Page ${targetPg} of ${n}` : `${n} ${n === 1 ? 'page' : 'pages'}`;
    const jumpToTarget = () => {
      const tgt = box.querySelector(`.pg[data-n="${targetPg}"]`);
      if (tgt) box.scrollTop = Math.max(0, tgt.offsetTop - 4);
    };
    jumpToTarget();
    requestAnimationFrame(() => {
      jumpToTarget();
      if (targetPg > 1) savePage(targetPg, n);
    });
    box.onscroll = () => {  // welke pagina staat er nu in beeld (bovenste derde van het scherm)
      if (box.dataset.t) return; box.dataset.t = 1;
      setTimeout(() => { delete box.dataset.t; const y = box.scrollTop + box.clientHeight / 3; let lo = 0, hi = pgs.length - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pgs[mid].offsetTop <= y) lo = mid; else hi = mid - 1; }
        savePage(lo + 1, n); }, 400);
    };
  }
  let lastSaved = 0;
  function savePage(k, n) {
    if (!book) return;
    const p = S.pos[book.it.id] || {};
    S.pos[book.it.id] = { ...p, page: k, t: k - 1, d: n, at: Date.now(), book: 1, done: k >= n };
    $('#rdChap').textContent = `Page ${k} of ${n}`;
    touch();
  }

  /* ---------- mobi / azw3 (Kindle zonder DRM) ---------- */
  function palmdoc(src) {
    const out = [];
    for (let i = 0; i < src.length;) {
      const c = src[i++];
      if (c === 0 || (c >= 9 && c <= 0x7f)) out.push(c);
      else if (c <= 8) { for (let k = 0; k < c && i < src.length; k++) out.push(src[i++]); }
      else if (c >= 0xc0) out.push(32, c ^ 0x80);
      else { const v = (c << 8) | src[i++], dist = (v >> 3) & 0x7ff, len = (v & 7) + 3; for (let k = 0; k < len; k++) out.push(out[out.length - dist]); }
    }
    return Uint8Array.from(out);
  }
  function parseMobi(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    const nrec = dv.getUint16(76), off = i => dv.getUint32(78 + i * 8);
    const r0 = off(0);
    const comp = dv.getUint16(r0), count = dv.getUint16(r0 + 8), enc = dv.getUint16(r0 + 12);
    if (enc !== 0) throw new Error('This Kindle book is DRM-protected and cannot be opened.');
    if (comp === 17480) throw new Error('This Kindle book uses an unsupported compression format.');
    const isMobi = dec8(u8.subarray(r0 + 16, r0 + 20)) === 'MOBI';
    const hlen = isMobi ? dv.getUint32(r0 + 20) : 0;
    const codepage = isMobi ? dv.getUint32(r0 + 28) : 1252;
    const flags = isMobi && hlen >= 0xE4 ? dv.getUint16(r0 + 16 + 0xE2) : 0;
    const parts = [];
    for (let i = 1; i <= count && i < nrec; i++) {
      let rec = u8.subarray(off(i), i + 1 < nrec ? off(i + 1) : u8.length);
      rec = rec.subarray(0, rec.length - trailing(rec, flags));
      parts.push(comp === 2 ? palmdoc(rec) : rec);
    }
    const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    const html = new TextDecoder(codepage === 65001 ? 'utf-8' : 'windows-1252').decode(all);
    const chapters = [];
    for (const piece of html.split(/<mbp:pagebreak\s*\/?>/i)) {
      const c = htmlParas(piece, 'text/html');
      if (c.paras.join('').length < 40) continue;
      chapters.push({ title: c.title || 'Chapter ' + (chapters.length + 1), paras: c.paras });
    }
    return chapters.length > 1 ? chapters : split(chapters.flatMap(c => c.paras));
  }
  const dec8 = b => String.fromCharCode(...b);
  function trailing(rec, flags) {
    let num = 0, f = flags >> 1;
    while (f) {
      if (f & 1) {  // grootte van een extra stukje achteraan, achterstevoren gecodeerd
        let pos = rec.length - num, bit = 0, res = 0;
        while (pos > 0) { const v = rec[--pos]; res |= (v & 0x7f) << bit; bit += 7; if ((v & 0x80) || bit >= 28) break; }
        num += res;
      }
      f >>= 1;
    }
    if (flags & 1) num += (rec[rec.length - num - 1] & 3) + 1;
    return Math.min(num, rec.length);
  }

  async function load(it) {
    if (typeof DEV !== 'undefined' && DEV) {
      const dr = await fetch(`../luisterapp-index/new_books/${encodeURIComponent(it.id)}.${encodeURIComponent(it.ext)}`);
      if (dr.ok) {
        const buf = await dr.arrayBuffer();
        if (it.ext === 'epub') return parseEpub(buf);
        if (it.ext === 'pdf') return parsePdf(buf);
      }
    }
    const cache = await caches.open('lb-books');
    const key = new Request('./__book/' + it.id);
    let r = await cache.match(key);
    if (!r) {
      toast('Downloading book…', 6000);
      const d = await api(`drive/v3/files/${encodeURIComponent(it.id)}?alt=media`);
      const buf = await d.arrayBuffer();
      await cache.put(key, new Response(buf));
      r = new Response(buf);
    }
    const buf = await r.arrayBuffer();
    const u8 = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    const isPdf = u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
    const isZip = u8[0] === 0x50 && u8[1] === 0x4B;
    const ext = isPdf ? 'pdf' : (isZip && it.ext === 'pdf' ? 'epub' : it.ext);
    if (ext === 'epub') return parseEpub(buf);
    if (ext === 'pdf') return parsePdf(buf);
    if (ext === 'docx') return parseDocx(buf);
    if (ext === 'mobi' || ext === 'azw3' || ext === 'azw' || ext === 'prc') return parseMobi(buf);
    const txt = new TextDecoder().decode(buf);
    if (ext === 'rtf') return parseRtf(txt);
    if (ext === 'htm' || ext === 'html') return split(htmlParas(txt, 'text/html').paras);
    return split(txt.split(/\n\s*\n/).map(clean).filter(Boolean));
  }

  /* ---------- weergave ---------- */
  const R = () => $('#reader');
  const VIDEO_OK = new Set(['mp4', 'm4v', 'mov', 'webm']);
  function setMode(m) {  // 'text' (voorlezen), 'pages' (pdf-pagina's) of 'video'
    mode = m;
    R().dataset.mode = m;
    $('#rdText').classList.toggle('pages', m === 'pages');
    if (m !== 'pages') $('#rdText').onscroll = null;
    $('#rdMode').hidden = !(pdfDoc && book && book.chapters.length);
    $('#rdMode').textContent = m === 'pages' ? '📝 Text & read aloud' : '📄 Pages';
  }
  let mode = 'text';
  let curItem = null;
  function syncReaderVote() {
    if (!curItem) return;
    const sc = typeof catScoreOf === 'function' ? catScoreOf(curItem) : (curItem.cscore || 0);
    const cnt = typeof catCountOf === 'function' ? catCountOf(curItem) : (curItem.ccount || 0);
    const nf = typeof nsfwOf === 'function' ? nsfwOf(curItem) : (curItem.nsfw || 0);
    const el = $('#rdScore');
    if (el) {
      const parts = [];
      if (sc > 0) parts.push('★ ' + sc.toFixed(2) + (cnt ? ` (${cnt >= 1000 ? (cnt / 1000).toFixed(1).replace('.0', '') + 'k' : cnt})` : ''));
      if (nf > 0) parts.push(`🌶 ${nf}/5`);
      if (parts.length) { el.hidden = false; el.textContent = parts.join(' · '); } else el.hidden = true;
    }
    const dOn = typeof isDoneKey === 'function' && isDoneKey(curItem.id);
    const fOn = typeof isFav === 'function' && isFav(curItem.id);
    const bOn = typeof rateOf === 'function' && rateOf(curItem.id) === -1;
    const db = $('#rdDone'), fb = $('#rdFav'), bb = $('#rdBad');
    if (db) db.classList.toggle('done-on', dOn);
    if (fb) { fb.textContent = fOn ? '♥' : '♡'; fb.classList.toggle('on', fOn); }
    if (bb) { bb.classList.toggle('bad-on', bOn); }
  }
  async function open(it, opts) {
    stop(); pdfDoc = null; book = null; curItem = it;
    if (pageObs) pageObs.disconnect();
    if (!audio.paused) audio.pause();
    R().hidden = false;
    $('#rdTitle').textContent = it.title;
    $('#rdChap').textContent = '';
    syncReaderVote();
    if (it.kind === 'v') {
      if (!VIDEO_OK.has(it.ext)) { R().hidden = true; toast(`iPhone cannot play .${it.ext} videos directly; opening in Drive.`, 4000); window.open(`https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view`, '_blank'); return; }
      book = { it, chapters: [] }; setMode('video');
      $('#rdText').innerHTML = `<video controls playsinline preload="metadata" src="${streamUrl(it)}"></video>`;
      const v = $('#rdText video'), p = S.pos[it.id] || {};
      v.addEventListener('loadedmetadata', () => { if (p.t && !p.done) v.currentTime = p.t; }, { once: true });
      v.addEventListener('timeupdate', () => { if (Date.now() - lastSaved < 5000) return; lastSaved = Date.now(); S.pos[it.id] = { t: v.currentTime, d: v.duration || 0, at: Date.now(), done: v.duration && v.currentTime > v.duration - 20 }; touch(); });
      return;
    }
    if (!SUPPORTED.has(it.ext)) {
      R().hidden = true; toast(`Cannot open .${it.ext} here; opening in Drive.`, 4000);
      window.open(`https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view`, '_blank'); return;
    }
    setMode('text');
    $('#rdText').innerHTML = '<p class="small">Loading…</p>';
    try {
      const chapters = await load(it);
      book = { it, chapters };
      const p = S.pos[it.id] || {};
      const wantPg = opts && opts.page ? Math.max(1, +opts.page) : 0;
      if (!chapters.length && pdfDoc) { setMode('pages'); await renderPages(wantPg || p.page || 1); toast('This PDF has no extractable text for read-aloud. Showing pages instead.', 5000); return; }
      if (!chapters.length) throw new Error('No readable text found in this book.');
      if (pdfDoc && (wantPg || LS.get('lb_pdfmode', 'pages') === 'pages')) { setMode('pages'); await renderPages(wantPg || p.page || 1); return; }
      if (wantPg) {
        const hit = chapters.findIndex(c => c.title === 'Page ' + wantPg);
        ci = hit >= 0 ? hit : Math.min(wantPg - 1, chapters.length - 1);
        pi = 0;
      } else {
        ci = Math.min(p.ch || 0, chapters.length - 1); pi = p.para || 0;
      }
      S.pos[it.id] = { ...p, t: p.t || 0, d: chapters.length, ch: ci, para: pi, at: Date.now(), book: 1 }; touch();
      setMode('text');
      renderChapter(true);
    } catch (e) {
      $('#rdText').innerHTML = `<p>Could not open this book: ${esc(e.message || String(e))}</p><p><a href="https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view" target="_blank">Open in Drive</a></p>`;
    }
  }
  function renderChapter(scroll) {
    const c = book.chapters[ci];
    $('#rdChap').textContent = `${c.title} (${ci + 1}/${book.chapters.length})`;
    $('#rdText').innerHTML = c.paras.map((t, i) => `<p data-pi="${i}" class="${i === pi ? 'now' : ''}">${esc(t)}</p>`).join('');
    if (scroll) { const el = $('#rdText').querySelector('p.now'); if (el) el.scrollIntoView({ block: 'center' }); else $('#rdText').scrollTop = 0; }
    $('#rdPlay').textContent = speaking ? '❚❚ Pause' : '▶︎ Read aloud';
    $('#rdRate').textContent = rate + '×';
  }
  function mark() {
    const box = $('#rdText');
    box.querySelectorAll('p.now').forEach(e => e.classList.remove('now'));
    const el = box.querySelector(`p[data-pi="${pi}"]`);
    if (el) { el.classList.add('now'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    const p = S.pos[book.it.id] || {};
    S.pos[book.it.id] = { ...p, ch: ci, para: pi, t: ci + pi / Math.max(1, book.chapters[ci].paras.length), d: book.chapters.length, at: Date.now(), book: 1,
      done: ci === book.chapters.length - 1 && pi >= book.chapters[ci].paras.length - 1 };
    touch();
  }

  /* ---------- voorlezen ---------- */
  function lang() {
    const it = book.it;
    if (it.f.parts[0] === '4 Erotiek NL' || /^nl/.test(it.lang || '')) return 'nl';
    return 'en';
  }
  function voice() {
    const vs = synth.getVoices();
    const l = lang();
    return vs.find(v => v.name === voiceName && v.lang.startsWith(l)) ||
      vs.find(v => v.lang.startsWith(l) && /premium|enhanced|natural|siri/i.test(v.name)) ||
      vs.find(v => v.lang.startsWith(l) && v.localService) || vs.find(v => v.lang.startsWith(l)) || null;
  }
  function chunks(t) {  // korte stukken: lange zinnen breken anders af in sommige browsers
    const out = []; let cur = '';
    for (const s of t.match(/[^.!?…]+[.!?…]*["'”’)]*\s*/g) || [t]) {
      if ((cur + s).length > 220 && cur) { out.push(cur); cur = ''; }
      cur += s;
    }
    if (cur.trim()) out.push(cur);
    return out;
  }
  function speakPara() {
    if (!speaking || !book) return;
    const c = book.chapters[ci];
    if (pi >= c.paras.length) {
      if (ci + 1 >= book.chapters.length) { speaking = false; renderChapter(); toast('End of book'); return; }
      ci++; pi = 0; renderChapter(true);
    }
    mark();
    chunkQ = chunks(book.chapters[ci].paras[pi]);
    speakChunk();
  }
  function speakChunk() {
    if (!speaking) return;
    if (!chunkQ.length) { pi++; speakPara(); return; }
    const u = new SpeechSynthesisUtterance(chunkQ.shift());
    const v = voice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang() === 'nl' ? 'nl-NL' : 'en-US';
    u.rate = rate;
    u.onend = () => { if (utt === u) speakChunk(); };
    u.onerror = e => { if (utt === u && e.error !== 'interrupted' && e.error !== 'canceled') { speaking = false; renderChapter(); toast('Read-aloud stopped: ' + e.error); } };
    utt = u;
    synth.speak(u);
  }
  function play() { if (!book) return; speaking = true; synth.cancel(); renderChapter(); speakPara(); }
  function stop() { speaking = false; utt = null; chunkQ = []; if (synth) synth.cancel(); }
  function toggle() { if (speaking) { stop(); renderChapter(); } else play(); }
  function jump(dc, dp) {
    const was = speaking; stop();
    if (dc) { ci = Math.max(0, Math.min(book.chapters.length - 1, ci + dc)); pi = 0; }
    if (dp) { pi = Math.max(0, pi + dp); if (pi >= book.chapters[ci].paras.length) pi = book.chapters[ci].paras.length - 1; }
    renderChapter(true); mark();
    if (was) play();
  }

  /* ---------- knoppen ---------- */
  $('#rdClose').onclick = () => { stop(); if (pageObs) pageObs.disconnect(); $('#rdText').innerHTML = ''; pdfDoc = null; R().hidden = true; book = null; if (typeof render === 'function') render(); };
  $('#rdPlay').onclick = toggle;
  $('#rdPrevC').onclick = () => jump(-1, 0);
  $('#rdNextC').onclick = () => jump(1, 0);
  $('#rdBack').onclick = () => jump(0, -1);
  $('#rdFwd').onclick = () => jump(0, 1);
  $('#rdRate').onclick = () => {
    const R_ = [0.8, 0.9, 1, 1.1, 1.25, 1.5]; rate = R_[(R_.indexOf(rate) + 1) % R_.length]; LS.set('lb_ttsrate', rate);
    if (speaking) play(); else renderChapter();
  };
  $('#rdVoice').onclick = () => {
    const l = book ? lang() : 'en';
    const vs = synth.getVoices().filter(v => v.lang.startsWith(l));
    if (!vs.length) { toast('No voices found for this language. On iPhone: Settings › Accessibility › Spoken Content › Voices.', 6000); return; }
    const cur = voice(); const nx = vs[(vs.indexOf(cur) + 1) % vs.length];
    voiceName = nx.name; LS.set('lb_voice', voiceName); toast('Voice: ' + nx.name);
    if (speaking) play();
  };
  $('#rdText').addEventListener('click', e => {  // tik op een alinea: vanaf daar voorlezen
    const p = e.target.closest('p[data-pi]'); if (!p || !book) return;
    const was = speaking; stop(); pi = +p.dataset.pi; mark(); if (was) play(); else renderChapter();
  });
  $('#rdMode').onclick = async () => {
    if (!book || !pdfDoc) return;
    stop();
    if (mode === 'pages') {
      LS.set('lb_pdfmode', 'text'); if (pageObs) pageObs.disconnect();
      const p = S.pos[book.it.id] || {};
      // naar de tekst van ongeveer dezelfde pagina
      const want = 'Page ' + (p.page || 1);
      ci = Math.max(0, book.chapters.findIndex(c => c.title === want)); pi = 0;
      setMode('text'); renderChapter(true); mark();
    } else {
      LS.set('lb_pdfmode', 'pages');
      const m = /Page (\d+)/.exec(book.chapters[ci].title);
      setMode('pages'); await renderPages(m ? +m[1] : 1);
    }
  };
  $('#rdDrive').onclick = () => { if (book) window.open(`https://drive.google.com/file/d/${encodeURIComponent(book.it.id)}/view`, '_blank'); };
  if ($('#rdDone')) $('#rdDone').onclick = () => {
    if (!curItem || typeof toggleDone !== 'function') return;
    const nv = toggleDone(curItem.id);
    syncReaderVote();
    toast(nv ? 'Marked as done' : 'Marked as unread');
  };
  if ($('#rdFav')) $('#rdFav').onclick = () => { if (!curItem || typeof toggleFav !== 'function') return; toggleFav(curItem.id); syncReaderVote(); };
  if ($('#rdBad')) $('#rdBad').onclick = () => {
    if (!curItem || typeof setRate !== 'function') return;
    const before = rateOf(curItem.id);
    setRate(curItem.id, -1);
    syncReaderVote();
    if (rateOf(curItem.id) === -1) {
      toast('Marked bad: hidden from search and shuffle.', 6000, ['Undo', () => { S.rate[curItem.id] = { v: before, at: Date.now() }; touch(); syncReaderVote(); toast('Restored'); }]);
    }
  };
  if (synth) synth.onvoiceschanged = () => {};
  document.addEventListener('visibilitychange', () => { if (document.hidden && speaking) toast(''); });

  return { open, supported: it => SUPPORTED.has(it.ext), isOpen: () => !R().hidden, close: () => $('#rdClose').onclick() };
})();
window.Reader = Reader;
