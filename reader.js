/* Luisterbieb lezer: ebooks (epub, pdf, docx, rtf, txt) van Drive openen, tonen en laten voorlezen
   met de stemmen van het toestel (Web Speech API). Positie wordt per boek bewaard en gesynchroniseerd. */
'use strict';
const Reader = (() => {
  const SUPPORTED = new Set(['epub', 'pdf', 'docx', 'rtf', 'txt', 'htm', 'html']);
  let book = null;           // { it, chapters: [{ title, paras: [] }] }
  let ci = 0, pi = 0;        // hoofdstuk, alinea
  let speaking = false, utt = null, chunkQ = [], rate = +LS.get('lb_ttsrate', 1), voiceName = LS.get('lb_voice', '');
  const synth = window.speechSynthesis;

  /* ---------- zip (voor epub en docx) zonder bibliotheek ---------- */
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Geen geldig zip-bestand');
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
      chapters.push({ title: c.title || 'Hoofdstuk ' + (chapters.length + 1), paras: c.paras });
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
    for (let i = 0; i < paras.length; i += size) ch.push({ title: 'Deel ' + (ch.length + 1), paras: paras.slice(i, i + size) });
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
      if (paras.length) chapters.push({ title: 'Pagina ' + n, paras });
    }
    // onleesbare tekst (lettertypen zonder tekenkoppeling of een scan): dan niet voorlezen
    const all = chapters.flatMap(c => c.paras).join(' ').slice(0, 20000);
    const letters = (all.match(/[a-zà-ÿ]/gi) || []).length;
    if (!chapters.length || letters < all.replace(/\s/g, '').length * 0.6)
      throw new Error('Deze pdf heeft geen leesbare tekst (gescand of met een vreemd lettertype). Voorlezen lukt daarom niet; je kunt hem wel in Drive openen.');
    return chapters;
  }

  async function load(it) {
    const cache = await caches.open('lb-books');
    const key = new Request('./__book/' + it.id);
    let r = await cache.match(key);
    if (!r) {
      toast('Boek ophalen…', 6000);
      const d = await api(`drive/v3/files/${encodeURIComponent(it.id)}?alt=media`);
      const buf = await d.arrayBuffer();
      await cache.put(key, new Response(buf));
      r = new Response(buf);
    }
    const buf = await r.arrayBuffer();
    const ext = it.ext;
    if (ext === 'epub') return parseEpub(buf);
    if (ext === 'pdf') return parsePdf(buf);
    if (ext === 'docx') return parseDocx(buf);
    const txt = new TextDecoder().decode(buf);
    if (ext === 'rtf') return parseRtf(txt);
    if (ext === 'htm' || ext === 'html') return split(htmlParas(txt, 'text/html').paras);
    return split(txt.split(/\n\s*\n/).map(clean).filter(Boolean));
  }

  /* ---------- weergave ---------- */
  const R = () => $('#reader');
  async function open(it) {
    if (!SUPPORTED.has(it.ext)) {
      toast(`.${it.ext} kan ik niet voorlezen; ik open hem in Drive.`, 4000);
      window.open(`https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view`, '_blank'); return;
    }
    stop();
    if (!audio.paused) audio.pause();
    R().hidden = false;
    $('#rdTitle').textContent = it.title;
    $('#rdText').innerHTML = '<p class="small">Bezig met laden…</p>';
    try {
      const chapters = await load(it);
      if (!chapters.length) throw new Error('Geen tekst gevonden in dit boek.');
      book = { it, chapters };
      const p = S.pos[it.id] || {};
      ci = Math.min(p.ch || 0, chapters.length - 1); pi = p.para || 0;
      S.pos[it.id] = { ...p, t: p.t || 0, d: chapters.length, ch: ci, para: pi, at: Date.now(), book: 1 }; touch();
      renderChapter(true);
    } catch (e) {
      $('#rdText').innerHTML = `<p>Kon dit boek niet openen: ${esc(e.message || String(e))}</p><p><a href="https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view" target="_blank">Openen in Drive</a></p>`;
    }
  }
  function renderChapter(scroll) {
    const c = book.chapters[ci];
    $('#rdChap').textContent = `${c.title} (${ci + 1}/${book.chapters.length})`;
    $('#rdText').innerHTML = c.paras.map((t, i) => `<p data-pi="${i}" class="${i === pi ? 'now' : ''}">${esc(t)}</p>`).join('');
    if (scroll) { const el = $('#rdText').querySelector('p.now'); if (el) el.scrollIntoView({ block: 'center' }); else $('#rdText').scrollTop = 0; }
    $('#rdPlay').textContent = speaking ? '❚❚ Pauze' : '▶︎ Voorlezen';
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
      if (ci + 1 >= book.chapters.length) { speaking = false; renderChapter(); toast('Einde van het boek'); return; }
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
    u.onerror = e => { if (utt === u && e.error !== 'interrupted' && e.error !== 'canceled') { speaking = false; renderChapter(); toast('Voorlezen gestopt: ' + e.error); } };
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
  $('#rdClose').onclick = () => { stop(); R().hidden = true; book = null; if (typeof render === 'function') render(); };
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
    if (!vs.length) { toast('Geen stemmen voor deze taal. Op iPhone: Instellingen › Toegankelijkheid › Gesproken materiaal › Stemmen.', 6000); return; }
    const cur = voice(); const nx = vs[(vs.indexOf(cur) + 1) % vs.length];
    voiceName = nx.name; LS.set('lb_voice', voiceName); toast('Stem: ' + nx.name);
    if (speaking) play();
  };
  $('#rdText').addEventListener('click', e => {  // tik op een alinea: vanaf daar voorlezen
    const p = e.target.closest('p[data-pi]'); if (!p || !book) return;
    const was = speaking; stop(); pi = +p.dataset.pi; mark(); if (was) play(); else renderChapter();
  });
  $('#rdDrive').onclick = () => { if (book) window.open(`https://drive.google.com/file/d/${encodeURIComponent(book.it.id)}/view`, '_blank'); };
  if (synth) synth.onvoiceschanged = () => {};
  document.addEventListener('visibilitychange', () => { if (document.hidden && speaking) toast(''); });

  return { open, supported: it => SUPPORTED.has(it.ext), isOpen: () => !R().hidden, close: () => $('#rdClose').onclick() };
})();
