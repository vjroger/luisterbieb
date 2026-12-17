'use strict';
/* Luisterbieb: zoek, blader en luister naar je bibliotheek op Google Drive. Alles draait in de browser; er is geen server. */
const CFG = window.LB_CONFIG;
const SCOPES = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.appdata';
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
const AUD = new Set(['mp3', 'm4a', 'm4b', 'wav', 'flac', 'ogg', 'opus', 'aac', 'webm']);
const BOOK = new Set(['epub', 'pdf', 'mobi', 'azw3', 'djvu', 'doc', 'docx', 'rtf']);
const coll = new Intl.Collator('nl', { numeric: true, sensitivity: 'base' });
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem(k); }
};
const fmtT = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtMB = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(0.1, b / 1e6).toFixed(b < 1e7 ? 1 : 0) + ' MB';
const fmtDur = s => s >= 3600 ? Math.floor(s / 3600) + ' u ' + String(Math.round(s % 3600 / 60)).padStart(2, '0') : Math.max(1, Math.round(s / 60)) + ' min';
let toastT;
function toast(msg, ms = 2600, action) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT);
  if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.className = 'undo'; b.onclick = () => { t.hidden = true; action[1](); }; t.append(' ', b); }
  toastT = setTimeout(() => t.hidden = true, ms);
}
function rand(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }
function b64url(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

/* ---------------- inloggen ---------------- */
class NeedLogin extends Error {}
const Auth = {
  token() { const t = LS.get('lb_at'); return t && t.exp > Date.now() + 60e3 ? t.v : null; },
  exp() { const t = LS.get('lb_at'); return t ? t.exp : 0; },
  canRefresh() { return !!(LS.get('lb_rt') && LS.get('lb_secret')); },
  store(v, sec) {
    LS.set('lb_at', { v, exp: Date.now() + (sec - 60) * 1000 });
    const c = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (c) c.postMessage({ type: 'token', token: v, exp: this.exp() });
  },
  async get(force = false) {
    if (!force) { const t = this.token(); if (t) return t; }
    if (this.canRefresh()) { try { return await this.refresh(); } catch (e) { console.warn('refresh', e); } }
    return force ? null : this.token();
  },
  async refresh() {
    if (!this._p) this._p = (async () => {
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CFG.clientId, client_secret: LS.get('lb_secret'), refresh_token: LS.get('lb_rt'), grant_type: 'refresh_token' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (j.error === 'invalid_grant') LS.del('lb_rt'); throw new Error(j.error_description || j.error || r.status); }
      this.store(j.access_token, j.expires_in);
      return j.access_token;
    })().finally(() => { this._p = null; });
    return this._p;
  },
  async login() {
    if (player.item) savePos(true);
    const state = rand(16);
    LS.set('lb_state', state);
    const p = new URLSearchParams({ client_id: CFG.clientId, redirect_uri: REDIRECT, scope: SCOPES, state, include_granted_scopes: 'true' });
    if (LS.get('lb_secret')) {
      const ver = rand(48);
      LS.set('lb_ver', ver);
      const ch = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
      p.set('response_type', 'code'); p.set('code_challenge', ch); p.set('code_challenge_method', 'S256');
      p.set('access_type', 'offline'); p.set('prompt', LS.get('lb_rt') ? 'select_account' : 'consent');
    } else {
      p.set('response_type', 'token');
    }
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + p;
  },
  async handleRedirect() {
    const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
    const err = q.get('error') || h.get('error');
    const back = () => history.replaceState(null, '', REDIRECT);
    if (err) { back(); toast('Inloggen mislukt: ' + err, 5000); return; }
    if (h.get('access_token')) {
      back();
      if (h.get('state') !== LS.get('lb_state')) { toast('Inloggen geweigerd (state klopt niet)'); return; }
      this.store(h.get('access_token'), +h.get('expires_in') || 3600);
    } else if (q.get('code')) {
      back();
      if (q.get('state') !== LS.get('lb_state')) { toast('Inloggen geweigerd (state klopt niet)'); return; }
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: q.get('code'), client_id: CFG.clientId, client_secret: LS.get('lb_secret') || '',
          redirect_uri: REDIRECT, grant_type: 'authorization_code', code_verifier: LS.get('lb_ver') || '' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast('Inloggen mislukt: ' + (j.error_description || j.error || r.status), 6000); return; }
      if (j.refresh_token) LS.set('lb_rt', j.refresh_token);
      this.store(j.access_token, j.expires_in);
    }
    LS.del('lb_state'); LS.del('lb_ver');
  },
  logout() { ['lb_at', 'lb_rt'].forEach(k => LS.del(k)); location.reload(); }
};

async function api(path, opt = {}) {
  for (let a = 0; a < 2; a++) {
    const t = await Auth.get(a > 0);
    if (!t) throw new NeedLogin();
    const r = await fetch('https://www.googleapis.com/' + path, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401 && a === 0) continue;
    if (r.status === 401) throw new NeedLogin();
    if (!r.ok) throw new Error('Drive ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r;
  }
}

/* ---------------- service worker ---------------- */
async function setupSW() {
  if (!('serviceWorker' in navigator)) return false;
  navigator.serviceWorker.addEventListener('message', async e => {
    if (e.data && e.data.type === 'need-token') {
      const t = await Auth.get(!!e.data.force).catch(() => null);
      if (e.ports[0]) e.ports[0].postMessage({ token: t, exp: Auth.exp() });
      if (!t) needLoginBanner();
    }
  });
  const wait = ms => new Promise(res => setTimeout(res, ms));
  await Promise.race([navigator.serviceWorker.register('sw.js'), wait(5000)]);
  await Promise.race([navigator.serviceWorker.ready, wait(6000)]);
  if (!navigator.serviceWorker.controller) {
    await new Promise(res => { navigator.serviceWorker.addEventListener('controllerchange', res, { once: true }); setTimeout(res, 3000); });
  }
  const t = Auth.token();
  if (t && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'token', token: t, exp: Auth.exp() });
  return !!navigator.serviceWorker.controller;
}

/* ---------------- index en datamodel ---------------- */
let folders = [], items = [], byPath = new Map(), narrators = new Map(), topTags = [], topics = [];
async function loadIndex(force = false) {
  const cache = await caches.open('lb-data');
  let key = null, resp = null;
  try {
    const q = encodeURIComponent(`name='${CFG.indexName}' and trashed=false`);
    const r = await api(`drive/v3/files?q=${q}&fields=files(id,modifiedTime)&pageSize=10`);
    const files = (await r.json()).files || [];
    if (!files.length) throw new Error(`Index "${CFG.indexName}" niet gevonden op je Drive.`);
    files.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    key = new Request('./__idx/' + files[0].id + '/' + encodeURIComponent(files[0].modifiedTime));
    resp = !force && await cache.match(key);
    if (!resp) {
      toast('Index downloaden…', 8000);
      const d = await api(`drive/v3/files/${files[0].id}?alt=media`);
      const buf = await d.arrayBuffer();
      for (const k of await cache.keys()) if (k.url.includes('/__idx/')) await cache.delete(k);
      await cache.put(key, new Response(buf));
      resp = new Response(buf);
    }
  } catch (e) {
    if (e instanceof NeedLogin) throw e;
    const old = (await cache.keys()).find(k => k.url.includes('/__idx/'));
    if (!old) throw e;
    resp = await cache.match(old);
    toast('Offline: bewaarde index gebruikt');
  }
  const txt = await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(txt);
}

/* Buiten GWA staan er geen [tags] in de bestandsnamen. Daar maak ik onderwerpen uit de mapindeling en uit woorden in titel en map. */
const SUBJ = [
  ['BDSM', /bdsm|bondage|dominan|domina|submissi|\bsub\b|kink|fetish|spank|shibari|\brope|slave|slaaf|\bmaster|mistress|meesteres|fansadox/i],
  ['Romance', /romance|romantic|romantisch|liefde|\blove\b|lover|minnaar/i],
  ['Paranormaal', /paranormal|demon|vampir|werewolf|shifter|monster|alien|ghost|incubus|succubus|fae\b|dragon/i],
  ['Lesbisch', /lesbian|lesbisch|sapphic|\bf\/f\b|girl on girl/i],
  ['Gay', /\bgay\b|\bm\/m\b|homo/i],
  ['Taboe', /taboo|taboe|forbidden|verboden|\bstep ?(brother|sister|dad|mom|son|daughter)/i],
  ['Groep', /m[eé]nage|threesome|trio|foursome|gangbang|orgy|orgie|group sex|groepsseks/i],
  ['Swingers', /swing|wife ?shar|hotwife|cuckold|open relationship/i],
  ['Openbaar', /public|exhibition|voyeur|in het openbaar/i],
  ['Oraal', /\boral|cunnilingus|fellatio|blow ?job|\bblow (him|her|each)|pijp|beffen|lick/i],
  ['Anaal', /\banal\b|anaal/i],
  ['Massage', /massage|lingam|yoni/i],
  ['Tantra', /tantra|tantric|tao(ist|ism)?\b|chi kung|ecstasy/i],
  ['Dirtytalk', /dirty ?talk|talk dirty|sexting|phone sex/i],
  ['Fantasie', /fantas|roleplay|role ?play|sex games|\bgames?\b|spel(len|letjes)/i],
  ['Standjes', /kama ?sutra|positions?\b|standje/i],
  ['Orgasme', /orgasm|g-?spot|squirt|ejacul|climax|edging/i],
  ['Prostaat', /prostat|pegging/i],
  ['Stamina', /premature|erecti|stamina|last longer|potentie/i],
  ['Relatie', /relationship|marriage|couples?\b|relatie|communicat/i],
  ['Studie', /\bstudies\b|history|histor|science|psycholog|anthropolog|research/i],
  ['Masturbatie', /masturbat|self[- ]pleasure|solo sex/i],
  ['Baas', /billionaire|\bboss\b|\bceo\b|office|kantoor|baas/i],
  ['MILF', /milf|cougar|older woman|older man|daddy/i],
  ['Vreemdgaan', /cheat|affair|vreemdg|overspel|unfaithful/i],
  ['Maagd', /first time|virgin|maagd|eerste keer/i]
];
/* korte namen voor de hoofdonderdelen (alleen in de app; de mappen op Drive blijven zoals ze zijn) */
const TOPIC_LABEL = { '2 Better sex': 'Sexology', '4 Erotiek NL': 'NL', '6 BDSM & bondage': 'BDSM' };
const topicLabel = t => TOPIC_LABEL[t] || t.replace(/^\d+\s+/, '');
const dirLabel = f => f.parts.length === 1 ? topicLabel(f.name) : f.name;
const GENERIC =/^(?:(?:cd|disc|disk|track|part|pt|deel|chapter|ch|hoofdstuk|episode|ep|audio|mp3|book|boek|vol|volume)\s*)?[\d\s\-_.()#]*$|^.{0,2}$/i;
const SKIPDIR = /^(audio|books|boeken|video|mp3|m4b|cd ?\d+|disc ?\d+)$/i;
function folderLabel(f) {
  let c = f;
  while (c && c.parent && (GENERIC.test(c.name) || SKIPDIR.test(c.name))) c = c.parent;
  if (!c || !c.p) return f.name;
  return c === f ? f.name : c.name + ' – ' + f.name;
}
// submappen van Better sex als één woord
const LAST = new Set(['Romance', 'Tantra']);  // minder belangrijk: achteraan in de rij
const SEXO = { 'Anal': 'Anaal', 'Games, fantasy & roleplay': 'Fantasie', 'Massage': 'Massage', 'Oral': 'Oraal', 'Orgasm, G-spot & ejaculation': 'Orgasme', 'Positions & Kama Sutra': 'Standjes', 'Prostate & pegging': 'Prostaat', 'Relationship, communication & general': 'Relatie', 'Stamina & erection': 'Stamina', 'Tantra & taoism': 'Tantra' };
function addSubjectTags(tags, P, title) {
  const have = new Set(tags.map(t => t.toLowerCase()));
  const add = t => { if (!have.has(t.toLowerCase())) { have.add(t.toLowerCase()); tags.push(t); } };
  if (P[0] === '2 Better sex') { if (P[1]) add(SEXO[P[1]] || P[1].split(/[ ,&]/)[0]); return; }
  if (P[0] === '6 BDSM & bondage') add('BDSM');
  if (P[0] === '1 Dirty talk') have.add('dirtytalk');  // daar is dat al het onderwerp  // daar is de submap al het onderwerp
  const text = title + ' ' + P.slice(1).join(' ');
  for (const [t, re] of SUBJ) if (re.test(text)) add(t);
}

function folderOf(p) {
  let f = byPath.get(p);
  if (f) return f;
  const parts = p ? p.split('/') : [];
  f = { i: folders.length, p, parts, name: p ? parts[parts.length - 1] : 'Bibliotheek', items: [], children: [], total: 0, parent: null };
  folders.push(f); byPath.set(p, f);
  if (p) { const par = folderOf(parts.slice(0, -1).join('/')); f.parent = par; par.children.push(f); }
  return f;
}

const NSFW_LBL = ['', 'Onschuldig', 'Sensueel', 'Expliciet', 'Kinky', 'Extreem'];
let narrScores = new Map(), narrNsfw = new Map();
function buildModel(idx) {
  folders = []; items = []; byPath = new Map(); narrators = new Map(); narrScores = new Map(); narrNsfw = new Map();
  folderOf('');
  const fmap = idx.folders.map(p => folderOf(p));
  const tagCount = new Map();
  META = idx.meta || {};
  for (const r of idx.items) {
    const [fi, name, id, size, dur, cscore, ccount, rnsfw] = r;
    const script = null;
    const f = fmap[fi];
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    let base = dot > 0 ? name.slice(0, dot) : name;
    const tags = [];
    base = base.replace(/\[([^\]]{1,48})\]/g, (m, t) => { for (let x of t.split(/[\/,|]/)) { x = x.trim(); if (x) tags.push(x); } return ' '; })
      .replace(/\s+/g, ' ').replace(/^[\s\-_.]+|[\s\-_.]+$/g, '').trim();
    const P = f.parts;
    // titel die alleen uit tags bestaat: gebruik de tags die geen doelgroep (F4M e.d.) zijn
    const tagTitle = () => tags.filter(t => !/^[a-z]{1,5}4[a-z]{1,5}$/i.test(t)).join(' · ');
    let narr = '', title = base || tagTitle() || (dot > 0 ? name.slice(0, dot) : name), subject = '', group = '';
    if (P[0] === '5 GWA' && P[1] === 'By narrator') { narr = P[3] || ''; group = P[2] || ''; }
    else if (P[0] === '5 GWA' && P[1] === 'By subject') {
      group = P[2] || ''; subject = P[3] || '';
      const k = title.indexOf(' - ');
      if (k > 0 && k < 40) { narr = title.slice(0, k).trim(); title = title.slice(k + 3).trim(); }
    } else if (P[0] === '5 GWA') { group = P[1] || ''; subject = P[2] || ''; }
    else { subject = P.slice(1).join(' / '); }
    const kind = AUD.has(ext) ? 'a' : BOOK.has(ext) ? 'b' : 'v';
    // door AI voorgelezen e-books (Gemini: Kokoro af_nicole voor Engels, edge-tts Dena voor NL): audio in een Books/Boeken-map, of de stemnaam in de naam
    if (kind === 'a' && (/af_nicole|kokoro|dena ?neural/i.test(name + ' ' + f.p) || P.some(p => /^(books|boeken)$/i.test(p))))
      narr = P[0] === '4 Erotiek NL' || /dena/i.test(name + ' ' + f.p) ? 'Dena (AI)' : 'af_nicole (AI)';
    if (GENERIC.test(title)) title = folderLabel(f) + ' – ' + title;  // "1", "CD 6", "Track 03" zeggen niets zonder map
    // gegevens uit de catalogus: eigen regel van dit bestand, anders (zonder titel) die van de map
    const own = META[id], m = own || META['F:' + f.p];
    if (own && own[0]) title = own[0];
    if (m && !narr && m[2] && P[0] !== '5 GWA') narr = m[2].split(/[;,]/)[0].trim();
    if (P[0] !== '5 GWA') addSubjectTags(tags, P, title + ' ' + (m ? m[3] : ''));
    const cs = typeof cscore === 'number' && cscore > 0 ? cscore : (m && +m[8] > 0 ? +m[8] : 0);
    const cc = typeof ccount === 'number' && ccount > 0 ? ccount : (m && +m[9] > 0 ? +m[9] : 0);
    const nfLvl = typeof rnsfw === 'number' && rnsfw >= 1 ? rnsfw : (m && +m[10] >= 1 ? +m[10] : 0);
    const it = { n: items.length, f, name, title: title || name, tags, narr, subject, group, id, size, dur: typeof dur === 'number' ? dur : 0, cscore: cs, ccount: cc, nsfw: nfLvl, script, ext, kind };
    if (m) { it.author = m[1]; it.year = m[4]; it.series = m[5]; it.desc = m[6]; it.cover = m[7]; }
    it.hay = fold([it.title, name, tags.join(' '), narr, subject, P[0] || '', it.author || '', it.series || ''].join(' '));
    items.push(it);
    f.items.push(it);
    if (narr) narrators.set(narr, (narrators.get(narr) || 0) + 1);
    for (const t of tags) { const k = t.toLowerCase(); tagCount.set(k, (tagCount.get(k) || 0) + 1); if (!tagDisp.has(k)) tagDisp.set(k, t); }
  }
  for (const f of folders) f.items.sort((a, b) => coll.compare(a.name, b.name));
  for (const f of folders) f.children.sort((a, b) => coll.compare(a.name, b.name));
  buildGroups();
  for (const g of groups.values()) groupMeta(g);
  const nAcc = new Map(), nfAcc = new Map();
  for (const it of items) {
    if (!it.narr) continue;
    const sc = it.cscore || (it.g && it.g.cscore) || 0;
    if (sc > 0) {
      let a = nAcc.get(it.narr);
      if (!a) { a = { sum: 0, cnt: 0, votes: 0 }; nAcc.set(it.narr, a); }
      a.sum += sc; a.cnt++; a.votes += it.ccount || 0;
    }
    const nl = it.nsfw || (it.g && it.g.nsfw) || 0;
    if (nl > 0) {
      let b = nfAcc.get(it.narr);
      if (!b) { b = { sum: 0, cnt: 0 }; nfAcc.set(it.narr, b); }
      b.sum += nl; b.cnt++;
    }
  }
  for (const [n, a] of nAcc) narrScores.set(n, { avg: a.sum / a.cnt, cnt: a.cnt, votes: a.votes });
  for (const [n, b] of nfAcc) narrNsfw.set(n, b.sum / b.cnt);
  (function tot(f) { f.total = f.items.length; for (const c of f.children) f.total += tot(c); return f.total; })(byPath.get(''));
  topTags = [...tagCount.entries()].filter(([, c]) => c >= 25).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([t]) => t);
  topics = byPath.get('').children.map(f => f.name);
  itemById = new Map(items.map(i => [i.id, i]));
  hasDur = items.some(i => i.dur > 0);
}
let hasDur = false;

/* ---------------- hoofdstukken samenvoegen tot boeken ---------------- */
let groups = new Map();
const PART_RE = /[\s\-_.,:(\[#]*(?:part|pt|deel|chapter|chap|ch|hoofdstuk|track|cd|disc|disk|episode|ep|book|boek|vol|volume)?[\s\-_.#]*\(?\d{1,3}(?:\s*(?:of|van|\/)\s*\d{1,3})?\)?[\s)\]]*$/i;
const LEAD_RE = /^\s*(?:track|cd|disc)?\s*\d{1,3}[\s\-_.)]+/i;
function partBase(t) { const b = t.replace(PART_RE, '').trim(); return b.length >= 3 && b !== t ? b : null; }
function buildGroups() {
  groups = new Map();
  for (const f of folders) {
    const aud = f.items.filter(i => i.kind === 'a');
    if (aud.length < 2) continue;
    const isGwa = f.parts[0] === '5 GWA';
    // hele map = één boek: buiten GWA, als (bijna) alle delen genummerd zijn
    const numbered = aud.filter(i => LEAD_RE.test(i.title) || partBase(i.title));
    if (!isGwa && numbered.length >= Math.max(2, aud.length * 0.8)) { makeGroup('F|' + f.p, folderLabel(f), f, aud); continue; }
    // anders: delen met dezelfde naam en een volgnummer
    const by = new Map();
    for (const it of aud) { const b = partBase(it.title); if (!b) continue; const k = fold(b); if (!by.has(k)) by.set(k, { b, list: [] }); by.get(k).list.push(it); }
    for (const [k, { b, list }] of by) if (list.length >= 2) makeGroup('N|' + f.p + '|' + k, b, f, list);
  }
  // een boek verdeeld over submappen CD 1, CD 2, ... wordt één boek
  for (const f of folders) {
    if (f.items.some(i => i.kind === 'a') || f.children.length < 2) continue;
    const parts = f.children.map(c => groups.get('F|' + c.p) || (c.items.length === 1 && !c.children.length && c.items[0].kind === 'a' ? { single: c.items[0] } : null));
    if (parts.some(p => !p) || !f.children.every(c => !c.children.length && (GENERIC.test(c.name) || SKIPDIR.test(c.name) || /\b(cd|disc|disk|part|deel)\s*\d+/i.test(c.name)))) continue;
    const all = [];
    f.children.forEach((c, i) => { const p = parts[i]; if (p.single) all.push(p.single); else { groups.delete(p.key); all.push(...p.items); } });
    const g = { key: 'F|' + f.p, title: folderLabel(f), f, items: all, narr: '', dur: all.reduce((s, i) => s + (i.dur || 0), 0), size: all.reduce((s, i) => s + i.size, 0), cscore: 0, ccount: 0, nsfw: 0 };
    for (const it of all) it.g = g;
    groups.set(g.key, g);
  }
}
let META = {};
function groupMeta(g) {  // titel, auteur, cover, catalogusscore en NSFW-niveau van een boek
  const m = META['F:' + g.f.p];
  if (m) {
    if (m[0]) g.title = m[0];
    g.author = m[1];
    if (!g.narr && m[2]) g.narr = m[2].split(/[;,]/)[0].trim();
    g.cover = m[7]; g.desc = m[6]; g.year = m[4];
    if (+m[8] > 0) { g.cscore = +m[8]; g.ccount = +(m[9] || 0); }
    if (+m[10] >= 1) g.nsfw = +m[10];
  }
  if (!g.cover) g.cover = (g.items.find(i => i.cover) || {}).cover;
  if (!g.author) g.author = (g.items.find(i => i.author) || {}).author;
  if (!g.cscore) {
    const ri = g.items.find(i => i.cscore > 0);
    if (ri) { g.cscore = ri.cscore; g.ccount = ri.ccount || 0; }
  }
  if (!g.nsfw) g.nsfw = Math.max(0, ...g.items.map(i => i.nsfw || 0));
  for (const it of g.items) {
    if (g.cscore > 0 && !it.cscore) { it.cscore = g.cscore; it.ccount = g.ccount; }
    if (g.nsfw > 0 && !it.nsfw) it.nsfw = g.nsfw;
  }
}
function makeGroup(key, title, f, list) {
  list.sort((a, b) => coll.compare(a.name, b.name));
  const narrs = new Set(list.map(i => i.narr));
  const g = { key, title, f, items: list, narr: narrs.size === 1 ? list[0].narr : '', dur: list.reduce((s, i) => s + (i.dur || 0), 0),
    size: list.reduce((s, i) => s + i.size, 0), cscore: 0, ccount: 0, nsfw: 0 };
  for (const it of list) it.g = g;
  groups.set(key, g);
}
const openGroups = new Set();
let showBadList = false;
function grouping() { return LS.get('lb_group', true); }
function groupResume(g) {
  return g.items.find(x => S.pos[x.id] && !S.pos[x.id].done) || g.items.find(x => !(S.pos[x.id] || {}).done) || g.items[0];
}
/* voortgang van een heel boek: beluisterde tijd / totale duur (zonder duren: per deel, ook half beluisterde delen) */
function groupProg(g) {
  let a = 0, b = 0;
  for (const x of g.items) {
    const p = S.pos[x.id] || {}, w = g.dur ? (x.dur || 0) : 1;
    b += w;
    a += p.done ? w : p.d ? w * Math.min(1, (p.t || 0) / p.d) : 0;
  }
  return b ? a / b : 0;
}
function groupRow(g) {
  const k = 'G:' + g.key;
  const heard = g.items.filter(x => (S.pos[x.id] || {}).done).length;
  const gp = groupProg(g);
  const open = openGroups.has(g.key);
  const sub = [catBadge(g.cscore), nsfwBadge(g.nsfw), rateBadge(k), '☰ ' + g.items.length, g.dur ? '⏱ ' + fmtDur(g.dur) : fmtMB(g.size), heard ? `✓ ${heard}/${g.items.length}` : ''];
  const narr = g.narr && tab !== 'narr' ? `<span class="who" data-narr="${esc(g.narr)}">🎙 ${esc(g.narr)}</span>` : '';
  const cur = player.item && player.item.g === g;
  let h = `<li data-grp="${esc(g.key)}" class="grp r2${cur ? ' cur' : ''}${rateOf(k) === -1 ? ' bad' : ''}">${icon(open ? '📖' : '📚', g.cover)}<div class="tx"><b>${esc(g.title)} <span class="caret">${open ? '▾' : '▸'}</span></b></div>` +
    `<div class="btns">${tab === 'recent' ? `<button class="fav" data-unrecentg="${esc(g.key)}" title="Uit deze lijst halen">✕</button>` : ''}` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}">${isFav(k) ? '♥' : '♡'}</button>` +
    `<button class="fav" data-playgrp="${esc(g.key)}" title="Afspelen">▶︎</button></div>` +
    `<div class="meta">${metaLine(g.author, g.narr, narr, sub)}` +
    (gp > 0 && gp < 1 ? `<div class="prog"><div style="width:${(gp * 100).toFixed(1)}%"></div></div>` : '') + `</div></li>`;
  if (open) h += `<li data-part="1" class="subctl"><button class="shuf" data-shufgrp="${esc(g.key)}">🔀 Hoofdstukken door elkaar</button>` +
    `<span class="rate-sm">${voteHTML(k, g.cscore, g.ccount, '', g.nsfw)}</span></li>` + g.items.map(it => itemRow(it).replace('<li ', '<li data-part="1" ')).join('');
  return h;
}
/* lijst met items, waarbij delen van één boek samen één regel worden */
function itemsHTML(arr, lim) {
  const rows = [], seen = new Set(), useG = grouping();
  for (const it of arr) {
    if (useG && it.g) { if (seen.has(it.g)) continue; seen.add(it.g); rows.push(it.g); }
    else rows.push(it);
  }
  const shown = rows.slice(0, lim);
  return `<ul class="list">${shown.map(r => r.items ? groupRow(r) : itemRow(r)).join('')}</ul>` +
    (rows.length > lim ? `<button class="more" data-more="1">Meer tonen (${rows.length - lim} over)</button>` : '');
}
let itemById = new Map();
const tagDisp = new Map();
const tagName = k => tagDisp.get(k) || k;

/* ---------------- opgeslagen toestand (likes, dislikes, posities) ---------------- */
let S = LS.get('lb_s', { fav: {}, pos: {}, last: {}, rate: {} });
if (!S.rate) S.rate = {};
const STATE_KEYS = ['fav', 'pos', 'last', 'rate'];
const fmtSc = v => v > 0 ? v.toFixed(2).replace('.', ',') : '';
const fmtCnt = c => c >= 1000 ? (c / 1000).toFixed(1).replace('.0', '').replace('.', ',') + 'k' : (c > 0 ? String(c) : '');
function catScoreOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.cscore) ? it.g.cscore : (it.cscore || (it.g && it.g.cscore) || 0); }
function catCountOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.ccount) ? it.g.ccount : (it.ccount || (it.g && it.g.ccount) || 0); }
function nsfwOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.nsfw) ? it.g.nsfw : (it.nsfw || (it.g && it.g.nsfw) || 0); }
function catBadge(sc) { return sc > 0 ? '★ ' + fmtSc(sc) : ''; }
function nsfwBadge(lvl) { return lvl >= 1 ? '🌶 ' + Math.round(lvl) : ''; }
function nsfwPillHTML(lvl) {
  if (!(lvl >= 1)) return '';
  const r = Math.min(5, Math.max(1, Math.round(lvl)));
  const disp = Number.isInteger(lvl) ? `${r}/5` : lvl.toFixed(1).replace('.', ',');
  return `<span class="nsfw-pill nf${r}" title="NSFW-intensiteit ${disp} (${NSFW_LBL[r]})">🌶 ${disp} · ${NSFW_LBL[r]}</span>`;
}
function catStarsHTML(sc, cnt, suffix = '') {
  if (!(sc > 0)) return '';
  const pct = Math.min(100, Math.max(0, sc * 20)).toFixed(1);
  const cTxt = cnt > 0 ? `(${esc(fmtCnt(cnt))}${suffix})` : (suffix ? `(${suffix.trim()})` : '');
  return `<span class="catrate" title="Catalogusscore ${fmtSc(sc)} op 5"><span class="cstars" aria-hidden="true">★★★★★<span style="width:${pct}%">★★★★★</span></span><span class="catnum">${fmtSc(sc)}</span>${cTxt ? `<span class="catcnt">${cTxt}</span>` : ''}</span>`;
}
/* persoonlijke voorkeur: ♥ like (S.fav[key].on) en 👎 dislike/bagger (S.rate[key].v === -1) */
function rateOf(key) { return (S.rate[key] && S.rate[key].v === -1) ? -1 : 0; }
function setRate(key, v) {
  const nv = v === -1 && rateOf(key) !== -1 ? -1 : 0;
  S.rate[key] = { v: nv, at: Date.now() };
  if (nv === -1 && isFav(key)) S.fav[key] = { on: false, at: Date.now() };
  touch();
}
function isBagger(it) { return rateOf(it.id) === -1 || !!(it.g && rateOf('G:' + it.g.key) === -1) || (!!it.narr && rateOf('N:' + it.narr) === -1); }
function isLikedItem(it) { return isFav(it.id) || !!(it.g && isFav('G:' + it.g.key)) || (!!it.narr && isFav('N:' + it.narr)); }
function personalScore(it) {
  if (rateOf(it.id) === -1 || (it.g && rateOf('G:' + it.g.key) === -1)) return -3;
  if (isBagger(it)) return -2;
  const ownLike = isFav(it.id) || !!(it.g && isFav('G:' + it.g.key));
  return (ownLike ? 2 : 0) + (it.narr && isFav('N:' + it.narr) ? 1 : 0);
}
function hideBagger() { return !LS.get('lb_showbad', false); }
function listened(it) { const p = S.pos[it.id]; return !!p && (p.done || p.t > 60); }
function voteHTML(key, sc = 0, cnt = 0, suffix = '', nsfwLvl = 0) {
  const liked = isFav(key), bad = rateOf(key) === -1;
  const infoRow = (sc > 0 || nsfwLvl >= 1) ? `<span class="pbtns">${catStarsHTML(sc, cnt, suffix)}${nsfwPillHTML(nsfwLvl)}</span>` : '';
  return `<span class="ratewrap">${infoRow}<span class="pbtns">` +
    `<button class="likebtn ${liked ? 'on' : ''}" data-fav="${esc(key)}">${liked ? '♥ Geliket' : '♡ Like'}</button>` +
    `<button class="thumb ${bad ? 'on' : ''}" data-rate="${esc(key)}|-1">${bad ? '👎 Dislike (actief)' : '👎 Dislike'}</button>` +
    `</span></span>`;
}
function rateBadge(key) { return rateOf(key) === -1 ? '👎' : ''; }
let dirty = false, syncT = null, stateFileId = LS.get('lb_sfid');
function touch() { dirty = true; LS.set('lb_s', S); clearTimeout(syncT); syncT = setTimeout(() => sync().catch(() => {}), 20000); }
function isFav(key) { return !!(S.fav[key] && S.fav[key].on); }
function toggleFav(key) {
  const nv = !isFav(key);
  S.fav[key] = { on: nv, at: Date.now() };
  if (nv && rateOf(key) === -1) S.rate[key] = { v: 0, at: Date.now() };
  touch();
  return nv;
}
function merge(a, b) {
  const out = {};
  for (const k of STATE_KEYS) out[k] = { ...(a[k] || {}) };
  for (const k of STATE_KEYS) for (const [id, v] of Object.entries((b && b[k]) || {})) if (!out[k][id] || (v.at || 0) > (out[k][id].at || 0)) out[k][id] = v;
  return out;
}
async function sync() {
  if (!Auth.token() && !Auth.canRefresh()) return;
  let remote = null;
  if (!stateFileId) {
    const q = encodeURIComponent(`name='${CFG.stateName}'`);
    const r = await api(`drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`);
    const f = ((await r.json()).files || [])[0];
    if (f) { stateFileId = f.id; LS.set('lb_sfid', f.id); }
  }
  if (stateFileId) {
    try { remote = await (await api(`drive/v3/files/${stateFileId}?alt=media`)).json(); }
    catch (e) { if (String(e).includes('404')) { stateFileId = null; LS.del('lb_sfid'); } else throw e; }
  }
  const merged = merge(S, remote);
  S = merged; LS.set('lb_s', S);
  const body = JSON.stringify(S);
  if (stateFileId) {
    await api(`upload/drive/v3/files/${stateFileId}?uploadType=media`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body });
  } else {
    const fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify({ name: CFG.stateName, parents: ['appDataFolder'] })], { type: 'application/json' }));
    fd.append('file', new Blob([body], { type: 'application/json' }));
    const r = await api('upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body: fd });
    stateFileId = (await r.json()).id; LS.set('lb_sfid', stateFileId);
  }
  dirty = false;
}

/* ---------------- speler ---------------- */
const audio = $('#audio');
const player = { item: null, queue: [], qi: -1, sleepAt: 0, sleepEnd: false, direct: false };
const SPEEDS = [1, 1.1, 1.25, 1.5, 1.75, 2, 0.8, 0.9];
let speed = LS.get('lb_speed', 1);
const SLEEPS = [0, 15, 30, 45, 60, -1];
let sleepIdx = 0;

function streamUrl(it) { return `stream/${encodeURIComponent(it.id)}/${it.size}/${encodeURIComponent(it.name.replace(/\//g, '_'))}`; }
function directUrl(it) { return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(it.id)}?alt=media&access_token=${encodeURIComponent(Auth.token() || '')}`; }
function folderQueue(it) { return it.f.items.filter(x => x.kind === 'a'); }

function openItem(it, queue) {
  if (it.kind !== 'a' && typeof Reader !== 'undefined') { Reader.open(it); return; }  // e-books in de lezer, video's in de app
  if (it.kind !== 'a') { window.open(`https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view`, '_blank'); return; }
  player.shuffle = false; player.pool = null;
  play(it, queue || folderQueue(it), true);
}

function play(it, queue, autoplay) {
  if (player.item && player.item !== it) savePos(true);
  player.item = it; player.queue = queue; player.qi = queue.indexOf(it); player.direct = false;
  S.last['F:' + it.f.p] = { id: it.id, at: Date.now() }; touch();
  LS.set('lb_cur', { id: it.id });
  audio.src = swOk ? streamUrl(it) : directUrl(it);
  player.direct = !swOk;
  audio.playbackRate = speed;
  const p = S.pos[it.id];
  player.seekTo = p && !p.done ? Math.max(0, p.t - 3) : 0;
  if (autoplay) audio.play().catch(e => console.warn('play', e));
  updateMeta(); renderPlayer(); showMini(); rerenderCur();
}

audio.addEventListener('loadedmetadata', () => {
  if (player.seekTo) { try { audio.currentTime = player.seekTo; } catch (e) {} player.seekTo = 0; }
  audio.playbackRate = speed;
  renderPlayer();
});
audio.addEventListener('error', () => {
  if (!player.item) return;
  if (!player.direct && Auth.token()) {
    // terugvaloptie: rechtstreeks van Drive (zonder service worker)
    const t = audio.currentTime || (S.pos[player.item.id] || {}).t || 0;
    player.direct = true; player.seekTo = t;
    audio.src = directUrl(player.item); audio.playbackRate = speed;
    audio.play().catch(() => {});
    diag('Streamen via service worker mislukte; rechtstreekse methode gebruikt.');
    return;
  }
  if (!Auth.token() && !Auth.canRefresh()) needLoginBanner();
  else toast('Afspelen mislukt (' + (audio.error && audio.error.code) + ')', 4000);
});
let lastSave = 0;
audio.addEventListener('timeupdate', () => {
  const now = Date.now();
  if (now - lastSave > 5000) { lastSave = now; savePos(false); }
  if (player.sleepAt && now >= player.sleepAt) { audio.pause(); player.sleepAt = 0; sleepIdx = 0; renderPlayer(); toast('Slaaptimer: gestopt'); }
  progressUI();
});
audio.addEventListener('play', () => { renderPlayer(); });
audio.addEventListener('pause', () => { savePos(true); renderPlayer(); if (dirty) sync().catch(() => {}); });
audio.addEventListener('ended', () => {
  savePos(true, true);
  if (player.sleepEnd) { player.sleepEnd = false; sleepIdx = 0; renderPlayer(); toast('Slaaptimer: einde van het bestand'); return; }
  const nx = nextInQueue();
  if (nx && LS.get('lb_auto', true)) play(nx, player.queue, true);
});
function nextInQueue() {
  for (let i = player.qi + 1; i < player.queue.length; i++) {
    const it = player.queue[i];
    if (!player.shuffle || (!isBagger(it) && !listened(it))) return it;
  }
  return null;
}

function savePos(force, done) {
  const it = player.item; if (!it) return;
  const d = audio.duration, t = audio.currentTime;
  if (!isFinite(d) || !d) return;
  if (!force && t < 1) return;
  S.pos[it.id] = { t: done ? d : t, d, at: Date.now(), done: !!done || t > d - 20 };
  touch();
}

function updateMeta() {
  const it = player.item; if (!it || !('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: it.narr || it.f.name, album: it.subject || it.f.name,
    artwork: (it.cover || (it.g && it.g.cover)) ? [{ src: new URL(coverURL(it.cover || it.g.cover), location.href).href, type: 'image/jpeg' }] :
      [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] });
  const ms = navigator.mediaSession;
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) {} };
  set('play', () => audio.play()); set('pause', () => audio.pause());
  set('seekbackward', () => skip(-30)); set('seekforward', () => skip(30));
  set('previoustrack', prevTrack); set('nexttrack', nextTrack);
  set('seekto', d => { audio.currentTime = d.seekTime; });
}
function skip(s) { audio.currentTime = Math.max(0, Math.min((audio.duration || 0) - 1, audio.currentTime + s)); savePos(true); }
function prevTrack() { if (audio.currentTime > 10 || player.qi <= 0) { audio.currentTime = 0; return; } play(player.queue[player.qi - 1], player.queue, true); }
function nextTrack() { const nx = nextInQueue(); if (nx) play(nx, player.queue, true); else toast('Geen volgend bestand'); }

/* ---------------- weergave ---------------- */
let tab = 'search', browsePath = '', narrSel = null, limit = 150;
const normSort = (v, fb) => v === 'score' ? 'cscore' : (v || fb);
const filt = { topic: null, tags: new Set(), kind: 'a', dur: null, minScore: 0, nsfw: new Set(), pref: null, sort: normSort(LS.get('lb_sort', 'rel'), 'rel') };
const DURS = [['d10', '≤ 10 min', 0, 600], ['d20', '10–20 min', 600, 1200], ['d40', '20–40 min', 1200, 2400], ['d60', '40–60 min', 2400, 3600], ['dlong', '> 1 uur', 3600, 1e9]];
const SCORE_FILTS = [[4.2, '★ 4,2+'], [4.0, '★ 4,0+'], [3.75, '★ 3,75+'], [0.01, '★ Met score']];
const NSFW_FILTS = [[1, '🌶 1 Onschuldig'], [2, '🌶 2 Sensueel'], [3, '🌶 3 Expliciet'], [4, '🌶 4 Kinky'], [5, '🌶 5 Extreem']];
const SORTS = [
  ['rel', 'Beste match'],
  ['cscore', '★ Hoog → laag'],
  ['cscore_asc', '★ Laag → hoog'],
  ['pscore', '♥ Persoonlijk'],
  ['nsfw_asc', '🌶 Mild → extreem'],
  ['nsfw_desc', '🌶 Extreem → mild'],
  ['az', 'A–Z'],
  ['short', 'Kortst'],
  ['long', 'Langst'],
  ['year', 'Nieuwste']
];
const BSORTS = SORTS.slice(1);
let browseSort = normSort(LS.get('lb_bsort', 'az'), 'az');
const nf = { sort: normSort(LS.get('lb_nsort', 'count'), 'count'), pref: null, minScore: 0, min: 0 };
const ndf = { sort: normSort(LS.get('lb_ndsort', 'cscore'), 'cscore'), pref: null, minScore: 0, nsfw: new Set() };
const NSORTS = [['count', 'Meeste'], ['cscore', '★ Hoog → laag'], ['pscore', '♥ Persoonlijk'], ['nsfw_asc', '🌶 Mild → extreem'], ['nsfw_desc', '🌶 Extreem → mild'], ['az', 'A–Z']];
const NMINS = [0, 5, 10, 25, 50, 100];
/* knop "⇅ Sort" met daaronder onzichtbaar de keuzelijst: tikken opent de keuzes van de iPhone */
function sortBtn(id, opts, cur) {
  const l = (opts.find(o => o[0] === cur) || opts[0])[1];
  return `<label class="sortbtn" title="Sorteren">⇅ ${esc(l)}${sortSelect(id, opts, cur)}</label>`;
}
function sortSelect(id, opts, cur) { return `<select id="${id}" class="sel">${opts.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('')}</select>`; }
function sortItemsBy(arr, s, relFn) {
  const D = it => it.dur || (s === 'short' ? 1e9 : -1);
  const Y = it => parseInt(it.year || (it.g && it.g.year) || 0, 10) || 0;
  if (s === 'az') arr.sort((a, b) => coll.compare(a.title, b.title));
  else if (s === 'short') arr.sort((a, b) => D(a) - D(b) || coll.compare(a.title, b.title));
  else if (s === 'long') arr.sort((a, b) => D(b) - D(a) || coll.compare(a.title, b.title));
  else if (s === 'cscore') arr.sort((a, b) => catScoreOf(b) - catScoreOf(a) || catCountOf(b) - catCountOf(a) || coll.compare(a.title, b.title));
  else if (s === 'cscore_asc') arr.sort((a, b) => ((catScoreOf(a) || 99) - (catScoreOf(b) || 99)) || catCountOf(b) - catCountOf(a) || coll.compare(a.title, b.title));
  else if (s === 'pscore') arr.sort((a, b) => personalScore(b) - personalScore(a) || catScoreOf(b) - catScoreOf(a) || coll.compare(a.title, b.title));
  else if (s === 'nsfw_asc') arr.sort((a, b) => ((nsfwOf(a) || 9) - (nsfwOf(b) || 9)) || catScoreOf(b) - catScoreOf(a) || coll.compare(a.title, b.title));
  else if (s === 'nsfw_desc') arr.sort((a, b) => nsfwOf(b) - nsfwOf(a) || catScoreOf(b) - catScoreOf(a) || coll.compare(a.title, b.title));
  else if (s === 'year') arr.sort((a, b) => Y(b) - Y(a) || catScoreOf(b) - catScoreOf(a) || coll.compare(a.title, b.title));
  else if (relFn) arr.sort((a, b) => relFn(a) - relFn(b) || coll.compare(a.title, b.title));
  else arr.sort((a, b) => coll.compare(a.title, b.title));
  return arr;
}
const view = $('#view');
const stack = [];

function progOf(it) { const p = S.pos[it.id]; if (!p || !p.d) return null; return p.done ? 1 : p.t / p.d; }
/* cover (via de service worker, die hem één keer van Drive haalt en verkleind bewaart); lukt dat niet, dan blijft het icoon staan */
let coverURL = id => 'thumb/' + id;
function icon(ic, cover) {
  if (!cover) return `<span class="ic">${ic}</span>`;
  return `<span class="ic hc">${ic}<img loading="lazy" decoding="async" alt="" src="${coverURL(cover)}" onerror="this.remove()"></span>`;
}
function itemRow(it) {
  const pr = progOf(it);
  const ic = it.kind === 'a' ? (pr === 1 ? '✓' : '🎧') : it.kind === 'b' ? '📖' : '🎬';
  const inGrp = !!(it.g && grouping());
  const showSc = !inGrp ? catBadge(catScoreOf(it)) : '';
  const showNf = !inGrp ? nsfwBadge(nsfwOf(it)) : '';
  const sub = [showSc, showNf, rateBadge(it.id), it.dur ? '⏱ ' + fmtDur(it.dur) : fmtMB(it.size)];
  const nk = 'N:' + it.narr;
  const narr = it.narr && tab !== 'narr' ? `<span class="who" data-narr="${esc(it.narr)}">🎙 ${esc(it.narr)}${isFav(nk) ? ' ♥' : ''}${rateOf(nk) === -1 ? ' 👎' : ''}</span>` : '';
  const cov = inGrp ? '' : it.cover;  // hoofdstukken binnen een boek: geen herhaalde cover
  const author = inGrp ? '' : it.author;
  return `<li data-it="${it.n}" class="r2${player.item === it ? ' cur' : ''}${isBagger(it) ? ' bad' : ''}">${icon(ic, cov)}<div class="tx"><b>${esc(it.title)}</b></div>` +
    `<div class="btns">${tab === 'recent' ? `<button class="fav" data-unrecent="${esc(it.id)}" title="Uit deze lijst halen">✕</button>` : ''}` +
    `<button class="fav ${isFav(it.id) ? 'on' : ''}" data-fav="${esc(it.id)}">${isFav(it.id) ? '♥' : '♡'}</button>` +
    (it.kind === 'a' ? `<button class="fav" data-it="${it.n}" title="Afspelen">▶︎</button>` : it.kind === 'b' ? `<button class="fav" data-it="${it.n}" title="Lezen / voorlezen">🗣</button>` : `<button class="fav" data-it="${it.n}" title="Video">▶︎</button>`) +
    `</div><div class="meta">${metaLine(author, it.narr, narr, sub, it.tags.slice(0, 8))}` +
    (pr > 0 && pr < 1 ? `<div class="prog"><div style="width:${(pr * 100).toFixed(1)}%"></div></div>` : '') + `</div></li>`;
}
/* auteur en verteller op één regel; is de auteur zelf de verteller, dan maar één keer */
/* alles op één regel: wat niet meer past valt in zijn geheel weg (geen halve woorden, geen tweede regel) */
function metaLine(author, narrName, narrHTML, facts = [], tags = []) {
  const p = facts.filter(Boolean).map(x => {
    const sx = String(x);
    if (sx.startsWith('★')) return `<span class="pc sc">${esc(sx)}</span>`;
    if (sx.startsWith('🌶')) {
      const lv = Math.min(5, Math.max(1, parseInt(sx.replace(/\D+/g, ''), 10) || 3));
      return `<span class="pc nf nf${lv}" title="NSFW ${lv}/5: ${NSFW_LBL[lv]}">${esc(sx)}</span>`;
    }
    return `<span class="pc">${esc(sx)}</span>`;
  });
  if (author && fold(author) !== fold(narrName || '')) p.push(`<span class="pc"><span class="by">${esc(author)}</span></span>`);
  if (narrHTML) p.push(`<span class="pc">${narrHTML}</span>`);
  const seen = new Set();
  for (const t of tags) { const k = fold(t).replace(/[^a-z0-9+]/g, ''); if (k.length < 2 || seen.has(k)) continue; seen.add(k); p.push(`<span class="pc">${esc(t)}</span>`); }
  return p.length ? `<div class="pcs">${p.join('')}</div>` : '';
}
function folderRow(f) {
  const k = 'F:' + f.p;
  return `<li data-folder="${esc(f.p)}"><span class="ic">📁</span><div class="tx"><b>${esc(dirLabel(f))}</b><small>${f.total} bestanden</small></div>` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}">${isFav(k) ? '♥' : '♡'}</button></li>`;
}
function narrRow(n, c) {
  const k = 'N:' + n, ns = narrScores.get(n), nnf = narrNsfw.get(n) || 0;
  const scPart = ns && ns.avg > 0 ? `<span class="cscore-txt">★ ${fmtSc(ns.avg)}</span>` : '';
  const nfPart = nnf > 0 ? `<span class="nf${Math.round(nnf)}">🌶 ${nnf.toFixed(1).replace('.', ',')}</span>` : '';
  const parts = [scPart, nfPart, rateBadge(k) ? esc(rateBadge(k)) : '', esc(c === 1 ? '1 verhaal' : c + ' verhalen')].filter(Boolean).join(' · ');
  return `<li data-narr="${esc(n)}" class="${rateOf(k) === -1 ? 'bad' : ''}"><span class="ic">🎙</span><div class="tx"><b>${esc(n)}</b><small>${parts}</small></div>` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}">${isFav(k) ? '♥' : '♡'}</button></li>`;
}
function shuffleBtn(ctx, label, compact) {
  if (compact) return `<button class="shuf" data-shuffle="${esc(ctx)}">${label}</button>`;
  const m = LS.get('lb_shufmode', 'book') === 'story' ? 'losse verhalen' : 'per boek';
  return `<button class="shuf" data-shuffle="${esc(ctx)}">${label || '🔀 Shuffle'} <span class="cnt">(${m})</span></button>`;
}
function descendants(f, out = []) { for (const it of f.items) out.push(it); for (const c of f.children) descendants(c, out); return out; }
function favPool() {
  const pool = new Set();
  for (const [k, v] of Object.entries(S.fav)) {
    if (!v.on) continue;
    if (k.startsWith('N:')) items.forEach(i => { if (i.narr === k.slice(2)) pool.add(i); });
    else if (k.startsWith('F:')) { const f = byPath.get(k.slice(2)); if (f) descendants(f).forEach(i => pool.add(i)); }
    else if (k.startsWith('G:')) { const g = groups.get(k.slice(2)); if (g) g.items.forEach(i => pool.add(i)); }
    else { const i = itemById.get(k); if (i) pool.add(i); }
  }
  return [...pool];
}
/* shuffle-standen:
   book  = per boek: boeken blijven heel en in volgorde, verhalen en boeken door elkaar
   story = losse verhalen: elk hoofdstuk apart, nooit twee achter elkaar uit hetzelfde boek
   inbook = binnen het huidige boek de hoofdstukken door elkaar
   off   = geen shuffle */
const SHUF_MODES = [['off', '🔀 Shuffle uit'], ['book', '🔀 Per boek'], ['story', '🔀 Losse verhalen'], ['inbook', '🔀 Binnen dit boek']];
function rnd(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function okItem(it) { return it.kind === 'a' && !isBagger(it) && !(it.g && rateOf('G:' + it.g.key) === -1); }
function shuffleQueue(list, mode) {
  const useG = grouping();
  if (mode === 'story' || !useG) {
    const pool = rnd(list.filter(it => okItem(it) && !listened(it)));
    // spreiden: niet twee hoofdstukken uit hetzelfde boek achter elkaar
    for (let i = 1; i < pool.length; i++) {
      if (pool[i].g && pool[i].g === pool[i - 1].g) {
        const j = pool.findIndex((x, k) => k > i && (!x.g || x.g !== pool[i - 1].g));
        if (j > 0) [pool[i], pool[j]] = [pool[j], pool[i]];
      }
    }
    return { q: pool.slice(0, 1000), n: pool.length };
  }
  const units = [], seen = new Set();
  for (const it of list) {
    if (!okItem(it)) continue;
    if (it.g) {
      if (seen.has(it.g)) continue; seen.add(it.g);
      if (it.g.items.some(listened)) continue;
      units.push(it.g.items);
    } else if (!listened(it)) units.push([it]);
  }
  rnd(units);
  return { q: units.slice(0, 300).flat(), n: units.length };
}
function shuffle(list, mode) {
  mode = mode || LS.get('lb_shufmode', 'book');
  if (mode === 'off' || mode === 'inbook') mode = 'book';
  const { q, n } = shuffleQueue(list, mode);
  if (!q.length) { toast('Alles hier heb je al beluisterd (of is gedisliket).', 3500); return; }
  player.shuffle = mode; player.pool = list;
  play(q[0], q, true);
  toast(`${mode === 'story' ? 'Losse verhalen' : 'Per boek'}: ${n.toLocaleString('nl')} nog niet beluisterd`);
}
/* stand wisselen vanuit de speler; het huidige bestand speelt gewoon door */
function setShuffleMode(mode) {
  const it = player.item; if (!it) return;
  let q;
  if (mode === 'off') {
    q = it.g && grouping() ? it.g.items : folderQueue(it);
    player.shuffle = false;
  } else if (mode === 'inbook') {
    if (!it.g) { toast('Dit is geen boek met hoofdstukken'); return; }
    q = [it, ...rnd(it.g.items.filter(x => x !== it && okItem(x) && !listened(x)))];
    player.shuffle = 'inbook';
  } else {
    const pool = player.pool || (it.g ? descendants(it.f.parent || it.f) : folderQueue(it));
    const r = shuffleQueue(pool.filter(x => x !== it), mode).q;
    // huidig boek eerst afmaken bij "per boek"
    const rest = mode === 'book' && it.g ? it.g.items.slice(it.g.items.indexOf(it) + 1) : [];
    q = [it, ...rest, ...r.filter(x => !rest.includes(x))];
    player.shuffle = mode;
    LS.set('lb_shufmode', mode);
  }
  player.queue = q; player.qi = q.indexOf(it);
  renderPlayer(); showMini();
}
function shufflePool(ctx) {
  if (ctx === 'all') return items;
  if (ctx === 'search') return matchItems($('#q').value.trim());
  if (ctx === 'fav') return favPool();
  if (ctx.startsWith('N:')) return items.filter(i => i.narr === ctx.slice(2));
  if (ctx.startsWith('F:')) { const f = byPath.get(ctx.slice(2)); return f ? descendants(f) : []; }
  return [];
}
function listHTML(arr, rowFn, more) {
  return `<ul class="list">${arr.map(rowFn).join('')}</ul>` + (more ? `<button class="more" data-more="1">Meer tonen (${more} over)</button>` : '');
}

function render() {
  $('#backBtn').hidden = !stack.length;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (!items.length) return;
  ({ search: renderSearch, browse: renderBrowse, narr: renderNarr, fav: renderFav, recent: renderRecent })[tab]();
}

function matchItems(q) {
  const toks = fold(q).split(/\s+/).filter(Boolean);
  const tagKeys = [...filt.tags];
  const hideBad = hideBagger() && filt.pref !== 'dislike';
  const dr = filt.dur && DURS.find(d => d[0] === filt.dur);
  const res = [];
  for (const it of items) {
    if (filt.kind !== 'all' && it.kind !== filt.kind) continue;
    if (hideBad && isBagger(it)) continue;
    if (filt.pref === 'like' && !isLikedItem(it)) continue;
    if (filt.pref === 'dislike' && !isBagger(it)) continue;
    if (filt.minScore > 0 && catScoreOf(it) < filt.minScore) continue;
    if (filt.nsfw.size && !filt.nsfw.has(nsfwOf(it))) continue;
    if (dr && !(it.dur > dr[2] && it.dur <= dr[3])) continue;
    if (filt.topic && it.f.parts[0] !== filt.topic) continue;
    if (tagKeys.length && !tagKeys.every(t => it.tags.some(x => x.toLowerCase() === t))) continue;
    if (toks.length && !toks.every(t => it.hay.includes(t))) continue;
    res.push(it);
  }
  const fq = fold(q.trim());
  const rel = it => (fq && fold(it.title).includes(fq) ? 0 : 1);
  return sortItemsBy(res, filt.sort, rel);
}

function renderSearch() {
  const q = $('#q').value.trim();
  let h = '<div class="chips">' + topics.map(t => `<button class="chip ${filt.topic === t ? 'on' : ''}" data-topic="${esc(t)}">${esc(topicLabel(t))}</button>`).join('') + '</div>';
  // tweede rij: alleen tags die in de huidige resultaten voorkomen, met aantal
  const res = matchItems(q);
  const tc = new Map();
  for (const it of res) for (const t of it.tags) { const k = t.toLowerCase(); if (!filt.tags.has(k)) tc.set(k, (tc.get(k) || 0) + 1); }
  const topicNames = new Set(topics.map(t => topicLabel(t).toLowerCase()));
  const avail = [...tc.entries()].filter(([t, c]) => (c < res.length || res.length < 3) && !(!filt.topic && topicNames.has(tagName(t).toLowerCase()))).sort((a, b) => (LAST.has(tagName(a[0])) - LAST.has(tagName(b[0]))) || b[1] - a[1]).slice(0, 50);
  h += '<div class="chips">' + [...filt.tags].map(t => `<button class="chip on" data-tag="${esc(t)}">${esc(tagName(t))} ✕</button>`).join('') +
    avail.map(([t, c]) => `<button class="chip" data-tag="${esc(t)}">${esc(tagName(t))} <span class="cnt">${c.toLocaleString('nl')}</span></button>`).join('') + '</div>';
  // derde rij: soort & speelduur
  h += '<div class="chips">' +
    [['a', '🎧 Audio'], ['b', '📖 Boeken'], ['v', '🎬 Video'], ['all', 'Alles']].map(([k, l]) => `<button class="chip ${filt.kind === k ? 'on' : ''}" data-kind="${k}">${l}</button>`).join('') +
    (!hasDur ? [] : DURS).map(([k, l]) => `<button class="chip ${filt.dur === k ? 'on' : ''}" data-dur="${k}">⏱ ${l}</button>`).join('') + '</div>';
  // vierde rij: filter op persoonlijke waardering (♥ / 👎), catalogusscore (★) én NSFW-intensiteit (🌶 1–5)
  h += '<div class="chips">' +
    `<button class="chip ${filt.pref === 'like' ? 'on' : ''}" data-pref="like">♥ Geliket</button>` +
    `<button class="chip bad-chip ${filt.pref === 'dislike' ? 'on' : ''}" data-pref="dislike">👎 Dislike</button>` +
    SCORE_FILTS.map(([v, l]) => `<button class="chip sc-chip ${filt.minScore === v ? 'on' : ''}" data-minsc="${v}">${l}</button>`).join('') +
    '</div>';
  h += '<div class="chips">' +
    NSFW_FILTS.map(([v, l]) => `<button class="chip nf-chip ${filt.nsfw.has(v) ? 'on' : ''}" data-nsfw="${v}">${l}</button>`).join('') +
    '</div>';
  const hasFilter = !!(q || filt.tags.size || filt.topic || filt.dur || filt.minScore || filt.nsfw.size || filt.pref || filt.sort !== 'rel');
  if (!hasFilter) {
    h += '<p class="msg">Typ een titel, verteller of onderwerp, of kies hierboven een onderdeel, tag, ★ score of 🌶 NSFW-niveau.</p>' +
      `<div class="ctrl">${shuffleBtn('all', '🔀 Verras me (hele bibliotheek)')}</div>`;
    view.innerHTML = h; return;
  }
  if (q) {
    const fq = fold(q);
    const ns = [...narrators.entries()].filter(([n]) => fold(n).includes(fq) && !(hideBagger() && filt.pref !== 'dislike' && rateOf('N:' + n) === -1)).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (ns.length) h += '<div class="hdr"><h3>Vertellers</h3></div>' + listHTML(ns, ([n, c]) => narrRow(n, c));
    const fs = folders.filter(f => f.p && f.parts[0] !== '5 GWA' && f.items.length && fold(f.name).includes(fq) && (!filt.topic || f.parts[0] === filt.topic)).slice(0, 12);
    if (fs.length) h += '<div class="hdr"><h3>Mappen</h3></div>' + listHTML(fs, folderRow);
  }
  h += `<div class="hdr"><h3>Bestanden <span class="small">${res.length.toLocaleString('nl')}</span></h3><div class="hbtns">${res.length ? shuffleBtn('search', '🔀 Shuffle', true) : ''}${sortBtn('sortSel', SORTS, filt.sort)}</div></div>`;
  h += res.length ? itemsHTML(res, limit) : '<p class="msg">Niets gevonden.</p>';
  view.innerHTML = h;
  lastList = res;
}
let lastList = [];

function renderBrowse() {
  const f = byPath.get(browsePath) || byPath.get('');
  const crumbs = [];
  for (let c = f; c; c = c.parent) crumbs.unshift(c);
  let h = '<div class="crumbs">' + crumbs.map(c => `<span data-folder="${esc(c.p)}">${esc(dirLabel(c))}</span>`).join(' › ') + '</div>';
  const aud = f.items.filter(x => x.kind === 'a');
  const asBook = c => grouping() && !c.children.length && groups.get('F|' + c.p);
  const subFolders = f.children.filter(c => !asBook(c));
  const bookChildren = f.children.map(asBook).filter(Boolean);
  const canSort = (f.items.length + bookChildren.length) >= 2;
  if (aud.length) {
    const lastId = (S.last['F:' + f.p] || {}).id;
    const resume = aud.find(x => x.id === lastId && !(S.pos[x.id] || {}).done) || aud.find(x => !(S.pos[x.id] || {}).done) || aud[0];
    h += `<div class="ctrl small"><button data-playfolder="${esc(f.p)}">▶︎ ${S.pos[resume.id] ? 'Verder: ' + esc(resume.title).slice(0, 40) : 'Map afspelen'}</button>` +
      `<button data-fav="${esc('F:' + f.p)}">${isFav('F:' + f.p) ? '♥ Favoriet' : '♡ Favoriet'}</button>${shuffleBtn('F:' + f.p)}${canSort ? sortBtn('bsortSel', BSORTS, browseSort) : ''}</div>`;
  } else if (f.p) {
    h += `<div class="ctrl small">${shuffleBtn('F:' + f.p, '🔀 Shuffle uit deze map')}${canSort ? sortBtn('bsortSel', BSORTS, browseSort) : ''}</div>`;
  }
  // submappen die zelf één boek zijn, meesorteren op de gekozen volgorde
  if (bookChildren.length && browseSort !== 'az') {
    const gScore = g => g.cscore || 0;
    const gNsfw = g => g.nsfw || 0;
    const gPScore = g => rateOf('G:' + g.key) === -1 ? -3 : (isFav('G:' + g.key) ? 2 : 0) + (g.narr && isFav('N:' + g.narr) ? 1 : 0);
    if (browseSort === 'cscore') bookChildren.sort((a, b) => gScore(b) - gScore(a) || (b.ccount || 0) - (a.ccount || 0) || coll.compare(a.title, b.title));
    else if (browseSort === 'cscore_asc') bookChildren.sort((a, b) => ((gScore(a) || 99) - (gScore(b) || 99)) || coll.compare(a.title, b.title));
    else if (browseSort === 'pscore') bookChildren.sort((a, b) => gPScore(b) - gPScore(a) || gScore(b) - gScore(a) || coll.compare(a.title, b.title));
    else if (browseSort === 'nsfw_asc') bookChildren.sort((a, b) => ((gNsfw(a) || 9) - (gNsfw(b) || 9)) || gScore(b) - gScore(a) || coll.compare(a.title, b.title));
    else if (browseSort === 'nsfw_desc') bookChildren.sort((a, b) => gNsfw(b) - gNsfw(a) || gScore(b) - gScore(a) || coll.compare(a.title, b.title));
    else if (browseSort === 'short') bookChildren.sort((a, b) => (a.dur || 1e9) - (b.dur || 1e9));
    else if (browseSort === 'long') bookChildren.sort((a, b) => (b.dur || -1) - (a.dur || -1));
  }
  const sortedItems = browseSort === 'az' ? f.items : sortItemsBy(f.items.slice(), browseSort);
  h += `<ul class="list">${subFolders.map(folderRow).join('')}${bookChildren.map(groupRow).join('')}</ul>` + itemsHTML(sortedItems, limit);
  view.innerHTML = h;
  lastList = sortedItems;
}

function renderNarr() {
  const q = fold($('#q').value.trim());
  if (narrSel) {
    const k = 'N:' + narrSel, ns = narrScores.get(narrSel), nnf = narrNsfw.get(narrSel) || 0;
    const allArr = items.filter(i => i.narr === narrSel);
    const heard = allArr.filter(listened).length;
    const hideBad = hideBagger() && ndf.pref !== 'dislike';
    const arr = allArr.filter(it => {
      if (hideBad && rateOf(it.id) === -1) return false;
      if (ndf.pref === 'like' && !isFav(it.id) && !(it.g && isFav('G:' + it.g.key))) return false;
      if (ndf.pref === 'dislike' && rateOf(it.id) !== -1 && !(it.g && rateOf('G:' + it.g.key) === -1)) return false;
      if (ndf.minScore > 0 && catScoreOf(it) < ndf.minScore) return false;
      if (ndf.nsfw.size && !ndf.nsfw.has(nsfwOf(it))) return false;
      return true;
    });
    sortItemsBy(arr, ndf.sort);
    let h = `<div class="narrhead"><h2>🎙 ${esc(narrSel)}</h2>` +
      `<p class="small">${allArr.length} verhalen · ${heard} beluisterd</p>` +
      `<div class="ctrl">${voteHTML(k, ns ? ns.avg : 0, ns ? ns.cnt : 0, ' met score', nnf)}</div>` +
      `<div class="ctrl small">${shuffleBtn(k)}</div></div>`;
    h += '<div class="chips">' + sortBtn('ndsortSel', BSORTS, ndf.sort) +
      `<button class="chip ${ndf.pref === 'like' ? 'on' : ''}" data-ndpref="like">♥ Geliket</button>` +
      `<button class="chip bad-chip ${ndf.pref === 'dislike' ? 'on' : ''}" data-ndpref="dislike">👎 Dislike</button>` +
      SCORE_FILTS.map(([v, l]) => `<button class="chip sc-chip ${ndf.minScore === v ? 'on' : ''}" data-ndmin="${v}">${l}</button>`).join('') +
      '</div>';
    h += '<div class="chips">' +
      NSFW_FILTS.map(([v, l]) => `<button class="chip nf-chip ${ndf.nsfw.has(v) ? 'on' : ''}" data-ndnsfw="${v}">${l}</button>`).join('') +
      '</div>';
    h += arr.length ? itemsHTML(arr, limit) : '<p class="msg">Geen verhalen met dit filter.</p>';
    view.innerHTML = h; lastList = arr; return;
  }
  const hb = hideBagger() && nf.pref !== 'dislike';
  const arr = [...narrators.entries()].filter(([n, c]) => {
    const k = 'N:' + n, v = rateOf(k), ns = narrScores.get(n);
    const navg = ns ? ns.avg : 0;
    if (q && !fold(n).includes(q)) return false;
    if (hb && v === -1) return false;
    if (nf.pref === 'like' && !isFav(k)) return false;
    if (nf.pref === 'dislike' && v !== -1) return false;
    if (nf.minScore > 0 && navg < nf.minScore) return false;
    return c >= nf.min;
  });
  const nCat = n => (narrScores.get(n) || {}).avg || 0;
  const nNf = n => narrNsfw.get(n) || 0;
  const nPers = n => (rateOf('N:' + n) === -1 ? -2 : 0) + (isFav('N:' + n) ? 2 : 0);
  if (nf.sort === 'az') arr.sort((a, b) => coll.compare(a[0], b[0]));
  else if (nf.sort === 'cscore') arr.sort((a, b) => nCat(b[0]) - nCat(a[0]) || b[1] - a[1] || coll.compare(a[0], b[0]));
  else if (nf.sort === 'pscore') arr.sort((a, b) => nPers(b[0]) - nPers(a[0]) || nCat(b[0]) - nCat(a[0]) || b[1] - a[1]);
  else if (nf.sort === 'nsfw_asc') arr.sort((a, b) => ((nNf(a[0]) || 9) - (nNf(b[0]) || 9)) || nCat(b[0]) - nCat(a[0]) || b[1] - a[1]);
  else if (nf.sort === 'nsfw_desc') arr.sort((a, b) => nNf(b[0]) - nNf(a[0]) || nCat(b[0]) - nCat(a[0]) || b[1] - a[1]);
  else arr.sort((a, b) => b[1] - a[1] || coll.compare(a[0], b[0]));
  let h = '<div class="chips">' + sortBtn('nsortSel', NSORTS, nf.sort) +
    `<button class="chip ${nf.pref === 'like' ? 'on' : ''}" data-npref="like">♥ Geliket</button>` +
    `<button class="chip bad-chip ${nf.pref === 'dislike' ? 'on' : ''}" data-npref="dislike">👎 Dislike</button>` +
    [[4.0, '★ 4,0+'], [3.75, '★ 3,75+'], [0.01, '★ Met score']].map(([v, l]) => `<button class="chip sc-chip ${nf.minScore === v ? 'on' : ''}" data-nminsc="${v}">${l}</button>`).join('') +
    '</div>';
  h += '<div class="chips">' + NMINS.map(m => `<button class="chip ${nf.min === m ? 'on' : ''}" data-nmin="${m}">${m ? m + '+ verhalen' : 'Alle aantallen'}</button>`).join('') + '</div>';
  h += `<p class="small">${arr.length.toLocaleString('nl')} vertellers. Typ bovenin om op naam te zoeken.</p>`;
  view.innerHTML = h + listHTML(arr.slice(0, limit), ([n, c]) => narrRow(n, c), Math.max(0, arr.length - limit));
}

function renderFav() {
  const keys = Object.entries(S.fav).filter(([, v]) => v.on).sort((a, b) => b[1].at - a[1].at).map(([k]) => k);
  const ns = keys.filter(k => k.startsWith('N:')).map(k => k.slice(2));
  const fs = keys.filter(k => k.startsWith('F:')).map(k => byPath.get(k.slice(2))).filter(Boolean);
  const gs = keys.filter(k => k.startsWith('G:')).map(k => groups.get(k.slice(2))).filter(Boolean);
  const is = keys.filter(k => !/^[NFG]:/.test(k)).map(k => itemById.get(k)).filter(Boolean);
  let h = '';
  if (gs.length) h += '<div class="hdr"><h3>Boeken</h3></div>' + `<ul class="list">${gs.map(groupRow).join('')}</ul>`;
  if (!keys.length) h = '<p class="msg">Nog geen likes. Tik op ♡ bij een verhaal, boek, map of verteller.</p>';
  else h += `<div class="ctrl small">${shuffleBtn('fav', '🔀 Shuffle uit al je favorieten')}</div>`;
  if (ns.length) h += '<div class="hdr"><h3>Vertellers</h3></div>' + listHTML(ns, n => narrRow(n, narrators.get(n) || 0));
  if (fs.length) h += '<div class="hdr"><h3>Mappen en boeken</h3></div>' + listHTML(fs, folderRow);
  if (is.length) h += '<div class="hdr"><h3>Verhalen</h3></div>' + itemsHTML(is, 1e9);
  // alles wat je met 👎 (dislike/bagger) hebt gemarkeerd, met een knop om het terug te zetten
  const bad = Object.entries(S.rate).filter(([, r]) => r.v === -1).sort((a, b) => b[1].at - a[1].at).map(([k]) => k);
  if (bad.length) {
    const lbl = k => k.startsWith('N:') ? '🎙 ' + k.slice(2) : k.startsWith('G:') ? '📚 ' + ((groups.get(k.slice(2)) || {}).title || '?') :
      '🎧 ' + ((itemById.get(k) || {}).title || '?');
    h += `<div class="hdr"><h3>👎 Dislike <span class="small">${bad.length}</span></h3><button class="shuf" data-togglebad="1">${showBadList ? 'Verbergen' : 'Tonen'}</button></div>`;
    if (showBadList) h += `<ul class="list">${bad.map(k => `<li class="bad-li"><div class="tx"><b>${esc(lbl(k))}</b></div><button class="shuf" data-unbad="${esc(k)}">Terugzetten</button></li>`).join('')}</ul>`;
  }
  view.innerHTML = h; lastList = is;
}

function renderRecent() {
  const vis = Object.entries(S.pos).filter(([, p]) => !p.hidden);
  const arr = vis.filter(([, p]) => !p.done).sort((a, b) => b[1].at - a[1].at)
    .map(([id]) => itemById.get(id)).filter(Boolean).slice(0, 100);
  const done = vis.filter(([, p]) => p.done).sort((a, b) => b[1].at - a[1].at)
    .map(([id]) => itemById.get(id)).filter(Boolean).slice(0, 50);
  let h = `<div class="hdr"><h3>Verder luisteren</h3>${arr.length ? '<button class="shuf" data-clearrecent="open">Lijst leegmaken</button>' : ''}</div>` +
    (arr.length ? itemsHTML(arr, 1e9) : '<p class="msg">Nog niets begonnen.</p>');
  if (done.length) h += '<div class="hdr"><h3>Onlangs uitgeluisterd</h3><button class="shuf" data-clearrecent="done">Lijst leegmaken</button></div>' + itemsHTML(done, 1e9);
  h += '<p class="small">✕ haalt iets alleen uit deze lijst. Het blijft als beluisterd tellen, dus shuffle slaat het nog steeds over.</p>';
  view.innerHTML = h; lastList = arr.concat(done);
}

function rerenderCur() { document.querySelectorAll('ul.list li.cur').forEach(li => li.classList.remove('cur'));
  if (player.item) document.querySelectorAll(`ul.list li[data-it="${player.item.n}"]`).forEach(li => li.classList.add('cur')); }

/* ---------------- spelerweergave ---------------- */
function showMini() { $('#mini').hidden = !player.item; document.body.classList.toggle('has-mini', !!player.item); }
function progressUI() {
  const d = audio.duration || 0, t = audio.currentTime || 0;
  $('#miniProg div').style.width = d ? (t / d * 100) + '%' : '0';
  if (!$('#player').hidden && !seeking) { $('#plSeek').value = d ? Math.round(t / d * 1000) : 0; $('#plCur').textContent = fmtT(t); $('#plDur').textContent = fmtT(d); }
}
function renderPlayer() {
  const it = player.item; if (!it) return;
  const playing = !audio.paused;
  $('#miniTitle').textContent = it.title; $('#miniSub').textContent = it.narr || it.f.name;
  $('#miniPlay').textContent = playing ? '❚❚' : '▶︎'; $('#plPlay').textContent = playing ? '❚❚' : '▶︎';
  $('#plTitle').textContent = it.title;
  const g = it.g, cover = it.cover || (g && g.cover), desc = it.desc || (g && g.desc);
  const pc = $('#plCover');
  if (cover) { const u = coverURL(cover); if (pc.getAttribute('src') !== u) { pc.src = u; pc.onerror = () => pc.hidden = true; } pc.hidden = false; } else { pc.hidden = true; pc.removeAttribute('src'); }
  $('#plInfo').textContent = [g && g.title !== it.title ? '📚 ' + g.title : '', it.author || (g && g.author) || '', it.series || '', it.year || (g && g.year) || ''].filter(Boolean).join(' · ');
  $('#plDescW').hidden = !desc; $('#plDesc').textContent = desc || '';
  const nk = 'N:' + it.narr, ns = it.narr ? narrScores.get(it.narr) : null;
  $('#plNarrRow').hidden = !it.narr;
  $('#plNarr').textContent = it.narr ? '🎙 ' + it.narr + (ns && ns.avg > 0 ? ' · ★ ' + fmtSc(ns.avg) : '') + (rateOf(nk) === -1 ? ' 👎' : '') : '';
  $('#plNarrFav').textContent = isFav(nk) ? '♥' : '♡'; $('#plNarrFav').classList.toggle('on', isFav(nk));
  $('#plRate').innerHTML = voteHTML(it.id, catScoreOf(it), catCountOf(it), '', nsfwOf(it));
  $('#miniSub').textContent = (player.shuffle ? '🔀 ' : '') + (it.narr || it.f.name);
  $('#plFolder').textContent = '📁 ' + it.f.p;
  $('#plTags').textContent = it.tags.join(' · ');
  $('#plSpeed').textContent = speed + '×';
  const sl = SLEEPS[sleepIdx];
  $('#plSleep').textContent = sl === 0 ? 'Slaaptimer uit' : sl === -1 ? 'Stop na dit bestand' : `Stop over ${Math.max(1, Math.round((player.sleepAt - Date.now()) / 60000))} min`;
  $('#plFav').textContent = isFav(it.id) ? '♥' : '♡'; $('#plFav').classList.toggle('on', isFav(it.id));
  $('#plScript').hidden = !it.script;
  const sm = player.shuffle || 'off';
  $('#plShuf').textContent = (SHUF_MODES.find(m => m[0] === sm) || SHUF_MODES[0])[1];
  $('#plShuf').classList.toggle('sel', !!player.shuffle);
  $('#plQueue').textContent = player.shuffle === 'inbook' ? `🔀 Hoofdstukken van "${it.g ? it.g.title : ''}" door elkaar` :
    player.shuffle === 'story' ? '🔀 Losse verhalen door elkaar, alleen nog niet beluisterd' :
    player.shuffle ? '🔀 Per boek: boeken blijven heel, alleen nog niet beluisterd' :
    it.g && player.queue === it.g.items ? `Deel ${player.qi + 1} van ${it.g.items.length} van "${it.g.title}"` :
    player.queue.length > 1 ? `Bestand ${player.qi + 1} van ${player.queue.length} in deze map` : '';
  progressUI();
}
let seeking = false;

/* ---------------- gebeurtenissen ---------------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-togglebad],[data-unbad],[data-shufgrp],[data-grp],[data-playgrp],[data-unrecentg],[data-dur],[data-minsc],[data-nsfw],[data-pref],[data-ndmin],[data-ndnsfw],[data-ndpref],[data-npref],[data-nminsc],[data-nmin],[data-unrecent],[data-clearrecent],[data-rate],[data-shuffle],[data-fav],[data-it],[data-folder],[data-narr],[data-more],[data-topic],[data-tag],[data-kind],[data-playfolder]');
  if (!t) return;
  if (t.dataset.togglebad !== undefined) { showBadList = !showBadList; const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.unbad !== undefined) { S.rate[t.dataset.unbad] = { v: 0, at: Date.now() }; touch(); const y = scrollY; render(); scrollTo(0, y); toast('Teruggezet'); return; }
  if (t.dataset.shufgrp !== undefined) {
    const g = groups.get(t.dataset.shufgrp); if (!g) return;
    let q = rnd(g.items.filter(x => okItem(x) && !listened(x)));
    if (!q.length) { if (!confirm('Je hebt alle hoofdstukken al beluisterd. Toch alles door elkaar afspelen?')) return; q = rnd(g.items.slice()); }
    player.shuffle = 'inbook'; player.pool = g.items; play(q[0], q, true); return;
  }
  if (t.dataset.grp !== undefined) {
    const k = t.dataset.grp; openGroups.has(k) ? openGroups.delete(k) : openGroups.add(k);
    const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.playgrp !== undefined) {
    e.stopPropagation(); const g = groups.get(t.dataset.playgrp); if (!g) return;
    player.shuffle = false; play(groupResume(g), g.items, true); return;
  }
  if (t.dataset.unrecentg !== undefined) {
    e.stopPropagation(); const g = groups.get(t.dataset.unrecentg); const now = Date.now();
    if (g) for (const it of g.items) { const p = S.pos[it.id]; if (p) { p.hidden = true; p.at = now; } }
    touch(); render(); return;
  }
  if (t.dataset.dur !== undefined) { filt.dur = filt.dur === t.dataset.dur ? null : t.dataset.dur; limit = 150; render(); return; }
  if (t.dataset.minsc !== undefined) { const v = +t.dataset.minsc; filt.minScore = filt.minScore === v ? 0 : v; limit = 150; render(); return; }
  if (t.dataset.nsfw !== undefined) { const v = +t.dataset.nsfw; filt.nsfw.has(v) ? filt.nsfw.delete(v) : filt.nsfw.add(v); limit = 150; render(); return; }
  if (t.dataset.pref !== undefined) { filt.pref = filt.pref === t.dataset.pref ? null : t.dataset.pref; limit = 150; render(); return; }
  if (t.dataset.ndmin !== undefined) { const v = +t.dataset.ndmin; ndf.minScore = ndf.minScore === v ? 0 : v; limit = 150; render(); return; }
  if (t.dataset.ndnsfw !== undefined) { const v = +t.dataset.ndnsfw; ndf.nsfw.has(v) ? ndf.nsfw.delete(v) : ndf.nsfw.add(v); limit = 150; render(); return; }
  if (t.dataset.ndpref !== undefined) { ndf.pref = ndf.pref === t.dataset.ndpref ? null : t.dataset.ndpref; limit = 150; render(); return; }
  if (t.dataset.npref !== undefined) { nf.pref = nf.pref === t.dataset.npref ? null : t.dataset.npref; limit = 150; render(); return; }
  if (t.dataset.nminsc !== undefined) { const v = +t.dataset.nminsc; nf.minScore = nf.minScore === v ? 0 : v; limit = 150; render(); return; }
  if (t.dataset.nmin !== undefined) { nf.min = +t.dataset.nmin; limit = 150; render(); return; }
  if (t.dataset.unrecent !== undefined) {
    e.stopPropagation();
    const p = S.pos[t.dataset.unrecent];
    if (p) { p.hidden = true; p.at = Date.now(); touch(); }
    render(); return;
  }
  if (t.dataset.clearrecent !== undefined) {
    const done = t.dataset.clearrecent === 'done';
    if (!confirm(done ? 'Lijst "Onlangs uitgeluisterd" leegmaken?' : 'Lijst "Verder luisteren" leegmaken? Je luisterposities blijven bewaard.')) return;
    const now = Date.now();
    for (const p of Object.values(S.pos)) if (!p.hidden && !!p.done === done) { p.hidden = true; p.at = now; }
    touch(); render(); return;
  }
  if (t.dataset.rate !== undefined) {
    e.stopPropagation();
    const i = t.dataset.rate.lastIndexOf('|');
    const key = t.dataset.rate.slice(0, i), v = +t.dataset.rate.slice(i + 1);
    const before = rateOf(key), beforeFav = isFav(key);
    setRate(key, v);
    const redraw = () => { if (!$('#player').hidden) renderPlayer(); else { const y = scrollY; render(); scrollTo(0, y); } };
    if (v === -1 && rateOf(key) === -1) {
      toast(key.startsWith('N:') ? 'Verteller gedisliket: verborgen bij zoeken en shuffle.' : 'Dislike: verborgen bij zoeken en shuffle.', 7000,
        ['Ongedaan maken', () => { S.rate[key] = { v: before, at: Date.now() }; if (beforeFav) S.fav[key] = { on: true, at: Date.now() }; touch(); redraw(); toast('Hersteld'); }]);
    }
    redraw();
    return;
  }
  if (t.dataset.shuffle !== undefined) { shuffle(shufflePool(t.dataset.shuffle)); return; }
  if (t.dataset.fav !== undefined) {
    e.stopPropagation(); const on = toggleFav(t.dataset.fav);
    if (!$('#player').hidden) { renderPlayer(); return; }
    if (t.classList.contains('likebtn') || tab === 'fav' || filt.pref || nf.pref || ndf.pref || filt.sort === 'pscore') {
      const y = scrollY; render(); scrollTo(0, y); return;
    }
    t.classList.toggle('on', on); t.textContent = t.textContent.includes('Favoriet') ? (on ? '♥ Favoriet' : '♡ Favoriet') : (on ? '♥' : '♡');
    return;
  }
  if (t.dataset.it !== undefined) { const it = items[+t.dataset.it]; openItem(it, it.g && grouping() ? it.g.items : folderQueue(it)); return; }
  if (t.dataset.folder !== undefined) { pushState(); tab = 'browse'; browsePath = t.dataset.folder; limit = 150; render(); scrollTo(0, 0); return; }
  if (t.dataset.narr !== undefined) { pushState(); tab = 'narr'; narrSel = t.dataset.narr; limit = 150; render(); scrollTo(0, 0); return; }
  if (t.dataset.more) { limit += 300; render(); return; }
  if (t.dataset.topic !== undefined) { filt.topic = filt.topic === t.dataset.topic ? null : t.dataset.topic; limit = 150; render(); return; }
  if (t.dataset.tag !== undefined) { const k = t.dataset.tag.toLowerCase(); filt.tags.has(k) ? filt.tags.delete(k) : filt.tags.add(k); limit = 150; render(); return; }
  if (t.dataset.kind !== undefined) { filt.kind = t.dataset.kind; limit = 150; render(); return; }
  if (t.dataset.playfolder !== undefined) {
    const f = byPath.get(t.dataset.playfolder); const aud = folderQueue(f.items[0] || { f });
    const lastId = (S.last['F:' + f.p] || {}).id;
    const it = aud.find(x => x.id === lastId && !(S.pos[x.id] || {}).done) || aud.find(x => !(S.pos[x.id] || {}).done) || aud[0];
    if (it) { player.shuffle = false; play(it, aud, true); }
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'sortSel') { filt.sort = e.target.value; LS.set('lb_sort', filt.sort); limit = 150; render(); }
  if (e.target.id === 'bsortSel') { browseSort = e.target.value; LS.set('lb_bsort', browseSort); limit = 150; render(); }
  if (e.target.id === 'nsortSel') { nf.sort = e.target.value; LS.set('lb_nsort', nf.sort); limit = 150; render(); }
  if (e.target.id === 'ndsortSel') { ndf.sort = e.target.value; LS.set('lb_ndsort', ndf.sort); limit = 150; render(); }
});
function pushState() { stack.push({ tab, browsePath, narrSel, q: $('#q').value, y: scrollY }); }
$('#backBtn').onclick = () => { const s = stack.pop(); if (!s) return; tab = s.tab; browsePath = s.browsePath; narrSel = s.narrSel; $('#q').value = s.q; render(); scrollTo(0, s.y); };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  if (tab === b.dataset.tab) { if (tab === 'browse') browsePath = ''; if (tab === 'narr') narrSel = null; }
  stack.length = 0; tab = b.dataset.tab; limit = 150; render(); scrollTo(0, 0);
});
let qT;
$('#q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { if (tab !== 'narr' || narrSel) { tab = 'search'; narrSel = null; } limit = 150; render(); }, 220); });
$('#mini').onclick = e => { if (e.target.id === 'miniPlay') return; $('#player').hidden = false; renderPlayer(); };
$('#miniPlay').onclick = () => { audio.paused ? audio.play() : audio.pause(); };
$('#plPlay').onclick = () => { audio.paused ? audio.play() : audio.pause(); };
$('#plClose').onclick = () => { $('#player').hidden = true; render(); };
$('#plBack').onclick = () => skip(-30);
$('#plFwd').onclick = () => skip(30);
$('#plPrev').onclick = prevTrack;
$('#plNext').onclick = nextTrack;
$('#plSeek').addEventListener('input', () => { seeking = true; $('#plCur').textContent = fmtT($('#plSeek').value / 1000 * (audio.duration || 0)); });
$('#plSeek').addEventListener('change', () => { seeking = false; if (audio.duration) { audio.currentTime = $('#plSeek').value / 1000 * audio.duration; savePos(true); } });
$('#plSpeed').onclick = () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; LS.set('lb_speed', speed); audio.playbackRate = speed; renderPlayer(); };
$('#plSleep').onclick = () => {
  sleepIdx = (sleepIdx + 1) % SLEEPS.length; const v = SLEEPS[sleepIdx];
  player.sleepAt = v > 0 ? Date.now() + v * 60000 : 0; player.sleepEnd = v === -1; renderPlayer();
};
$('#plFav').onclick = () => { if (player.item) { toggleFav(player.item.id); renderPlayer(); } };
$('#plScript').onclick = () => { if (player.item && player.item.script) window.open(`https://drive.google.com/file/d/${player.item.script}/view`, '_blank'); };
$('#plDrive').onclick = () => { if (player.item) window.open(`https://drive.google.com/file/d/${player.item.id}/view`, '_blank'); };
$('#plNarr').onclick = () => { if (!player.item || !player.item.narr) return; $('#player').hidden = true; pushState(); tab = 'narr'; narrSel = player.item.narr; render(); scrollTo(0, 0); };
$('#plShuf').onclick = () => {
  if (!player.item) return;
  const order = SHUF_MODES.map(m => m[0]).filter(m => m !== 'inbook' || (player.item.g && grouping()));
  const cur = order.indexOf(player.shuffle || 'off');
  setShuffleMode(order[(cur + 1) % order.length]);
};
$('#plNarrFav').onclick =() => { if (player.item && player.item.narr) { toggleFav('N:' + player.item.narr); renderPlayer(); } };
$('#setBad').onchange = e => { LS.set('lb_showbad', e.target.checked); render(); };
$('#setGroup').onchange = e => { LS.set('lb_group', e.target.checked); render(); };
$('#plFolder').onclick =() => { if (!player.item) return; $('#player').hidden = true; pushState(); tab = 'browse'; browsePath = player.item.f.p; render(); scrollTo(0, 0); };
setInterval(() => { if (!$('#player').hidden && player.sleepAt) renderPlayer(); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { savePos(true); if (dirty) sync().catch(() => {}); } });

/* instellingen */
$('#setBtn').onclick = () => { $('#settings').hidden = false; $('#setAuto').checked = LS.get('lb_auto', true); $('#setBad').checked = LS.get('lb_showbad', false); $('#setGroup').checked = grouping();
  $('#setSecret').value = ''; $('#setSecret').placeholder = LS.get('lb_secret') ? 'Client secret is opgeslagen' : 'Client secret (optioneel)';
  const ex = Auth.exp();
  $('#setStatus').textContent = (Auth.token() ? `Verbonden, token geldig tot ${new Date(ex).toLocaleTimeString('nl')}` : 'Niet verbonden') +
    (Auth.canRefresh() ? ' · blijft ingelogd' : ' · zonder client secret') + ` · ${items.length.toLocaleString('nl')} bestanden in de index` +
    (swOk ? '' : ' · service worker niet actief'); };
$('#setClose').onclick = () => { $('#settings').hidden = true; };
$('#setAuto').onchange = e => LS.set('lb_auto', e.target.checked);
$('#setSaveSecret').onclick = () => { const v = $('#setSecret').value.trim(); if (!v) { toast('Plak eerst het client secret'); return; } LS.set('lb_secret', v); Auth.login(); };
$('#setDelSecret').onclick = () => { LS.del('lb_secret'); LS.del('lb_rt'); toast('Client secret gewist'); $('#setBtn').onclick(); };
$('#setReindex').onclick = async () => { $('#settings').hidden = true; await start(true); };
$('#setSync').onclick = () => sync().then(() => toast('Gesynchroniseerd')).catch(e => toast('Synchroniseren mislukt: ' + e.message, 5000));
$('#setLogin').onclick = () => Auth.login();
$('#setLogout').onclick = () => Auth.logout();
function diag(m) { $('#setDiag').textContent += m + '\n'; }

function needLoginBanner() {
  if (document.querySelector('.login')) return;
  const d = document.createElement('div');
  d.className = 'login';
  d.innerHTML = '<p class="small">Je verbinding met Google Drive is verlopen.</p><button>Opnieuw verbinden</button>';
  d.querySelector('button').onclick = () => Auth.login();
  view.prepend(d);
}

/* ---------------- opstarten ---------------- */
let swOk = false;
const DEV = location.hostname === 'localhost' && new URLSearchParams(location.search).has('dev');
async function start(forceIndex) {
  if (DEV) { // alleen lokaal testen van de weergave: index van schijf, geen Drive
    const r = await fetch('../luisterapp-index/' + (new URLSearchParams(location.search).get('idx') || CFG.indexName));
    buildModel(JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()));
    render(); return;
  }
  if (!CFG.clientId) { view.innerHTML = '<p class="msg">Nog niet ingesteld: vul de client-ID in config.js in.</p>'; return; }
  if (!Auth.token() && !Auth.canRefresh()) {
    view.innerHTML = '<div class="login"><h2>Luisterbieb</h2><p class="small">Verbind met je Google Drive om je bibliotheek te openen.</p><button id="loginBtn">Verbinden met Google</button></div>';
    $('#loginBtn').onclick = () => Auth.login();
    return;
  }
  view.innerHTML = '<p class="msg">Bibliotheek laden…</p>';
  try {
    const idx = await loadIndex(forceIndex);
    buildModel(idx);
  } catch (e) {
    if (e instanceof NeedLogin) { LS.del('lb_at'); return start(); }
    view.innerHTML = `<p class="msg">Kon de index niet laden.<br><span class="small">${esc(e.message || e)}</span></p>`;
    return;
  }
  sync().then(() => { if (tab === 'fav' || tab === 'recent') render(); }).catch(e => console.warn('sync', e));
  const cur = LS.get('lb_cur');
  const it = cur && itemById.get(cur.id);
  if (it && !player.item) play(it, folderQueue(it), false);
  render();
}

(async () => {
  await Auth.handleRedirect();
  setupSW().then(v => { swOk = v; }).catch(e => { console.warn('sw', e); swOk = false; });  // niet wachten: alleen nodig voor afspelen
  await start(false);
})();
