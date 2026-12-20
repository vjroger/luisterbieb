'use strict';
/* Luisterbieb: zoek, blader en luister naar je bibliotheek op Google Drive. Alles draait in de browser; er is geen server. */
const CFG = window.LB_CONFIG;
const SCOPES = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.appdata';
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
const AUD = new Set(['mp3', 'm4a', 'm4b', 'wav', 'flac', 'ogg', 'opus', 'aac', 'webm']);
const BOOK = new Set(['epub', 'pdf', 'mobi', 'azw3', 'djvu', 'doc', 'docx', 'rtf']);
const coll = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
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
const fmtDur = s => s >= 3600 ? Math.floor(s / 3600) + 'h ' + String(Math.round(s % 3600 / 60)).padStart(2, '0') + 'm' : Math.max(1, Math.round(s / 60)) + ' min';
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
    if (err) { back(); toast('Sign-in failed: ' + err, 5000); return; }
    if (h.get('access_token')) {
      back();
      if (h.get('state') !== LS.get('lb_state')) { toast('Sign-in rejected (state mismatch)'); return; }
      this.store(h.get('access_token'), +h.get('expires_in') || 3600);
    } else if (q.get('code')) {
      back();
      if (q.get('state') !== LS.get('lb_state')) { toast('Sign-in rejected (state mismatch)'); return; }
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: q.get('code'), client_id: CFG.clientId, client_secret: LS.get('lb_secret') || '',
          redirect_uri: REDIRECT, grant_type: 'authorization_code', code_verifier: LS.get('lb_ver') || '' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast('Sign-in failed: ' + (j.error_description || j.error || r.status), 6000); return; }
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
    if (!files.length) throw new Error(`Index "${CFG.indexName}" not found on your Drive.`);
    files.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    key = new Request('./__idx/' + files[0].id + '/' + encodeURIComponent(files[0].modifiedTime));
    resp = !force && await cache.match(key);
    if (!resp) {
      toast('Downloading index…', 8000);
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
    toast('Offline: using cached index');
  }
  const txt = await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(txt);
}

/* Buiten GWA staan er geen [tags] in de bestandsnamen. Daar maak ik onderwerpen uit de mapindeling en uit woorden in titel en map. */
const SUBJ = [
  ['Femdom', /femdom|\bfdom\b|female dominan|mistress|meesteres|dominatrix/i],
  ['BDSM', /bdsm|bondage|dominan|domina|submissi|\bsub\b|kink|fetish|spank|shibari|\brope\b|restrain|slave|slaaf|\bmaster\b|\bmeester\b|fansadox|collar|punish|flog|whip|discipline|boei|room\d*dom/i],
  ['Hypnosis', /hypno|trance|mind ?control|brainwash/i],
  ['Paranormal', /paranormal|demon|vampir|werewolf|weerwolf|shifter|shapeshift|monster|ghost|incubus|succubus|\bfae\b|faerie|fairy ?tale|bluebeard|dragon|witch|heks|magic|supernatural|\belf\b|elves|\borc\b|goblin|tentacle|fallen angel/i],
  ['Sci-Fi', /sci-?fi|science fiction|space ?opera|alien|cyborg|robot|android|spaceship|starship|futurist|galaxy|\bmars\b/i],
  ['Lesbian', /lesbian|lesbisch|sapphic|\bf\/f\b|girl[- ]on[- ]girl|\bwlw\b/i],
  ['Gay', /\bgay\b|\bm\/m\b|homo|\bmlm\b|queer/i],
  ['Genderbender', /gender ?bend|gender ?swap|futanari|\bfuta\b|transgender|shemale|ladyboy|feminization|sissy/i],
  ['Taboo', /taboo|taboe|forbidden|verboden|\bstep ?(brother|sister|dad|mom|son|daughter|family)|stief|brotherlove|brotherly|incest|priest|reverend|\bnun\b/i],
  ['DDLG', /\bddlg\b|\bmdlb\b|\babdl\b|age[- ]?play|\blittles\b|caregiver|daddy.?s (little )?girl|papa.?s meisje|babygirl/i],
  ['Group', /m[eé]nage|threesome|trio|foursome|gangbang|orgy|orgie|group sex|groepsseks|harem|reverse harem|polyam|free ?use/i],
  ['Swingers', /swing(er|ing)?\b|wife ?(shar|swap)|partner ?(swap|ruil)|hotwife|cuckold|\bcuck\b|open (relationship|marriage)|stag and vixen/i],
  ['Public', /public sex|in public|exhibition|voyeur|openbaar|inflight|mile[- ]high|outdoor sex|beach sex|bathroom|elevator|caught/i],
  ['Breeding', /breed(ing)?\b|hucow|lactat|impreg|pregnant|zwanger|creampie/i],
  ['Oral', /\boral\b|cunniling|fellatio|blow ?job|\bblow (him|her|each)|_blow\b|deep ?throat|pijp|beffen|\blick(ing)?\b|facesit/i],
  ['Anal', /\banal\b|anaal|ass[- ]fuck|backdoor|billen/i],
  ['Prostate', /prostat|pegging|strap-?on|voorbind/i],
  ['Massage', /massage|lingam|yoni/i],
  ['Tantra', /tantra|tantric|tao(ist|ism)?\b|chi kung|sacred sex/i],
  ['Dirty talk', /dirty ?talk|talk(ing)? dirty|sexting|phone sex|phrases of lust/i],
  ['Fantasy', /fantas|role[- ]?play|\bspel\b|sex games|cosplay|uniform|nurse|verpleeg|doctor|dokter|teach(er|ing)?|leraar|lerares|professor|maid|babysitter|giantess/i],
  ['Positions', /kama ?sutra|sex positions?|\bpositions?\b|standje/i],
  ['Orgasm', /orgasm|g-?spot|squirt|spuit(en)?\b|ejacul|climax|edging|klaarkom/i],
  ['Stamina', /premature|erecti|stamina|last longer|potentie/i],
  ['Masturbation', /masturbat|self[- ]pleasure|solo sex|vibrator|dildo|sex toys?|\bvibes\b|vingeren|aftrek/i],
  ['Boss', /billionaire|millionaire|miljonair|tycoon|mogul|\bboss\b|\bceo\b|workplace|secretary|secretaresse|executive|office|kantoor|baas/i],
  ['MILF', /\bmilf\b|cougar|older woman|oudere vrouw|buurvrouw/i],
  ['Age', /age[- ]gap|older man|oudere man|silver fox|younger woman|younger man|may[- ]december|\bdaddy\b/i],
  ['Cheating', /cheat(ing)?\b|affair|vreemdg|overspel|unfaithful|adultery|ontrouw/i],
  ['Virgin', /first\s*time|virgin|maagd|eerste keer|innocen(ce|t)|deflower|coming of age|ontmaagd/i],
  ['Historical', /historic|regency|victorian|medieval|highland|viking|pirate|western|cowboy|ranch|19th century|18th century/i],
  ['Comfort', /comfort|pillow ?talk|sweet audio|aftercare|wholesome|cuddle|knuffel/i],
  ['Humor', /humor|humour|comedy|funny|hilarious|parody/i],
  ['Studies', /\bstudies\b|sexolog|history of sex|curious history|sex education|sex instruction|neuroscien|science of|psycholog|anthropolog|research|guide for adults|ph\.?d\b/i],
  ['Relationship', /relationship|marriage|couples?\b|intimacy|relatie|huwelijk|communicat|dating|divorce|wedding|bride|husband|wife/i],
  ['Romance', /romance|romantic|romantisch|liefde|\blove\b|lover|minnaar|passion|desire|seduc|verleid|one[- ]night/i],
  ['Short', /short stor|antholog|\b\d+\s+stories\b|collection of .*stories|best .*erotica|verhalenbundel/i]
];
/* korte namen voor de hoofdonderdelen (alleen in de app; de mappen op Drive blijven zoals ze zijn) */
const TOPIC_LABEL = { '2 Better sex': 'Sexology', '4 Erotiek NL': 'NL', '6 BDSM & bondage': 'BDSM', '7 Music': 'Music' };
const TOPIC_ICON = { '1 Dirty talk': '👄', '2 Better sex': '🎓', '3 Erotica': '🔥', '4 Erotiek NL': '🌷', '5 GWA': '🔞', '6 BDSM & bondage': '⛓', '7 Music': '🎵' };
const topicLabel = t => TOPIC_LABEL[t] || t.replace(/^\d+\s+/, '');
const topicIcon = t => TOPIC_ICON[t] || '';
const SUBJ_ICON = {
  'music': '🎵', 'jazz & lounge': '🎷', 'jazz': '🎷', 'lounge': '🎷',
  'r&b & soul': '🎹', 'r&b': '🎹', 'soul': '🎹',
  'ambient & tantric': '🌌', 'ambient': '🌌',
  'classics & trip-hop': '💿', 'trip-hop': '💿',
  'electronic & downtempo': '🎧', 'electro & club': '🪩', 'disco funk & house': '🕺',
  'indie & alternative': '🎸', 'french & chanson': '🇫🇷', 'instrumental': '🎼', 'explicit lyrics': '🅴',
  'slow': '🐢', 'mid-tempo': '〰️', 'upbeat': '💃',
  'bdsm': '⛓', 'romance': '💕', 'paranormal': '🧛', 'sci-fi': '🚀', 'science fiction': '🚀',
  'lesbian': '👩‍❤️‍👩', 'gay': '👨‍❤️‍👨', 'genderbender': '⚧️', 'futanari': '⚧️',
  'taboo': '🫢', 'group': '🎉', 'swingers': '🍍', 'public': '👀', 'oral': '🍭',
  'anal': '🍑', 'massage': '💆‍♀️', 'tantra': '🪷', 'dirty talk': '👄', 'dirtytalk': '👄',
  'fantasy': '🎭', 'positions': '🤸‍♀️', 'orgasm': '💦', 'prostate': '🎯', 'stamina': '🔋',
  'relationship': '💑', 'studies': '🔬', 'masturbation': '🫳', 'mast': '🫳', 'boss': '💼',
  'milf': '🍷', 'cheating': '🤫', 'virgin': '🌸', 'historical': '🏰', 'western': '🏰', 'regency': '🏰',
  'humor': '🤭', 'comedy': '🤭',
  'f4m': '👩', 'f4a': '🧑', 'f': '🧑', 'f4f': '👭', 'ff4m': '👯‍♀️', 'fmf': '👯‍♀️',
  'm4f': '👨', 'm4a': '🧔', 'm': '👨', 'm4m': '👨‍❤️‍👨', 'a4a': '✨',
  'script fill': '📜', 'scriptfill': '📜', 'improv': '🎤', 'improvised': '🎤',
  'ramblefap': '🗣️', 'ramble': '🗣️', 'narrative': '🖋️', 'oc': '🖋️',
  'fdom': '👠', 'femdom': '👠', 'gentle fdom': '👑', 'gentle femdom': '👑',
  'mdom': '👔', 'maledom': '👔', 'fsub': '🧎', 'msub': '🧎', 'submissive': '🧎',
  'bondage': '🪢', 'spanking': '👋', 'gfe': '💝', 'bfe': '💝',
  'friends to lovers': '💞', 'enemies to lovers': '💞', 'strangers to lovers': '💞',
  'l-bombs': '💘', 'l-bomb': '💘', 'sweet': '🫂', 'gentle': '🫂', 'wholesome': '🫂', 'comfort': '🫂', 'aftercare': '🫂',
  'kissing': '💋', 'kisses': '💋', 'asmr': '👂', 'binaural': '👂',
  'whispers': '🌬', 'whispering': '🌬', 'breathy': '🌬',
  'moaning': '🔊', 'moans': '🔊', 'wet sounds': '🔊', 'sfx': '🔊',
  'whimpers': '🥺', 'whimpering': '🥺', 'needy': '🥺', 'crying': '😢', 'giggles': '🤭',
  'blowjob': '🍌', 'bj': '🍌', 'deepthroat': '🍌', 'cock worship': '🍆',
  'cunnilingus': '👅', 'handjob': '🤌', 'fingering': '🤌', 'vibrator': '📳',
  'riding': '🐎', 'cowgirl': '🐎', 'joi': '🫵', 'joe': '🫵', 'cei': '🫵', 'hfo': '🤯',
  'hypnosis': '🌀', 'hypno': '🌀', 'edging': '⏳', 'denial': '⏳',
  'teasing': '😏', 'countdown': '⏲️', 'begging': '🙏',
  'good boy': '🏅', 'good girl': '🏅', 'praise': '🏅',
  'humiliation': '😈', 'degradation': '😈', 'sph': '😈',
  'creampie': '💧', 'breeding': '💧', 'impreg': '💧',
  'real orgasm': '🌊', 'multiple orgasms': '🌊', 'squirting': '🌊',
  'pegging': '🔌', 'ddlg': '🧸', 'mdlb': '🧸', 'daddy': '🧸', 'mommy': '🧸',
  'age': '🕯️', 'age gap': '🕯️', 'yandere': '🔪', 'choking': '😮‍💨', 'gagging': '😮‍💨',
  'rape': '⚠️', 'cnc': '⚠️', 'non-con': '⚠️', 'noncon': '⚠️', 'dubcon': '⚠️',
  'incest': '🚫', 'british accent': '🇬🇧', 'sleep': '🌙', 'sleep aid': '🌙', 'sfw': '🌙', 'short': '⚡'
};
const SUBJ_ICON_RE = [
  [/jazz|lounge/i, '🎷'], [/r&b|soul/i, '🎹'], [/ambient/i, '🌌'], [/trip-?hop|classics/i, '💿'],
  [/^slow$/i, '🐢'], [/mid-?tempo/i, '〰️'], [/upbeat/i, '💃'],
  [/british|uk accent|english accent/i, '🇬🇧'], [/australian|aussie/i, '🇦🇺'], [/irish/i, '🇮🇪'],
  [/french/i, '🇫🇷'], [/spanish|latina|latino/i, '🇪🇸'], [/german/i, '🇩🇪'], [/italian/i, '🇮🇹'], [/southern accent/i, '🇺🇸'],
  [/gentle\s*f(em)?dom/i, '👑'], [/f(em)?dom|mistress/i, '👠'], [/m(ale)?dom|\bmaster\b/i, '👔'], [/\b[fm]?sub\b|submiss/i, '🧎'],
  [/script\s*fill/i, '📜'], [/ramble/i, '🗣️'], [/improv/i, '🎤'], [/asmr|binaural/i, '👂'],
  [/whisper|breathy/i, '🌬'], [/whimper|needy/i, '🥺'], [/moan|wet sound/i, '🔊'], [/giggl|humor|humour|comedy/i, '🤭'], [/cry/i, '😢'],
  [/cunnilingus|eating out|facesit/i, '👅'], [/cock worship|big cock|\bbbc\b/i, '🍆'], [/blow\s*job|\bbj\b|deep\s*throat|throat/i, '🍌'],
  [/hand\s*job|finger/i, '🤌'], [/vibrator|dildo|\btoys?\b/i, '📳'], [/pegging|strap-?on/i, '🔌'], [/prostat/i, '🎯'],
  [/creampie|breed|impreg|cum inside/i, '💧'], [/squirt|real orgasm|multiple orgasm/i, '🌊'], [/orgasm|climax/i, '💦'],
  [/edging|denial|ruined/i, '⏳'], [/teas/i, '😏'], [/countdown/i, '⏲️'], [/\bhfo\b/i, '🤯'], [/\b(joi|joe|cei)\b/i, '🫵'],
  [/hypno|trance|mind control/i, '🌀'], [/begging|plead/i, '🙏'], [/good (boy|girl)|praise/i, '🏅'],
  [/humiliat|degrad|\bsph\b/i, '😈'], [/bondage|rope|restrain/i, '🪢'], [/spank/i, '👋'], [/chok|gag|breath\s*play/i, '😮‍💨'],
  [/rape|\bcnc\b|non-?con|dub-?con|blackmail/i, '⚠️'], [/incest|\bstep\s*(bro|sis|dad|mom|son|daughter)/i, '🚫'],
  [/yandere/i, '🔪'], [/ddlg|mdlb|daddy|mommy|caregiver/i, '🧸'], [/\bage\b|older/i, '🕯️'],
  [/\b(gfe|bfe)\b/i, '💝'], [/to lovers/i, '💞'], [/l-?bomb|love you/i, '💘'], [/kiss/i, '💋'],
  [/sweet|wholesome|comfort|aftercare|cuddle|gentle/i, '🫂'], [/sleep|\bsfw\b/i, '🌙'],
  [/sci-?fi|science fiction|space|cyborg|robot|alien/i, '🚀'], [/gender\s*(bend|swap)|futanari|\bfuta\b|transgender|sissy/i, '⚧️'],
  [/historic|regency|victorian|medieval|western|cowboy/i, '🏰'],
  [/vampir|monster|demon|werewolf|shifter|ghost|succubus|incubus|\bfae\b/i, '🧛'],
  [/swing|hotwife|cuck|sharing/i, '🍍'], [/threesome|foursome|orgy|gangbang|group/i, '🎉'],
  [/public|voyeur|exhibition/i, '👀'], [/cheat|affair/i, '🤫'], [/virgin|first time/i, '🌸'],
  [/riding|cowgirl/i, '🐎'], [/massage/i, '💆‍♀️'], [/tantra/i, '🪷'], [/dirty\s*talk/i, '👄'],
  [/anal\b/i, '🍑'], [/oral\b/i, '🍭'], [/fantasy|role\s*play/i, '🎭'], [/romance|romantic/i, '💕'], [/\bshort\b/i, '⚡']
];
const subjIconCache = new Map();
function subjIcon(t) {
  const k = String(t || '').trim().toLowerCase();
  if (!k) return '';
  if (subjIconCache.has(k)) return subjIconCache.get(k);
  let ic = SUBJ_ICON[k] || '';
  if (!ic) for (const [re, em] of SUBJ_ICON_RE) if (re.test(k)) { ic = em; break; }
  subjIconCache.set(k, ic);
  return ic;
}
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
const LAST = new Set(['Romance', 'Tantra', 'Short']);  // minder belangrijk: achteraan in de rij
const SEXO = { 'Anal': 'Anal', 'Games, fantasy & roleplay': 'Fantasy', 'Massage': 'Massage', 'Oral': 'Oral', 'Orgasm, G-spot & ejaculation': 'Orgasm', 'Positions & Kama Sutra': 'Positions', 'Prostate & pegging': 'Prostate', 'Relationship, communication & general': 'Relationship', 'Stamina & erection': 'Stamina', 'Tantra & taoism': 'Tantra' };
function folderIcon(f) {
  if (!f || !f.p) return '📁';
  if (f.parts.length === 1) return topicIcon(f.name) || '📁';
  if (f.parts.length === 2 && f.parts[0] === '2 Better sex') return subjIcon(SEXO[f.name] || f.name) || '📁';
  return subjIcon(f.name) || '📁';
}
function addSubjectTags(tags, P, primaryText, descText = '') {
  const have = new Set(tags.map(t => t.toLowerCase()));
  const add = t => { if (!have.has(t.toLowerCase())) { have.add(t.toLowerCase()); tags.push(t); } };
  if (P[0] === '2 Better sex' && P[1]) add(SEXO[P[1]] || P[1].split(/[ ,&]/)[0]);
  if (P[0] === '6 BDSM & bondage') add('BDSM');
  const text = primaryText + ' ' + P.slice(1).join(' ');
  for (const [t, re] of SUBJ) if (re.test(text)) add(t);
  if (descText && tags.length < 5) {
    for (const [t, re] of SUBJ) { if (tags.length >= 5) break; if (re.test(descText)) add(t); }
  }
  if (P[0] === '1 Dirty talk') add('Dirty talk');
  tags.sort((a, b) => LAST.has(a) - LAST.has(b));
}

function folderOf(p) {
  let f = byPath.get(p);
  if (f) return f;
  const parts = p ? p.split('/') : [];
  f = { i: folders.length, p, parts, name: p ? parts[parts.length - 1] : 'Library', items: [], children: [], total: 0, parent: null };
  folders.push(f); byPath.set(p, f);
  if (p) { const par = folderOf(parts.slice(0, -1).join('/')); f.parent = par; par.children.push(f); }
  return f;
}

const NSFW_LBL = ['', 'Innocent', 'Sensual', 'Explicit', 'Kinky', 'Extreme'];
let narrScores = new Map(), narrNsfw = new Map(), musicStyles = [], musicAlbums = new Map();
// taal-tags van muziek altijd tonen, ook als de stijlnaam het woord bevat (French in "French & Chanson")
const MUSIC_LANG = /^(English|French|Spanish|Italian|German|Portuguese|Russian|Arabic|Persian|Instrumental)$/i;
function buildModel(idx) {
  folders = []; items = []; byPath = new Map(); narrators = new Map(); narrScores = new Map(); narrNsfw = new Map();
  musicStyles = []; musicAlbums = new Map();
  const mStyleSet = new Set();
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
    const tags = [], P = f.parts, isGwa = P[0] === '5 GWA';
    base = base.replace(/\[([^\]]{1,48})\]/g, (m, t) => { if (isGwa) for (let x of t.split(/[\/,|]/)) { x = x.trim(); if (x) tags.push(x); } return ' '; })
      .replace(/\s+/g, ' ').replace(/^[\s\-_.]+|[\s\-_.]+$/g, '').trim();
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
    const kind = (P[0] === '7 Music' && AUD.has(ext)) ? 'm' : AUD.has(ext) ? 'a' : BOOK.has(ext) ? 'b' : 'v';
    // door AI voorgelezen e-books (Gemini: Kokoro af_nicole voor Engels, edge-tts Dena voor NL): audio in een Books/Boeken-map, of de stemnaam in de naam
    if (kind === 'a' && (/af_nicole|kokoro|dena ?neural/i.test(name + ' ' + f.p) || P.some(p => /^(books|boeken)$/i.test(p))))
      narr = P[0] === '4 Erotiek NL' || /dena/i.test(name + ' ' + f.p) ? 'Dena (AI)' : 'af_nicole (AI)';
    if (GENERIC.test(title)) title = folderLabel(f) + ' – ' + title;  // "1", "CD 6", "Track 03" zeggen niets zonder map
    // gegevens uit de catalogus: eigen regel van dit bestand, anders (zonder titel) die van de map (of bovenliggende boekmap bij CD 1/Disc 1)
    const own = META[id];
    let m = own || META['F:' + f.p], curF = f;
    while (!m && curF && curF.parent && curF.parent.parts.length >= 2 && (GENERIC.test(curF.name) || SKIPDIR.test(curF.name) || /\b(cd|disc|disk|part|deel)\s*\d+/i.test(curF.name))) {
      curF = curF.parent; m = META['F:' + curF.p];
    }
    if (own && own[0]) title = own[0];
    if (m && !narr && m[2] && P[0] !== '5 GWA') narr = m[2].split(/[;,]/)[0].trim();
    let style = '', tempo = '', bpm = 0;
    if (kind === 'm') {
      style = P[1] || '';
      if (style) { mStyleSet.add(style); tags.push(style); }
      const subjStr = (own && own[3]) || (m && m[3]) || '';
      for (const part of subjStr.split(';').map(x => x.trim()).filter(Boolean)) {
        if (/^(Slow|Mid-tempo|Upbeat)$/i.test(part)) {
          tempo = /^slow$/i.test(part) ? 'Slow' : /^mid/i.test(part) ? 'Mid-tempo' : 'Upbeat';
          if (!tags.includes(tempo)) tags.push(tempo);
        } else if (/^\d+\s*BPM$/i.test(part)) {
          bpm = parseInt(part, 10) || 0;
        } else if (part.toLowerCase() !== 'music' && (MUSIC_LANG.test(part) || !style.toLowerCase().includes(part.toLowerCase())) && !tags.some(x => x.toLowerCase() === part.toLowerCase())) {
          tags.push(part);
        }
      }
    } else if (P[0] !== '5 GWA') {
      addSubjectTags(tags, P, [title, base, m ? (m[1] || '') : '', m ? (m[3] || '') : '', m ? (m[5] || '') : ''].join(' '), m ? (m[6] || '') : '');
    }
    const cs = typeof cscore === 'number' && cscore > 0 ? cscore : (m && +m[8] > 0 ? +m[8] : 0);
    const cc = typeof ccount === 'number' && ccount > 0 ? ccount : (m && +m[9] > 0 ? +m[9] : 0);
    const nfLvl = typeof rnsfw === 'number' && rnsfw >= 1 ? rnsfw : (m && +m[10] >= 1 ? +m[10] : 0);
    const it = { n: items.length, f, name, title: title || name, tags, narr, subject, group, style, tempo, bpm, id, size, dur: typeof dur === 'number' ? dur : 0, cscore: cs, ccount: cc, nsfw: nfLvl, script, ext, kind };
    if (m) { it.author = m[1]; it.year = m[4]; it.series = m[5]; it.desc = m[6]; it.cover = m[7]; }
    it.hay = fold([it.title, name, tags.join(' '), narr, subject, P[0] || '', it.author || '', it.series || '', bpm ? bpm + 'bpm ' + bpm + ' bpm' : ''].join(' '));
    items.push(it);
    f.items.push(it);
    if (narr && kind !== 'm') narrators.set(narr, (narrators.get(narr) || 0) + 1);
  }
  musicStyles = [...mStyleSet].sort((a, b) => coll.compare(a, b));
  for (const f of folders) f.items.sort((a, b) => coll.compare(a.name, b.name));
  for (const f of folders) f.children.sort((a, b) => coll.compare(a.name, b.name));
  for (const f of folders) {
    if (f.parts[0] === '7 Music' && f.items.some(x => x.kind === 'm')) {
      const mTracks = f.items.filter(x => x.kind === 'm');
      const fm = META['F:' + f.p];
      let medBpm = 0, medTempo = '';
      if (fm && fm[3]) {
        for (const p of fm[3].split(';').map(x => x.trim())) {
          if (/^\d+\s*BPM$/i.test(p)) medBpm = parseInt(p, 10) || 0;
          else if (/^(Slow|Mid-tempo|Upbeat)$/i.test(p)) medTempo = p;
        }
      }
      musicAlbums.set(f.p, {
        key: 'M|' + f.p, f, style: f.parts[1] || '', title: (fm && fm[0]) || f.name,
        author: (fm && fm[1]) || (mTracks[0] && mTracks[0].author) || '',
        cover: (fm && fm[7]) || (mTracks.find(x => x.cover) || {}).cover || '',
        year: (fm && fm[4]) || '', desc: (fm && fm[6]) || '',
        bpm: medBpm, tempo: medTempo, nsfw: (fm && +fm[10]) || 2,
        items: mTracks, dur: mTracks.reduce((s, x) => s + (x.dur || 0), 0), size: mTracks.reduce((s, x) => s + x.size, 0)
      });
    }
  }
  buildGroups();
  for (const g of groups.values()) groupMeta(g);
  for (const it of items) for (const t of it.tags) { const k = t.toLowerCase(); tagCount.set(k, (tagCount.get(k) || 0) + 1); if (!tagDisp.has(k)) tagDisp.set(k, t); }
  const nAcc = new Map(), nfAcc = new Map();
  for (const it of items) {
    if (!it.narr || it.kind === 'm') continue;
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
  if (!filtSeeded) { filt.topics = defaultSearchTopics(); filtSeeded = true; }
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
function groupMeta(g) {  // titel, auteur, cover, catalogusscore, NSFW-niveau en onderwerpen van een boek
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
  if (g.f.parts[0] !== '5 GWA') {
    const gTags = [];
    for (const it of g.items) for (const t of it.tags) if (!gTags.some(x => x.toLowerCase() === t.toLowerCase())) gTags.push(t);
    addSubjectTags(gTags, g.f.parts, [g.title, g.author || '', m ? (m[3] || '') : '', m ? (m[5] || '') : ''].join(' '), (g.desc || (m && m[6]) || ''));
    for (const it of g.items) {
      for (const t of gTags) if (!it.tags.some(x => x.toLowerCase() === t.toLowerCase())) it.tags.push(t);
      it.tags.sort((a, b) => LAST.has(a) - LAST.has(b));
      it.hay = fold([it.title, it.name, it.tags.join(' '), it.narr, it.subject, g.f.parts[0] || '', it.author || g.author || '', it.series || ''].join(' '));
    }
  }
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
function iconTags() { return LS.get('lb_icontags', true); }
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
  const allDone = g.items.length > 0 && heard === g.items.length;
  const gp = groupProg(g);
  const open = openGroups.has(g.key);
  const sub = [catBadge(g.cscore), nsfwBadge(g.nsfw), allDone ? '✓ Done' : (heard ? `✓ ${heard}/${g.items.length}` : ''), rateBadge(k), '☰ ' + g.items.length, g.dur ? '⏱ ' + fmtDur(g.dur) : fmtMB(g.size)];
  const narr = g.narr && tab !== 'narr' ? `<span class="who" data-narr="${esc(g.narr)}">🎙 ${esc(g.narr)}</span>` : '';
  const cur = player.item && player.item.g === g;
  const gTags = [];
  for (const x of g.items) { for (const t of x.tags) if (!gTags.includes(t)) { gTags.push(t); if (gTags.length >= 10) break; } if (gTags.length >= 10) break; }
  const tBdg = thumbTypeBadge(g.f.parts[0], 'a');
  let h = `<li data-grp="${esc(g.key)}" class="grp r2${cur ? ' cur' : ''}${rateOf(k) === -1 ? ' bad' : ''}">${icon(open ? '📖' : '📚', g.cover, tBdg)}<div class="tx"><b>${esc(g.title)} <span class="caret">${open ? '▾' : '▸'}</span></b></div>` +
    `<div class="btns">${tab === 'recent' ? `<button class="fav" data-unrecentg="${esc(g.key)}" title="Remove from list">✕</button>` : ''}` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}">${isFav(k) ? '♥' : '♡'}</button>` +
    `<button class="fav" data-playgrp="${esc(g.key)}" title="Play">▶︎</button></div>` +
    `<div class="meta">${metaLine(g.author, g.narr, narr, sub, gTags)}` +
    (gp > 0 && gp < 1 ? `<div class="prog"><div style="width:${(gp * 100).toFixed(1)}%"></div></div>` : '') + `</div></li>`;
  if (open) h += `<li data-part="1" class="subctl"><button class="shuf" data-shufgrp="${esc(g.key)}">🔀 Shuffle chapters</button>` +
    `<span class="pbtns">${personalBtnsHTML(k)}</span></li>` + g.items.map(it => itemRow(it).replace('<li ', '<li data-part="1" ')).join('');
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
    (rows.length > lim ? `<button class="more" data-more="1">Show more (${(rows.length - lim).toLocaleString('en-US')} remaining)</button>` : '');
}
let itemById = new Map();
const tagDisp = new Map();
const tagName = k => tagDisp.get(k) || k;

/* ---------------- opgeslagen toestand (likes, bad, posities) ---------------- */
let S = LS.get('lb_s', { fav: {}, pos: {}, last: {}, rate: {} });
if (!S.rate) S.rate = {};
const STATE_KEYS = ['fav', 'pos', 'last', 'rate'];
const fmtSc = v => v > 0 ? v.toFixed(2) : '';
const fmtCnt = c => c >= 1000 ? (c / 1000).toFixed(1).replace('.0', '') + 'k' : (c > 0 ? String(c) : '');
function durOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.dur) ? it.g.dur : (it.dur || 0); }
function catScoreOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.cscore) ? it.g.cscore : (it.cscore || (it.g && it.g.cscore) || 0); }
function catCountOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.ccount) ? it.g.ccount : (it.ccount || (it.g && it.g.ccount) || 0); }
function nsfwOf(it) { if (!it) return 0; return (it.g && grouping() && it.g.nsfw) ? it.g.nsfw : (it.nsfw || (it.g && it.g.nsfw) || 0); }
function catBadge(sc) { return sc > 0 ? '★ ' + fmtSc(sc) : ''; }
function nsfwBadge(lvl) { return lvl >= 1 ? '🌶 ' + Math.round(lvl) : ''; }
function nsfwPillHTML(lvl) {
  if (!(lvl >= 1)) return '';
  const r = Math.min(5, Math.max(1, Math.round(lvl)));
  const disp = Number.isInteger(lvl) ? `${r}/5` : lvl.toFixed(1);
  return `<span class="nsfw-pill nf${r}" title="NSFW rating ${disp} (${NSFW_LBL[r]})">🌶 ${disp}</span>`;
}
function catStarsHTML(sc, cnt, suffix = '') {
  if (!(sc > 0)) return '';
  const pct = Math.min(100, Math.max(0, sc * 20)).toFixed(1);
  const cTxt = cnt > 0 ? `(${esc(fmtCnt(cnt))}${suffix})` : (suffix ? `(${suffix.trim()})` : '');
  return `<span class="catrate" title="Catalog score ${fmtSc(sc)} out of 5"><span class="cstars" aria-hidden="true">★★★★★<span style="width:${pct}%">★★★★★</span></span><span class="catnum">${fmtSc(sc)}</span>${cTxt ? `<span class="catcnt">${cTxt}</span>` : ''}</span>`;
}
/* persoonlijke voorkeur: ✓ done (S.pos[id].done), ♥ like (S.fav[key].on) en 👎 bad (S.rate[key].v === -1) */
function isDoneGroup(g) { return !!(g && g.items.length && g.items.every(x => S.pos[x.id] && S.pos[x.id].done)); }
function isDoneItem(it) { return !!(it && S.pos[it.id] && S.pos[it.id].done); }
function isFinished(it) { return (it.g && grouping()) ? isDoneGroup(it.g) : isDoneItem(it); }
function isDoneKey(key) {
  if (key.startsWith('G:')) return isDoneGroup(groups.get(key.slice(2)));
  if (key.startsWith('N:')) return false;
  return !!(S.pos[key] && S.pos[key].done);
}
function toggleDone(key) {
  const now = Date.now(), nv = !isDoneKey(key);
  const setOne = (id, durHint) => {
    const p = S.pos[id] || {};
    if (nv) {
      const prevT = !p.done && p.t > 0 ? p.t : (p.prevT || 0);
      const d = p.d || durHint || 1;
      S.pos[id] = { ...p, prevT, t: d, d, done: true, hidden: false, at: now };
    } else {
      const rt = p.prevT || 0;
      const hasProg = rt > 0 || (p.page && p.page > 1) || p.ch > 0 || p.para > 0;
      S.pos[id] = { ...p, prevT: 0, t: rt, done: false, hidden: !hasProg, at: now };
    }
  };
  if (key.startsWith('G:')) {
    const g = groups.get(key.slice(2));
    if (g) for (const x of g.items) setOne(x.id, x.dur);
  } else if (!key.startsWith('N:')) {
    const it = itemById.get(key);
    setOne(key, it && it.dur);
  }
  touch();
  return nv;
}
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
function personalBtnsHTML(key) {
  const liked = isFav(key), bad = rateOf(key) === -1, canDone = !key.startsWith('N:'), done = canDone && isDoneKey(key);
  return (canDone ? `<button class="donebtn ${done ? 'on' : ''}" data-done="${esc(key)}" type="button">✓ Done</button>` : '') +
    `<button class="likebtn ${liked ? 'on' : ''}" data-fav="${esc(key)}" type="button">${liked ? '♥' : '♡'} Like</button>` +
    `<button class="thumb ${bad ? 'on' : ''}" data-rate="${esc(key)}|-1" type="button">👎 Bad</button>`;
}
function voteHTML(key, sc = 0, cnt = 0, suffix = '', nsfwLvl = 0) {
  const infoRow = (sc > 0 || nsfwLvl >= 1) ? `<span class="pbtns">${catStarsHTML(sc, cnt, suffix)}${nsfwPillHTML(nsfwLvl)}</span>` : '';
  return `<span class="ratewrap">${infoRow}<span class="pbtns">${personalBtnsHTML(key)}</span></span>`;
}
function rateBadge(key) { return rateOf(key) === -1 ? '👎' : ''; }
let dirty = false, syncT = null, stateFileId = LS.get('lb_sfid');
function touch() { dirty = true; LS.set('lb_s', S); clearTimeout(syncT); syncT = setTimeout(() => sync().catch(() => {}), 20000); }
function isFav(key) { return !!(S.fav[key] && S.fav[key].on); }
function toggleFav(key) {
  const nv = !isFav(key);
  S.fav[key] = { ...(S.fav[key] || {}), on: nv, at: Date.now() };
  if (nv && !key.startsWith('Q:') && rateOf(key) === -1) S.rate[key] = { v: 0, at: Date.now() };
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
const player = { item: null, queue: [], qi: -1, sleepAt: 0, sleepEnd: false, direct: false, nextTempo: 0, queuedNext: null, mHist: [] };
const SPEEDS = [1, 1.1, 1.25, 1.5, 1.75, 2, 0.8, 0.9];
let speed = LS.get('lb_speed', 1);
const SLEEPS = [0, 15, 30, 45, 60, -1];
let sleepIdx = 0;

const isPlayable = it => !!(it && (it.kind === 'a' || it.kind === 'm'));
function streamUrl(it) { return `stream/${encodeURIComponent(it.id)}/${it.size}/${encodeURIComponent(it.name.replace(/\//g, '_'))}`; }
function directUrl(it) { return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(it.id)}?alt=media&access_token=${encodeURIComponent(Auth.token() || '')}`; }
function folderQueue(it) { return ((it && it.f && it.f.items) || []).filter(isPlayable); }

function openItem(it, queue) {
  if (!isPlayable(it) && typeof Reader !== 'undefined') { Reader.open(it); return; }  // e-books in de lezer, video's in de app
  if (!isPlayable(it)) { window.open(`https://drive.google.com/file/d/${encodeURIComponent(it.id)}/view`, '_blank'); return; }
  player.shuffle = false; player.pool = null;
  play(it, queue || folderQueue(it), true);
}

function play(it, queue, autoplay) {
  if (player.item && player.item !== it) savePos(true);
  player.item = it; player.queue = queue; player.qi = queue.indexOf(it); player.direct = false;
  player.nextTempo = 0; player.queuedNext = null;
  if (it.kind === 'm') {
    player.mHist = player.mHist.filter(id => id !== it.id);
    player.mHist.push(it.id);
    if (player.mHist.length > 24) player.mHist.shift();
  }
  S.last['F:' + it.f.p] = { id: it.id, at: Date.now() }; touch();
  LS.set('lb_cur', { id: it.id });
  audio.src = swOk ? streamUrl(it) : directUrl(it);
  player.direct = !swOk;
  audio.playbackRate = speed;
  const p = S.pos[it.id];
  player.seekTo = p && !p.done && it.kind !== 'm' ? Math.max(0, p.t - 3) : 0;
  if (autoplay) audio.play().catch(e => console.warn('play', e));
  updateMeta(); renderPlayer(); showMini(); rerenderCur();
}

function estBpm(it) {
  if (!it) return 90;
  if (it.bpm && it.bpm > 0) return it.bpm;
  if (it.tempo === 'Slow') return 76;
  if (it.tempo === 'Upbeat') return 120;
  return 96;
}
function pickMusicByTempo(dir, excludeId = '') {
  const cur = player.item;
  if (!cur || cur.kind !== 'm' || !dir) return null;
  const curBpm = estBpm(cur);
  const recent = new Set(player.mHist.slice(-12));
  const allM = items.filter(x => x.kind === 'm' && x.id !== cur.id && x.id !== excludeId && !isBagger(x) && x.bpm > 0);
  const activePool = (player.pool && player.pool.length > 3 && player.pool[0].kind === 'm')
    ? player.pool
    : (player.queue.length > 6 && player.queue[0].kind === 'm' ? player.queue : []);
  const tiers = [
    activePool.filter(x => x.kind === 'm' && x.id !== cur.id && x.id !== excludeId && !isBagger(x) && x.bpm > 0),
    cur.style ? allM.filter(x => x.style === cur.style) : [],
    allM
  ];
  for (const tier of tiers) {
    if (!tier.length) continue;
    const matched = tier.filter(x => dir < 0 ? x.bpm <= curBpm - 4 : x.bpm >= curBpm + 4);
    if (!matched.length) continue;
    const fresh = matched.filter(x => !recent.has(x.id));
    const base = fresh.length ? fresh : matched;
    const sweet = base.filter(x => { const d = Math.abs(x.bpm - curBpm); return d >= 4 && d <= 24; });
    const cands = sweet.length ? sweet : base.slice().sort((a, b) => Math.abs(a.bpm - curBpm) - Math.abs(b.bpm - curBpm)).slice(0, 8);
    let tot = 0;
    const wts = cands.map(x => { const w = isFav(x.id) ? 3 : 1; tot += w; return w; });
    let r = Math.random() * tot;
    for (let i = 0; i < cands.length; i++) { r -= wts[i]; if (r <= 0) return cands[i]; }
    return cands[cands.length - 1];
  }
  return null;
}
function likeCurrentTrack() {
  const it = player.item; if (!it) return false;
  const on = toggleFav(it.id);
  renderPlayer();
  if ($('#player').hidden && tab !== 'play') { const y = scrollY; render(); scrollTo(0, y); }
  toast(on ? (it.kind === 'm' ? '♥ Liked — will play more often' : '♥ Added to Favorites') : 'Removed from Favorites');
  return on;
}
function banCurrentTrack() {
  const it = player.item; if (!it) return;
  const key = it.id, before = rateOf(key), beforeFav = isFav(key), prevQueue = player.queue;
  setRate(key, -1);
  // Immediately skip to next track so you never hear another second of it
  if (it.kind === 'm' && player.queuedNext && player.queuedNext.id !== key) {
    playQueuedNext();
  } else {
    ensureNavQueue();
    const nx = nextInQueue();
    if (nx && nx.id !== key) play(nx, player.queue, true);
    else if (it.kind === 'm') {
      const alt = pickMusicByTempo(1, key) || pickMusicByTempo(-1, key) || items.find(x => x.kind === 'm' && x.id !== key && !isBagger(x));
      if (alt) play(alt, player.queue, true); else audio.pause();
    } else audio.pause();
  }
  if ($('#player').hidden && tab !== 'play') { const y = scrollY; render(); scrollTo(0, y); }
  toast('👎 Never play again — skipped', 7000, ['Undo', () => {
    S.rate[key] = { v: before, at: Date.now() };
    if (beforeFav) S.fav[key] = { on: true, at: Date.now() };
    touch();
    play(it, prevQueue, true);
    if ($('#player').hidden && tab !== 'play') { const y = scrollY; render(); scrollTo(0, y); }
    toast('Restored');
  }]);
}
function playQueuedNext() {
  const cand = player.queuedNext;
  if (!cand) return false;
  const q = player.queue.slice();
  const insAt = player.qi >= 0 ? player.qi + 1 : q.length;
  const exIdx = q.indexOf(cand);
  if (exIdx >= 0 && exIdx !== insAt) q.splice(exIdx, 1);
  const targetIdx = Math.min(q.length, player.qi >= 0 ? player.qi + 1 : q.length);
  if (q[targetIdx] !== cand) q.splice(targetIdx, 0, cand);
  play(cand, q, true);
  return true;
}
function setNextMusicTempo(dir, opts = {}) {
  const cur = player.item;
  if (!cur || cur.kind !== 'm') return null;
  if (!dir) {
    player.nextTempo = 0; player.queuedNext = null;
    renderPlayer();
    if (!opts.silent) toast('Next track: normal queue');
    return null;
  }
  if (opts.tapAgainPlays && player.nextTempo === dir && player.queuedNext) {
    playQueuedNext();
    return player.item;
  }
  const exId = opts.reroll && player.queuedNext ? player.queuedNext.id : '';
  const cand = pickMusicByTempo(dir, exId) || (exId ? pickMusicByTempo(dir, '') : null);
  if (!cand) {
    toast(dir < 0 ? 'Already at the slowest tracks in your library' : 'Already at the fastest tracks in your library');
    return null;
  }
  player.nextTempo = dir;
  player.queuedNext = cand;
  renderPlayer();
  const diff = cand.bpm - estBpm(cur);
  const sign = diff > 0 ? '+' + diff : String(diff);
  if (!opts.silent) toast(`${dir < 0 ? '🐢' : '💃'} Next (${cand.bpm} BPM, ${sign}): ${cand.title}`, 3200);
  return cand;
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
    diag('Streaming via service worker failed; using direct fallback.');
    return;
  }
  if (!Auth.token() && !Auth.canRefresh()) needLoginBanner();
  else toast('Playback failed (' + (audio.error && audio.error.code) + ')', 4000);
});
let lastSave = 0;
audio.addEventListener('timeupdate', () => {
  const now = Date.now();
  if (now - lastSave > 5000) { lastSave = now; savePos(false); }
  if (player.sleepAt && now >= player.sleepAt) { audio.pause(); player.sleepAt = 0; sleepIdx = 0; renderPlayer(); toast('Sleep timer: stopped'); }
  progressUI();
});
audio.addEventListener('play', () => { renderPlayer(); });
audio.addEventListener('pause', () => { savePos(true); renderPlayer(); if (dirty) sync().catch(() => {}); });
audio.addEventListener('ended', () => {
  savePos(true, true);
  if (player.sleepEnd) { player.sleepEnd = false; sleepIdx = 0; renderPlayer(); toast('Sleep timer: end of track'); return; }
  if (player.item && player.item.kind === 'm' && player.queuedNext && LS.get('lb_auto', true)) {
    playQueuedNext(); return;
  }
  const nx = nextInQueue();
  if (nx && LS.get('lb_auto', true)) { play(nx, player.queue, true); return; }
  if (!nx && player.shuffle && player.item && player.item.kind === 'm' && player.pool && player.pool.length > 1 && LS.get('lb_auto', true)) {
    shuffle(player.pool, 'story');
  }
});
function nextInQueue() {
  if (player.item && player.item.kind === 'm' && player.queuedNext) return player.queuedNext;
  for (let i = player.qi + 1; i < player.queue.length; i++) {
    const it = player.queue[i];
    if (!player.shuffle || (!isBagger(it) && (it.kind === 'm' || !listened(it)))) return it;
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
  navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: it.narr || it.author || it.f.name, album: it.series || it.subject || it.f.name,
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
function itemQueue(it) {
  if (it.g && grouping()) return it.g.items;
  if (it.kind === 'm' && lastList.includes(it)) {
    const mq = lastList.filter(isPlayable);
    if (mq.length > 1) return mq;
  }
  return folderQueue(it);
}
function ensureNavQueue() {
  const it = player.item;
  if (!it || player.queue.length > 1) return;
  const vis = lastList.filter(isPlayable);
  if (vis.length > 1 && vis.includes(it)) {
    player.queue = vis;
    player.qi = vis.indexOf(it);
  }
}
function prevTrack() {
  if (!player.item) return;
  if (audio.currentTime > 10) { audio.currentTime = 0; savePos(true); return; }
  ensureNavQueue();
  if (player.qi <= 0) { audio.currentTime = 0; savePos(true); return; }
  play(player.queue[player.qi - 1], player.queue, true);
}
function nextTrack() {
  if (!player.item) return;
  if (player.item.kind === 'm' && player.queuedNext) { playQueuedNext(); return; }
  ensureNavQueue();
  const nx = nextInQueue();
  if (nx) { play(nx, player.queue, true); return; }
  if (player.shuffle && player.item.kind === 'm' && player.pool && player.pool.length > 1) {
    shuffle(player.pool, 'story');
    return;
  }
  toast('No next track');
}

/* ---------------- weergave ---------------- */
let tab = 'search', browsePath = '', narrSel = null, limit = 150, openDrop = null, subjQuery = '', filtSeeded = false;
let musicView = LS.get('lb_mview', 'tracks');
const openMusicAlbums = new Set();
const MUSIC_TEMPOS = [['Slow', '🐢 Slow (<85)'], ['Mid-tempo', '〰️ Mid-tempo'], ['Upbeat', '💃 Upbeat (>112)']];
const EXCLUDE_DEF_TOPICS = new Set(['4 Erotiek NL', '5 GWA', '7 Music']);
function defaultSearchTopics() {
  const base = topics.length ? topics : ['1 Dirty talk', '2 Better sex', '3 Erotica', '6 BDSM & bondage'];
  return new Set(base.filter(t => !EXCLUDE_DEF_TOPICS.has(t)));
}
const normSort = (v, fb) => v === 'score' ? 'cscore' : (v || fb);
function makeItemFilt(sortKey, defSort, defSearch = false) {
  return {
    topics: defSearch ? defaultSearchTopics() : new Set(),
    kinds: new Set(defSearch ? ['a'] : []),
    tags: new Set(),
    mStyles: new Set(),
    mTempos: new Set(),
    durs: new Set(),
    minScore: 0,
    maxScore: 5,
    likes: new Set(defSearch && LS.get('lb_hidedone', false) ? ['notdone'] : []),
    minNsfw: 1,
    maxNsfw: 5,
    sort: normSort(LS.get(sortKey, defSort), defSort),
    defSearch
  };
}
const filt = makeItemFilt('lb_sort2', 'cscore', true);
const ndf = makeItemFilt('lb_ndsort', 'cscore', false);
const recFilt = makeItemFilt('lb_rsort', 'recent', false);
const nf = { sort: normSort(LS.get('lb_nsort', 'count'), 'count'), likes: new Set(), minNsfw: 1, maxNsfw: 5, minScore: 0, maxScore: 5, min: 0 };
const KINDS = [['a', '🎧 Audio'], ['b', '📖 Books'], ['v', '🎬 Video'], ['m', '🎵 Music']];
const KIND_ICON = { a: '🎧', b: '📖', v: '🎬', m: '🎵' };
const DURS = [
  ['d10', '≤ 10 min', 0, 600],
  ['d20', '10–20 min', 600, 1200],
  ['d40', '20–40 min', 1200, 2400],
  ['d60', '40–60 min', 2400, 3600],
  ['d180', '1–3 hrs', 3600, 10800],
  ['dlong', '> 3 hrs', 10800, 1e9]
];
const nsfwActive = F => !!F && ((F.minNsfw || 1) > 1 || (F.maxNsfw || 5) < 5);
function nsfwRangeText(lo, hi) {
  lo = Math.max(1, Math.min(5, lo || 1));
  hi = Math.max(lo, Math.min(5, hi || 5));
  if (lo <= 1 && hi >= 5) return '1 Innocent – 5 Extreme (All)';
  if (lo === hi) return `🌶 ${lo} ${NSFW_LBL[lo]} only`;
  return `🌶 ${lo} ${NSFW_LBL[lo]} – ${hi} ${NSFW_LBL[hi]}`;
}
function ratingBadgeText(F) {
  const nAct = nsfwActive(F), lCnt = F.likes.size;
  if (!nAct && !lCnt) return '';
  if (nAct && !lCnt) return F.minNsfw === F.maxNsfw ? '🌶' + F.minNsfw : `${F.minNsfw}–${F.maxNsfw}`;
  return String(lCnt + (nAct ? 1 : 0));
}
function nsfwDualSliderHTML(lo, hi, ctx, title = '🌶 NSFW intensity') {
  lo = Math.max(1, Math.min(5, lo || 1));
  hi = Math.max(lo, Math.min(5, hi || 5));
  const ticks = [[1, '1 Innocent'], [2, '2'], [3, '3'], [4, '4'], [5, '5 Extreme']];
  return `<div class="ds-box" data-ds="${ctx}">` +
    `<div class="ds-hdr"><span class="ds-ttl">${esc(title)}</span><span class="ds-val">${esc(nsfwRangeText(lo, hi))}</span></div>` +
    `<div class="ds-wrap" data-dswrap="${ctx}">` +
    `<div class="ds-track"><div class="ds-fill" style="left:${(lo - 1) * 25}%;right:${(5 - hi) * 25}%"></div></div>` +
    `<div class="ds-dots"><i></i><i></i><i></i><i></i><i></i></div>` +
    `<input class="ds-in ds-min" data-dsrole="min" data-dsctx="${ctx}" type="range" min="1" max="5" step="1" value="${lo}" aria-label="Minimum NSFW" style="z-index:${lo >= 4 ? 5 : 3}">` +
    `<input class="ds-in ds-max" data-dsrole="max" data-dsctx="${ctx}" type="range" min="1" max="5" step="1" value="${hi}" aria-label="Maximum NSFW" style="z-index:4">` +
    `</div>` +
    `<div class="ds-ticks">${ticks.map(([v, lbl]) => `<span class="${v >= lo && v <= hi ? 'on' : ''}" data-dstick="${v}" data-dsctx="${ctx}" style="left:${(v - 1) * 25}%">${lbl}</span>`).join('')}</div>` +
    `</div>`;
}
function syncDualSliderDOM(box, lo, hi) {
  if (!box) return;
  const minEl = box.querySelector('.ds-min'), maxEl = box.querySelector('.ds-max');
  if (minEl) { minEl.value = lo; minEl.style.zIndex = lo >= 4 ? 5 : 3; }
  if (maxEl) maxEl.value = hi;
  const fill = box.querySelector('.ds-fill');
  if (fill) { fill.style.left = ((lo - 1) * 25) + '%'; fill.style.right = ((5 - hi) * 25) + '%'; }
  const val = box.querySelector('.ds-val');
  if (val) val.textContent = nsfwRangeText(lo, hi);
  box.querySelectorAll('.ds-ticks span').forEach(s => {
    const v = +s.dataset.dstick;
    s.classList.toggle('on', v >= lo && v <= hi);
  });
}
const SORTS = [
  ['rel', '🔍 Best match ↓', '🔍 ↓'],
  ['cscore', '★ Score ↓', '★ ↓'],
  ['cscore_asc', '★ Score ↑', '★ ↑'],
  ['pscore', '♥ Personal ↓', '♥ ↓'],
  ['nsfw_asc', '🌶 NSFW ↑', '🌶 ↑'],
  ['nsfw_desc', '🌶 NSFW ↓', '🌶 ↓'],
  ['bpm_asc', '♩ BPM ↑', '♩ ↑'],
  ['bpm_desc', '♩ BPM ↓', '♩ ↓'],
  ['az', 'A–Z ↓', 'A–Z ↓'],
  ['short', '⏱ Duration ↑', '⏱ ↑'],
  ['long', '⏱ Duration ↓', '⏱ ↓'],
  ['year', '📅 Newest ↓', '📅 ↓']
];
const BSORTS = SORTS.slice(1);
const RSORTS = [['recent', '🕘 Recent ↓', '🕘 ↓'], ...BSORTS];
let browseSort = normSort(LS.get('lb_bsort', 'az'), 'az');
const NSORTS = [
  ['count', '🎙 Stories ↓', '🎙 ↓'],
  ['cscore', '★ Score ↓', '★ ↓'],
  ['pscore', '♥ Personal ↓', '♥ ↓'],
  ['nsfw_asc', '🌶 NSFW ↑', '🌶 ↑'],
  ['nsfw_desc', '🌶 NSFW ↓', '🌶 ↓'],
  ['az', 'A–Z ↓', 'A–Z ↓']
];
const NMINS = [0, 5, 10, 25, 50, 100];

function sortBtn(id, opts, cur, cls = '') {
  const o = opts.find(x => x[0] === cur) || opts[0];
  return `<label class="sortbtn${cls ? ' ' + cls : ''}" title="Sort: ${esc(o[1])}">${esc(o[2] || o[1])}${sortSelect(id, opts, cur)}</label>`;
}
function sortSelect(id, opts, cur) { return `<select id="${id}" class="sel">${opts.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; }
function sortItemsBy(arr, s, relFn) {
  const D = it => durOf(it) || (s === 'short' ? 1e9 : -1);
  const Y = it => parseInt(it.year || (it.g && it.g.year) || 0, 10) || 0;
  const B = it => it.bpm || (s === 'bpm_asc' ? 999 : -1);
  if (s === 'recent') arr.sort((a, b) => ((S.pos[b.id] && S.pos[b.id].at) || 0) - ((S.pos[a.id] && S.pos[a.id].at) || 0));
  else if (s === 'az') arr.sort((a, b) => coll.compare(a.title, b.title));
  else if (s === 'short') arr.sort((a, b) => D(a) - D(b) || coll.compare(a.title, b.title));
  else if (s === 'long') arr.sort((a, b) => D(b) - D(a) || coll.compare(a.title, b.title));
  else if (s === 'bpm_asc') arr.sort((a, b) => B(a) - B(b) || coll.compare(a.title, b.title));
  else if (s === 'bpm_desc') arr.sort((a, b) => B(b) - B(a) || coll.compare(a.title, b.title));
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
let coverURL = id => 'thumb/' + id;
function multiTypeState() {
  if (tab === 'browse') {
    if (!browsePath) return { multiCat: false, multiKind: false };
    const f = byPath.get(browsePath);
    const ks = new Set();
    if (f) for (const it of f.items) { ks.add(it.kind); if (ks.size > 1) break; }
    return { multiCat: false, multiKind: ks.size > 1 };
  }
  if (tab === 'fav') return { multiCat: true, multiKind: true };
  const F = activeItemFilt();
  return { multiCat: F.topics.size !== 1, multiKind: F.kinds.size !== 1 };
}
function thumbTypeBadge(topPart, kind) {
  const { multiCat, multiKind } = multiTypeState();
  if (multiCat) return topicIcon(topPart);
  if (multiKind) return KIND_ICON[kind] || '🎧';
  return '';
}
function icon(ic, cover, badge = '') {
  const b = badge ? `<i class="tbdg">${badge}</i>` : '';
  if (!cover) return `<span class="ic">${ic}${b}</span>`;
  return `<span class="ic hc">${ic}<img loading="lazy" decoding="async" alt="" src="${coverURL(cover)}" onerror="this.remove()">${b}</span>`;
}
function itemRow(it) {
  const pr = progOf(it), done = isDoneItem(it);
  const ic = done ? '✓' : (it.kind === 'a' ? '🎧' : it.kind === 'm' ? '🎵' : it.kind === 'b' ? '📖' : '🎬');
  const inGrp = !!(it.g && grouping());
  const showSc = !inGrp ? catBadge(catScoreOf(it)) : '';
  const showNf = !inGrp && it.kind !== 'm' ? nsfwBadge(nsfwOf(it)) : '';
  const showBpm = it.bpm ? '♩ ' + it.bpm + ' BPM' : '';
  const sub = [showSc, showNf, showBpm, done && !inGrp && it.kind !== 'm' ? '✓ Done' : '', rateBadge(it.id), it.dur ? '⏱ ' + fmtDur(it.dur) : fmtMB(it.size)];
  const nk = 'N:' + it.narr;
  const narr = it.narr && tab !== 'narr' ? `<span class="who" data-narr="${esc(it.narr)}">🎙 ${esc(it.narr)}${isFav(nk) ? ' ♥' : ''}${rateOf(nk) === -1 ? ' 👎' : ''}</span>` : '';
  const cov = inGrp ? '' : it.cover;
  const author = inGrp ? '' : (it.kind === 'm' ? (it.series || it.author || '') : it.author);
  const tBdg = inGrp ? '' : thumbTypeBadge(it.f.parts[0], it.kind);
  return `<li data-it="${it.n}" class="r2${player.item === it ? ' cur' : ''}${isBagger(it) ? ' bad' : ''}">${icon(ic, cov, tBdg)}<div class="tx"><b>${esc(it.title)}</b></div>` +
    `<div class="btns">${tab === 'recent' ? `<button class="fav" data-unrecent="${esc(it.id)}" title="Remove from list">✕</button>` : ''}` +
    `<button class="fav ${isFav(it.id) ? 'on' : ''}" data-fav="${esc(it.id)}">${isFav(it.id) ? '♥' : '♡'}</button>` +
    (isPlayable(it) ? `<button class="fav" data-it="${it.n}" title="Play">▶︎</button>` : it.kind === 'b' ? `<button class="fav" data-it="${it.n}" title="Read / read aloud">🗣</button>` : `<button class="fav" data-it="${it.n}" title="Video">▶︎</button>`) +
    `</div><div class="meta">${metaLine(author, it.narr, narr, sub, inGrp ? [] : it.tags.slice(0, 12))}` +
    (pr > 0 && pr < 1 ? `<div class="prog"><div style="width:${(pr * 100).toFixed(1)}%"></div></div>` : '') + `</div></li>`;
}
function metaLine(author, narrName, narrHTML, facts = [], tags = []) {
  const p = facts.filter(Boolean).map(x => {
    const sx = String(x);
    if (sx.startsWith('★')) return `<span class="pc sc">${esc(sx)}</span>`;
    if (sx.startsWith('✓')) return `<span class="pc dn">${esc(sx)}</span>`;
    if (sx.startsWith('♩')) return `<span class="pc bpm">${esc(sx)}</span>`;
    if (sx.startsWith('🌶')) {
      const lv = Math.min(5, Math.max(1, parseInt(sx.replace(/\D+/g, ''), 10) || 3));
      return `<span class="pc nf nf${lv}" title="NSFW ${lv}/5: ${NSFW_LBL[lv]}">${esc(sx)}</span>`;
    }
    return `<span class="pc">${esc(sx)}</span>`;
  });
  const who = [];
  if (author && fold(author) !== fold(narrName || '')) who.push(`<span class="pc"><span class="by">${esc(author)}</span></span>`);
  if (narrHTML) who.push(`<span class="pc">${narrHTML}</span>`);
  const seen = new Set(), tagSpans = [];
  if (iconTags()) {
    const byIc = new Map(), plain = [];
    for (const t of tags) {
      const k = fold(t).replace(/[^a-z0-9+]/g, '');
      if (k.length < 2 || seen.has(k)) continue;
      seen.add(k);
      const ic = subjIcon(t);
      if (ic) byIc.set(ic, byIc.has(ic) ? byIc.get(ic) + ', ' + t : t);
      else plain.push(t);
    }
    for (const [ic, lbl] of byIc) tagSpans.push(`<span class="pc ic-only" title="${esc(lbl)}">${ic}</span>`);
    for (const t of plain) tagSpans.push(`<span class="pc">${esc(t)}</span>`);
    const lead = who.length ? 5 : 8;
    p.push(...tagSpans.slice(0, lead), ...who, ...tagSpans.slice(lead));
  } else {
    for (const t of tags) { const k = fold(t).replace(/[^a-z0-9+]/g, ''); if (k.length < 2 || seen.has(k)) continue; seen.add(k); const ic = subjIcon(t); tagSpans.push(`<span class="pc">${esc((ic ? ic + ' ' : '') + t)}</span>`); }
    const lead = who.length ? 2 : 4;
    p.push(...tagSpans.slice(0, lead), ...who, ...tagSpans.slice(lead));
  }
  return p.length ? `<div class="pcs">${p.join('')}</div>` : '';
}
function folderRow(f) {
  const k = 'F:' + f.p;
  return `<li data-folder="${esc(f.p)}"><span class="ic">${folderIcon(f)}</span><div class="tx"><b>${esc(dirLabel(f))}</b><small>${f.total === 1 ? '1 item' : f.total.toLocaleString('en-US') + ' items'}</small></div>` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}">${isFav(k) ? '♥' : '♡'}</button></li>`;
}
function narrRow(n, c) {
  const k = 'N:' + n, ns = narrScores.get(n), nnf = narrNsfw.get(n) || 0;
  const scPart = ns && ns.avg > 0 ? `<span class="cscore-txt">★ ${fmtSc(ns.avg)}</span>` : '';
  const nfPart = nnf > 0 ? `<span class="nf${Math.round(nnf)}">🌶 ${nnf.toFixed(1)}</span>` : '';
  const parts = [scPart, nfPart, rateBadge(k) ? esc(rateBadge(k)) : '', esc(c === 1 ? '1 story' : c.toLocaleString('en-US') + ' stories')].filter(Boolean).join(' · ');
  return `<li data-narr="${esc(n)}" class="${rateOf(k) === -1 ? 'bad' : ''}"><span class="ic">🎙</span><div class="tx"><b>${esc(n)}</b><small>${parts}</small></div>` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}">${isFav(k) ? '♥' : '♡'}</button></li>`;
}
function shuffleBtn(ctx, label, compact) {
  if (compact) return `<button class="shuf" data-shuffle="${esc(ctx)}">${label}</button>`;
  const m = LS.get('lb_shufmode', 'book') === 'story' ? 'tracks' : 'by book';
  return `<button class="shuf" data-shuffle="${esc(ctx)}">${label || '🔀 Shuffle'} <span class="cnt">(${m})</span></button>`;
}
function descendants(f, out = []) { for (const it of f.items) out.push(it); for (const c of f.children) descendants(c, out); return out; }
function qHashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36);
}
function specNsfwBounds(sp) {
  if (sp.minNsfw !== undefined || sp.maxNsfw !== undefined) {
    const lo = Math.max(1, Math.min(5, sp.minNsfw || 1));
    return [lo, Math.max(lo, Math.min(5, sp.maxNsfw || 5))];
  }
  if (Array.isArray(sp.nsfw) && sp.nsfw.length) return [Math.max(1, Math.min(...sp.nsfw)), Math.min(5, Math.max(...sp.nsfw))];
  return [1, 5];
}
function buildQuerySpec(isNarrList = false) {
  const q = $('#q') ? $('#q').value.trim() : '';
  if (isNarrList) {
    return {
      mode: 'narrList', q, min: nf.min || 0,
      minScore: Math.round((nf.minScore || 0) * 10) / 10,
      maxScore: Math.round((nf.maxScore ?? 5) * 10) / 10,
      likes: [...nf.likes].sort(),
      minNsfw: nf.minNsfw || 1,
      maxNsfw: nf.maxNsfw || 5,
      sort: nf.sort || 'count'
    };
  }
  const F = activeItemFilt();
  const inNarr = tab === 'narr' && narrSel;
  const srt = tab === 'recent' && F.sort === 'recent' ? 'cscore' : (F.sort || 'cscore');
  return {
    mode: inNarr ? 'narr' : 'search',
    q: inNarr ? '' : q,
    narr: inNarr ? narrSel : '',
    kinds: [...F.kinds].sort(),
    topics: [...F.topics].sort(),
    tags: [...F.tags].sort(),
    tagAll: F.tags.size > 1 ? !!F.tagAll : false,
    mStyles: [...(F.mStyles || [])].sort(),
    mTempos: [...(F.mTempos || [])].sort(),
    durs: [...F.durs].sort(),
    minScore: Math.round((F.minScore || 0) * 10) / 10,
    maxScore: Math.round((F.maxScore ?? 5) * 10) / 10,
    likes: [...F.likes].sort(),
    minNsfw: F.minNsfw || 1,
    maxNsfw: F.maxNsfw || 5,
    sort: srt,
    mview: isMusicFocus(F) ? musicView : ''
  };
}
function qKeyForSpec(spec) { return 'Q:' + qHashStr(JSON.stringify(spec)); }
function filtObjFromSpec(sp) {
  const [minNsfw, maxNsfw] = specNsfwBounds(sp);
  return {
    topics: new Set(sp.topics || []),
    kinds: new Set(sp.kinds || []),
    tags: new Set(sp.tags || []),
    tagAll: !!sp.tagAll,
    mStyles: new Set(sp.mStyles || []),
    mTempos: new Set(sp.mTempos || []),
    durs: new Set(sp.durs || []),
    minScore: sp.minScore ?? 0,
    maxScore: sp.maxScore ?? 5,
    likes: new Set(sp.likes || []),
    minNsfw,
    maxNsfw,
    sort: normSort(sp.sort, 'cscore')
  };
}
function evalSavedQuery(sp) {
  if (!sp) return [];
  if (sp.mode === 'narrList') {
    const [minNsfw, maxNsfw] = specNsfwBounds(sp);
    const bak = { min: nf.min, minScore: nf.minScore, maxScore: nf.maxScore, likes: new Set(nf.likes), minNsfw: nf.minNsfw, maxNsfw: nf.maxNsfw, sort: nf.sort };
    Object.assign(nf, { min: sp.min || 0, minScore: sp.minScore ?? 0, maxScore: sp.maxScore ?? 5, likes: new Set(sp.likes || []), minNsfw, maxNsfw, sort: sp.sort || 'count' });
    const res = filterNarrators(fold(sp.q || ''));
    Object.assign(nf, bak);
    return res;
  }
  const F = filtObjFromSpec(sp);
  if (sp.mode === 'narr' && sp.narr) return filterItems(items.filter(i => i.narr === sp.narr), F, '', 'narr');
  return filterItems(items, F, sp.q || '', 'search');
}
function describeSavedQuery(sp, customName = '') {
  const parts = [];
  if (sp.mode === 'narrList') {
    parts.push(sp.q ? `“${sp.q}”` : '🎙 Narrators');
    if (sp.min > 0) parts.push(`${sp.min}+ stories`);
  } else {
    const defTop = defaultSearchTopics();
    const tArr = sp.topics || [], kArr = sp.kinds || [];
    const isDefTop = tArr.length === defTop.size && tArr.every(t => defTop.has(t));
    const isAllTop = !tArr.length || (topics.length && tArr.length === topics.length);
    const isMus = (kArr.length === 1 && kArr[0] === 'm') || (tArr.length === 1 && tArr[0] === '7 Music');
    if (sp.narr) parts.push('🎙 ' + sp.narr);
    if (sp.q) parts.push(`“${sp.q}”`);
    if (isMus) {
      (sp.mStyles || []).forEach(st => parts.push((subjIcon(st) ? subjIcon(st) + ' ' : '') + st));
      (sp.mTempos || []).forEach(tp => parts.push((subjIcon(tp) ? subjIcon(tp) + ' ' : '') + tp));
      if (!parts.length) parts.push('🎵 Music');
    } else {
      if (!isDefTop && !isAllTop) tArr.forEach(t => parts.push((topicIcon(t) ? topicIcon(t) + ' ' : '') + topicLabel(t)));
      (sp.tags || []).forEach(t => { const ic = subjIcon(t); parts.push((ic ? ic + ' ' : '') + tagName(t)); });
      const kMap = Object.fromEntries(KINDS);
      if (kArr.length && kArr.length < KINDS.length && !(kArr.length === 1 && kArr[0] === 'a' && parts.length > 0)) {
        kArr.forEach(k => { if (kMap[k]) parts.push(kMap[k]); });
      }
      if (isAllTop && !tArr.length && !parts.length) parts.push('All categories');
    }
    const dMap = Object.fromEntries(DURS.map(d => [d[0], '⏱ ' + d[1]]));
    (sp.durs || []).forEach(d => { if (dMap[d]) parts.push(dMap[d]); });
  }
  const minS = sp.minScore ?? 0, maxS = sp.maxScore ?? 5;
  if (minS > 0 || maxS < 5) {
    const sb = scoreBadgeText(minS, maxS);
    parts.push('★ ' + (sb === '★' ? `${minS.toFixed(1)}–${maxS.toFixed(1)}` : sb));
  }
  const [minNf, maxNf] = specNsfwBounds(sp);
  if (minNf > 1 || maxNf < 5) parts.push(minNf === maxNf ? `🌶 ${minNf} ${NSFW_LBL[minNf]}` : `🌶 ${minNf}–${maxNf}`);
  const lMap = { notdone: '✓ Hide done', done: '✓ Done', like: '♥ Liked', dislike: '👎 Bad' };
  (sp.likes || []).forEach(l => { if (lMap[l]) parts.push(lMap[l]); });
  const autoTitle = parts.slice(0, 3).join(sp.tagAll ? ' + ' : ' · ') || '🎧 Default Audio';
  const title = customName || autoTitle;
  const rest = customName ? parts.join(' · ') : parts.slice(3).join(' · ');
  const sOpt = SORTS.find(o => o[0] === sp.sort) || NSORTS.find(o => o[0] === sp.sort) || RSORTS.find(o => o[0] === sp.sort);
  const isMus = sp.mode !== 'narrList' && (((sp.kinds || []).length === 1 && sp.kinds[0] === 'm') || ((sp.topics || []).length === 1 && sp.topics[0] === '7 Music'));
  const icon = sp.mode === 'narrList' || sp.narr ? '🎙' : isMus ? '🎵' : '🔎';
  return { title, autoTitle, rest, sortShort: sOpt ? (sOpt[2] || sOpt[1]) : '', icon };
}
function toggleSaveQuery(isNarrList = false) {
  const spec = buildQuerySpec(isNarrList);
  const key = qKeyForSpec(spec);
  const cur = S.fav[key];
  const nv = !(cur && cur.on);
  S.fav[key] = { on: nv, at: Date.now(), spec, name: (cur && cur.name) || '' };
  touch();
  return { key, saved: nv, spec };
}
function applySavedQuery(key) {
  const entry = S.fav[key];
  if (!entry || !entry.spec) return;
  const sp = entry.spec;
  openDrop = null; subjQuery = ''; limit = 150;
  pushState();
  if (sp.mode === 'narrList') {
    const [minNsfw, maxNsfw] = specNsfwBounds(sp);
    tab = 'narr'; narrSel = null; $('#q').value = sp.q || '';
    Object.assign(nf, { min: sp.min || 0, minScore: sp.minScore ?? 0, maxScore: sp.maxScore ?? 5, likes: new Set(sp.likes || []), minNsfw, maxNsfw, sort: normSort(sp.sort, 'count') });
    render(); scrollTo(0, 0); return;
  }
  if (sp.mode === 'narr' && sp.narr) {
    tab = 'narr'; narrSel = sp.narr; $('#q').value = '';
    Object.assign(ndf, filtObjFromSpec(sp));
    render(); scrollTo(0, 0); return;
  }
  tab = 'search'; narrSel = null; $('#q').value = sp.q || '';
  Object.assign(filt, filtObjFromSpec(sp));
  if (sp.mview) { musicView = sp.mview; LS.set('lb_mview', musicView); }
  render(); scrollTo(0, 0);
}
function savedQueryRow(k) {
  const entry = S.fav[k];
  if (!entry || !entry.spec) return '';
  const sp = entry.spec, res = evalSavedQuery(sp);
  const d = describeSavedQuery(sp, entry.name || '');
  const cnt = sp.mode === 'narrList'
    ? (res.length === 1 ? '1 narrator' : res.length.toLocaleString('en-US') + ' narrators')
    : (res.length === 1 ? '1 result' : res.length.toLocaleString('en-US') + ' results');
  const sub = [cnt, d.sortShort, d.rest].filter(Boolean).join(' · ');
  const canShuf = sp.mode !== 'narrList' && res.some(isPlayable);
  return `<li data-openq="${esc(k)}"><span class="ic">${d.icon}</span><div class="tx"><b>${esc(d.title)}</b><small>${esc(sub)}</small></div>` +
    `<div class="qbtns"><button class="fav" data-editq="${esc(k)}" title="Rename query">✎</button>` +
    `<button class="fav ${isFav(k) ? 'on' : ''}" data-fav="${esc(k)}" title="Remove from favorites">${isFav(k) ? '♥' : '♡'}</button>` +
    (canShuf ? `<button class="fav" data-shufq="${esc(k)}" title="Shuffle & play query">🔀</button>` : '') + `</div></li>`;
}
function favPool() {
  const pool = new Set(), qFallback = [];
  for (const [k, v] of Object.entries(S.fav)) {
    if (!v.on) continue;
    if (k.startsWith('Q:')) { if (v.spec && v.spec.mode !== 'narrList') qFallback.push(v.spec); }
    else if (k.startsWith('N:')) items.forEach(i => { if (i.narr === k.slice(2)) pool.add(i); });
    else if (k.startsWith('F:')) { const f = byPath.get(k.slice(2)); if (f) descendants(f).forEach(i => pool.add(i)); }
    else if (k.startsWith('G:')) { const g = groups.get(k.slice(2)); if (g) g.items.forEach(i => pool.add(i)); }
    else { const i = itemById.get(k); if (i) pool.add(i); }
  }
  if (!pool.size && qFallback.length) for (const sp of qFallback) evalSavedQuery(sp).forEach(i => { if (isPlayable(i)) pool.add(i); });
  return [...pool];
}
const SHUF_MODES = [['off', '🔀 Shuffle off'], ['book', '🔀 By book'], ['story', '🔀 Single tracks'], ['inbook', '🔀 Within book']];
function rnd(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function okItem(it) { return isPlayable(it) && !isBagger(it) && !(it.g && rateOf('G:' + it.g.key) === -1); }
function shuffleQueue(list, mode) {
  const allMusic = list.length > 0 && list.every(x => x.kind === 'm');
  if (allMusic) {
    const pool = list.filter(okItem);
    const weighted = pool.map(it => {
      const w = isFav(it.id) ? 3 : (listened(it) ? 0.65 : 1);
      return { it, k: Math.pow(Math.random() || 1e-9, 1 / w) };
    });
    weighted.sort((a, b) => b.k - a.k);
    return { q: weighted.slice(0, 1000).map(x => x.it), n: pool.length };
  }
  const useG = grouping();
  if (mode === 'story' || !useG) {
    const pool = rnd(list.filter(it => okItem(it) && !listened(it)));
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
  const allMusic = list.length > 0 && list.every(x => x.kind === 'm');
  mode = allMusic ? 'story' : (mode || LS.get('lb_shufmode', 'book'));
  if (mode === 'off' || mode === 'inbook') mode = 'book';
  const { q, n } = shuffleQueue(list, mode);
  if (!q.length) { toast('Everything here has already been played (or marked bad).', 3500); return; }
  player.shuffle = mode; player.pool = list;
  play(q[0], q, true);
  toast(allMusic ? `🎵 Shuffling ${n.toLocaleString('en-US')} tracks` : `${mode === 'story' ? 'Single tracks' : 'By book'}: ${n.toLocaleString('en-US')} unplayed`);
}
function setShuffleMode(mode) {
  const it = player.item; if (!it) return;
  let q;
  if (mode === 'off') {
    q = it.g && grouping() ? it.g.items : folderQueue(it);
    player.shuffle = false;
  } else if (mode === 'inbook') {
    if (!it.g) { toast('This is not a multi-chapter book'); return; }
    q = [it, ...rnd(it.g.items.filter(x => x !== it && okItem(x) && !listened(x)))];
    player.shuffle = 'inbook';
  } else {
    const pool = player.pool || (it.g ? descendants(it.f.parent || it.f) : folderQueue(it));
    const r = shuffleQueue(pool.filter(x => x !== it), mode).q;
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
  return `<ul class="list">${arr.map(rowFn).join('')}</ul>` + (more ? `<button class="more" data-more="1">Show more (${more.toLocaleString('en-US')} remaining)</button>` : '');
}

/* ---------------- 1-row 5-dropdown filter bar ---------------- */
function activeItemFilt() { return tab === 'recent' ? recFilt : (tab === 'narr' && narrSel ? ndf : filt); }
function isMusicFocus(F) {
  return !!F && ((F.kinds.size === 1 && F.kinds.has('m')) || (F.topics.size === 1 && F.topics.has('7 Music')));
}
function hasAnyItemFilter(F, q) {
  return !!(q || F.topics.size || F.kinds.size || F.tags.size || (F.mStyles && F.mStyles.size) || (F.mTempos && F.mTempos.size) || F.durs.size || F.minScore > 0 || F.maxScore < 5 || F.likes.size || nsfwActive(F));
}
function resetOneDrop(F, which) {
  if (which === 'type') { F.topics.clear(); F.kinds.clear(); if (F.mStyles) F.mStyles.clear(); if (F.mTempos) F.mTempos.clear(); }
  else if (which === 'subject') { F.tags.clear(); if (F.mStyles) F.mStyles.clear(); if (F.mTempos) F.mTempos.clear(); subjQuery = ''; }
  else if (which === 'duration') F.durs.clear();
  else if (which === 'score') { F.minScore = 0; F.maxScore = 5; }
  else if (which === 'rating') { F.likes.clear(); F.minNsfw = 1; F.maxNsfw = 5; }
}
function resetAllItemFilt(F) { ['type', 'subject', 'duration', 'score', 'rating'].forEach(w => resetOneDrop(F, w)); }

function filterItems(baseArr, F, q, mode = 'search') {
  const inNarr = mode === true || mode === 'narr', inRec = mode === 'recent';
  const toks = q ? fold(q).split(/\s+/).filter(Boolean) : [];
  const tagKeys = [...F.tags];
  const wantLike = F.likes.has('like'), wantDislike = F.likes.has('dislike');
  const wantHideDone = F.likes.has('notdone'), wantOnlyDone = F.likes.has('done');
  const hideBad = !inRec && hideBagger() && !wantDislike;
  const activeKinds = F.kinds.size > 0 && F.kinds.size < KINDS.length ? F.kinds : null;
  const activeTopics = F.topics.size > 0 && (!topics.length || F.topics.size < topics.length) ? F.topics : null;
  const hasMStyles = F.mStyles && F.mStyles.size > 0;
  const hasMTempos = F.mTempos && F.mTempos.size > 0;
  const durRanges = F.durs.size ? DURS.filter(d => F.durs.has(d[0])) : null;
  const scActive = F.minScore > 0 || F.maxScore < 5;
  const nfAct = nsfwActive(F), loNf = F.minNsfw || 1, hiNf = F.maxNsfw || 5;
  const res = [];
  for (const it of baseArr) {
    if (activeKinds && !activeKinds.has(it.kind)) continue;
    if (hasMStyles && !F.mStyles.has(it.style)) continue;
    if (hasMTempos && !F.mTempos.has(it.tempo)) continue;
    const bad = inNarr ? (rateOf(it.id) === -1 || !!(it.g && rateOf('G:' + it.g.key) === -1)) : isBagger(it);
    if (hideBad && bad) continue;
    if (wantHideDone && isFinished(it)) continue;
    if (wantOnlyDone && !isFinished(it)) continue;
    if (wantLike || wantDislike) {
      const liked = inNarr ? (isFav(it.id) || !!(it.g && isFav('G:' + it.g.key))) : isLikedItem(it);
      if (wantLike && wantDislike) { if (!liked && !bad) continue; }
      else if (wantLike && !liked) continue;
      else if (wantDislike && !bad) continue;
    }
    if (scActive) {
      const sc = catScoreOf(it);
      if (!(sc > 0) || sc < F.minScore - 1e-6 || sc > F.maxScore + 1e-6) continue;
    }
    if (nfAct) {
      const lv = Math.round(nsfwOf(it) || 0);
      if (lv < loNf || lv > hiNf) continue;
    }
    if (durRanges) {
      const d = durOf(it);
      if (!durRanges.some(r => d > r[2] && d <= r[3])) continue;
    }
    if (activeTopics && !activeTopics.has(it.f.parts[0])) continue;
    if (tagKeys.length) {
      const matchTag = t => it.tags.some(x => x.toLowerCase() === t);
      if (!(F.tagAll ? tagKeys.every(matchTag) : tagKeys.some(matchTag))) continue;
    }
    if (toks.length && !toks.every(t => it.hay.includes(t))) continue;
    res.push(it);
  }
  const fq = q ? fold(q.trim()) : '';
  const rel = fq ? (it => (fold(it.title).includes(fq) ? 0 : 1)) : null;
  return sortItemsBy(res, F.sort, rel);
}

function matchItems(q) { return filterItems(items, filt, q, 'search'); }

function recentRawLists() {
  const vis = Object.entries(S.pos).filter(([, p]) => !p.hidden);
  const openRaw = vis.filter(([, p]) => !p.done).sort((a, b) => b[1].at - a[1].at).map(([id]) => itemById.get(id)).filter(Boolean).slice(0, 100);
  const doneRaw = vis.filter(([, p]) => p.done).sort((a, b) => b[1].at - a[1].at).map(([id]) => itemById.get(id)).filter(Boolean).slice(0, 50);
  return { openRaw, doneRaw, allRaw: [...new Set([...openRaw, ...doneRaw])] };
}

function evalActivePool(F) {
  if (tab === 'recent') return filterItems(recentRawLists().allRaw, F, '', 'recent');
  if (tab === 'narr' && narrSel) return filterItems(items.filter(i => i.narr === narrSel), F, '', 'narr');
  return filterItems(items, F, $('#q').value.trim(), 'search');
}

function subjectPoolFor(F, res) {
  if (!F.tags.size || F.tagAll) return res;
  return evalActivePool({ ...F, tags: new Set() });
}

function subjectOptions(pool, F) {
  const tc = new Map();
  for (const it of pool) for (const t of it.tags) { const k = t.toLowerCase(); if (!F.tags.has(k)) tc.set(k, (tc.get(k) || 0) + 1); }
  const topicNames = new Set(topics.map(t => topicLabel(t).toLowerCase()));
  const sq = fold(subjQuery.trim());
  let avail = [...tc.entries()].filter(([t, c]) => (sq ? fold(tagName(t)).includes(sq) : (c < pool.length || pool.length < 3)) && !(!F.topics.size && !sq && topicNames.has(tagName(t).toLowerCase())));
  avail.sort((a, b) => (LAST.has(tagName(a[0])) - LAST.has(tagName(b[0]))) || b[1] - a[1]);
  return avail.slice(0, sq ? 80 : 48);
}

function subjectButtonsHTML(res, F) {
  const pool = subjectPoolFor(F, res);
  const avail = subjectOptions(pool, F);
  const sq = fold(subjQuery.trim());
  const sel = [...F.tags].filter(t => !sq || fold(tagName(t)).includes(sq));
  const lbl = t => { const ic = subjIcon(t); return (ic ? ic + ' ' : '') + tagName(t); };
  const h = sel.map(t => `<button class="ftog on" data-ftag="${esc(t)}">✓ ${esc(lbl(t))}</button>`).join('') +
    avail.map(([t, c]) => `<button class="ftog" data-ftag="${esc(t)}">${esc(lbl(t))} <span class="cnt">${c.toLocaleString('en-US')}</span></button>`).join('');
  return h || '<span class="small">No matching subjects.</span>';
}

function fbtnHTML(key, label, badge) {
  const isOpen = openDrop === key, has = !!badge;
  return `<button class="fbtn${isOpen ? ' open' : ''}${has ? ' has' : ''}" data-fdrop="${key}" type="button">` +
    `<span class="flbl">${esc(label)}</span><i class="chev">${isOpen ? '▴' : '▾'}</i>` +
    (has ? `<span class="fbadge">${esc(String(badge))}</span>` : '') + `</button>`;
}

function scoreBadgeText(minS, maxS) {
  if (!(minS > 0 || maxS < 5)) return '';
  if (minS > 0 && maxS >= 5) return minS.toFixed(1) + '+';
  if (minS <= 0 && maxS < 5) return '≤' + maxS.toFixed(1);
  return '★';
}

function filterBarHTML(F, res) {
  const typeCnt = F.topics.size + F.kinds.size;
  const subjCnt = F.tags.size + (F.mStyles ? F.mStyles.size : 0) + (F.mTempos ? F.mTempos.size : 0);
  const durCnt = F.durs.size;
  const scBdg = scoreBadgeText(F.minScore, F.maxScore);
  const ratBdg = ratingBadgeText(F);
  const mOnly = isMusicFocus(F);
  let h = `<div class="fwrap"><div class="fbar">` +
    fbtnHTML('type', 'Type', typeCnt) +
    fbtnHTML('subject', 'Subject', subjCnt) +
    fbtnHTML('duration', 'Duration', durCnt) +
    fbtnHTML('score', 'Score', scBdg) +
    fbtnHTML('rating', 'Rating', ratBdg) +
    `</div>`;
  if (openDrop && ['type', 'subject', 'duration', 'score', 'rating'].includes(openDrop)) {
    let body = '';
    if (openDrop === 'type') {
      body = `<div class="fp-sec" style="display:flex;justify-content:space-between;align-items:center"><span>Format (toggles)</span>` +
        `<span style="display:flex;gap:8px">` +
        `<button class="hdr-reset" data-fpreset="${mOnly ? 'audio' : 'music'}" type="button" style="text-transform:none;padding:0">${mOnly ? '🎧 Default Audio' : '🎵 Only Music'}</button>` +
        `</span></div><div class="fp-grid2">` +
        KINDS.map(([k, l]) => `<button class="ftog ${F.kinds.has(k) ? 'on' : ''}" data-fkind="${k}" type="button">${l}</button>`).join('') +
        `</div><div class="fp-sec">Category</div><div class="fp-grid">` +
        topics.map(t => `<button class="ftog ${F.topics.has(t) ? 'on' : ''}" data-ftopic="${esc(t)}" type="button">${esc((topicIcon(t) ? topicIcon(t) + ' ' : '') + topicLabel(t))}</button>`).join('') +
        `</div>`;
    } else if (openDrop === 'subject') {
      body = `<div class="fp-sec" style="display:flex;justify-content:space-between;align-items:center"><span>Subjects (multi-select)</span>` +
        `<button class="hdr-reset" data-ftagmode="1" type="button" style="text-transform:none;padding:0">Match: ${F.tagAll ? 'All (AND)' : 'Any (OR)'}</button></div>` +
        `<input id="subjSearch" class="fp-search" type="search" placeholder="Filter subjects…" value="${esc(subjQuery)}" autocomplete="off" spellcheck="false">` +
        `<div id="subjGrid" class="fp-grid">${subjectButtonsHTML(res, F)}</div>`;
    } else if (openDrop === 'duration') {
      body = `<div class="fp-sec">Duration (multi-select)</div><div class="fp-grid2">` +
        DURS.map(([k, l]) => `<button class="ftog ${F.durs.has(k) ? 'on' : ''}" data-fdur="${k}" type="button">⏱ ${l}</button>`).join('') +
        `</div>`;
    } else if (openDrop === 'score') {
      const hint = (F.minScore > 0 || F.maxScore < 5) ? `Showing rated items between ${F.minScore.toFixed(1)} and ${F.maxScore.toFixed(1)} ★` : '0.0 – 5.0 shows all items (set Min > 0.0 to filter)';
      body = `<div class="fp-sec">Catalog score (0.0 – 5.0)</div>` +
        `<div class="sc-row">` +
        `<label class="sc-box"><span>Min (0.0 – 5.0)</span><input id="scMinIn" class="sc-in" type="text" inputmode="decimal" autocomplete="off" value="${F.minScore.toFixed(1)}"></label>` +
        `<label class="sc-box"><span>Max (0.0 – 5.0)</span><input id="scMaxIn" class="sc-in" type="text" inputmode="decimal" autocomplete="off" value="${F.maxScore.toFixed(1)}"></label>` +
        `</div>` +
        `<input id="scRange" class="sc-range" type="range" min="0" max="5" step="0.1" value="${F.minScore}">` +
        `<div id="scHint" class="small">${esc(hint)}</div>`;
    } else if (openDrop === 'rating') {
      body = `<div class="fp-sec">Personal (toggles)</div><div class="fp-grid2">` +
        `<button class="ftog ${F.likes.has('notdone') ? 'on' : ''}" data-flike="notdone" type="button">✓ Hide done</button>` +
        `<button class="ftog done-tog ${F.likes.has('done') ? 'on' : ''}" data-flike="done" type="button">✓ Done only</button>` +
        `<button class="ftog ${F.likes.has('like') ? 'on' : ''}" data-flike="like" type="button">♥ Liked</button>` +
        `<button class="ftog bad-tog ${F.likes.has('dislike') ? 'on' : ''}" data-flike="dislike" type="button">👎 Bad</button>` +
        `</div><div class="fp-sec">NSFW intensity (1 – 5)</div>` +
        nsfwDualSliderHTML(F.minNsfw, F.maxNsfw, 'item');
    }
    const qOn = isFav(qKeyForSpec(buildQuerySpec(false)));
    h += `<div class="fback" data-fclose="1"></div><div class="fpanel"><div class="fp-body">${body}</div>` +
      `<div class="fp-foot"><button class="fp-reset" data-freset="${openDrop}" type="button">Reset</button>` +
      `<button class="fp-save ${qOn ? 'on' : ''}" data-fsaveq="item" type="button">${qOn ? '♥ Saved' : '♡ Save query'}</button>` +
      `<button class="fp-done" data-fclose="1" type="button">Show ${res.length.toLocaleString('en-US')} results</button></div></div>`;
  }
  h += `</div>`;
  return h;
}

function musicMixerHTML(F) {
  if (!isMusicFocus(F) || !musicStyles.length) return '';
  return `<div class="mmix">` +
    `<div class="chips mmix-row">` +
    `<button class="chip ${!F.mStyles.size ? 'on' : ''}" data-mstyle="" type="button">✨ All Styles</button>` +
    musicStyles.map(st => `<button class="chip ${F.mStyles.has(st) ? 'on' : ''}" data-mstyle="${esc(st)}" type="button">${esc((subjIcon(st) ? subjIcon(st) + ' ' : '') + st)}</button>`).join('') +
    `</div>` +
    `<div class="chips mmix-row">` +
    `<button class="chip ${!F.mTempos.size ? 'on' : ''}" data-mtempo="" type="button">♩ Any Tempo</button>` +
    MUSIC_TEMPOS.map(([k, lbl]) => `<button class="chip ${F.mTempos.has(k) ? 'on' : ''}" data-mtempo="${k}" type="button">${lbl}</button>`).join('') +
    `<span class="mmix-sep"></span>` +
    `<button class="chip ${musicView === 'tracks' ? 'on' : ''}" data-mview="tracks" type="button">🎵 Tracks</button>` +
    `<button class="chip ${musicView === 'albums' ? 'on' : ''}" data-mview="albums" type="button">💿 Albums</button>` +
    `</div></div>`;
}

function musicAlbumsHTML(res) {
  const byAlb = new Map();
  for (const it of res) {
    if (it.kind !== 'm') continue;
    if (!byAlb.has(it.f.p)) byAlb.set(it.f.p, []);
    byAlb.get(it.f.p).push(it);
  }
  const rows = [];
  for (const [fp, list] of byAlb) {
    const alb = musicAlbums.get(fp);
    if (!alb) continue;
    const fk = 'F:' + fp, open = openMusicAlbums.has(fp);
    const cur = player.item && player.item.f.p === fp;
    const dur = list.reduce((s, x) => s + (x.dur || 0), 0);
    const sub = [alb.bpm ? '♩ ~' + alb.bpm + ' BPM' : '', '🎵 ' + list.length + (list.length < alb.items.length ? '/' + alb.items.length : ''), dur ? '⏱ ' + fmtDur(dur) : ''];
    const tags = [alb.style, alb.tempo].filter(Boolean);
    let h = `<li data-malb="${esc(fp)}" class="grp r2${cur ? ' cur' : ''}">${icon('💿', alb.cover)}<div class="tx"><b>${esc(alb.title)} <span class="caret">${open ? '▾' : '▸'}</span></b></div>` +
      `<div class="btns"><button class="fav ${isFav(fk) ? 'on' : ''}" data-fav="${esc(fk)}">${isFav(fk) ? '♥' : '♡'}</button>` +
      `<button class="fav" data-playmalb="${esc(fp)}" title="Play album">▶︎</button></div>` +
      `<div class="meta">${metaLine(alb.author, '', '', sub, tags)}</div></li>`;
    if (open) {
      h += `<li data-part="1" class="subctl"><button class="shuf" data-shufmalb="${esc(fp)}">🔀 Shuffle ${list.length} tracks</button>` +
        `<span class="small">${esc(alb.year || '')}</span></li>` +
        list.map(it => itemRow(it).replace('<li ', '<li data-part="1" ')).join('');
    }
    rows.push(h);
  }
  return rows.length ? `<ul class="list">${rows.join('')}</ul>` : '<p class="msg">No matching albums.</p>';
}

function render() {
  $('#backBtn').hidden = !stack.length;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'play') { if (window.LBPlay) window.LBPlay.render(view); return; }
  if (!items.length) {
    if (!DEV && !Auth.token() && !Auth.canRefresh()) {
      view.innerHTML = '<div class="login"><h2>Luisterbieb</h2><p class="small">Connect your Google Drive to open your library, or tap 🎲 Play below.</p><button id="loginBtn">Connect with Google</button></div>';
      $('#loginBtn').onclick = () => Auth.login();
    }
    return;
  }
  ({ search: renderSearch, browse: renderBrowse, narr: renderNarr, fav: renderFav, recent: renderRecent })[tab]();
}

function searchResultsHTML(q, res) {
  let h = musicMixerHTML(filt);
  if (q) {
    const fq = fold(q);
    const wantDis = filt.likes.has('dislike');
    const ns = [...narrators.entries()].filter(([n]) => fold(n).includes(fq) && !(hideBagger() && !wantDis && rateOf('N:' + n) === -1)).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (ns.length) h += '<div class="hdr"><h3>Narrators</h3></div>' + listHTML(ns, ([n, c]) => narrRow(n, c));
    const fs = folders.filter(f => f.p && f.parts[0] !== '5 GWA' && f.items.length && fold(f.name).includes(fq) && (!filt.topics.size || filt.topics.has(f.parts[0]))).slice(0, 12);
    if (fs.length) h += '<div class="hdr"><h3>Folders</h3></div>' + listHTML(fs, folderRow);
  }
  const canClear = hasAnyItemFilter(filt, '');
  const mFocus = isMusicFocus(filt);
  const showAlbums = mFocus && musicView === 'albums';
  h += `<div class="hdr"><h3>${mFocus ? 'Music' : 'Results'} <span class="small">${res.length.toLocaleString('en-US')}</span></h3>` +
    `<div class="hbtns">${canClear ? '<button class="hdr-reset" data-fresetall="1" type="button">Reset</button>' : ''}${res.length ? shuffleBtn('search', mFocus ? '🔀 Play Mix' : '🔀 Shuffle', true) : ''}${sortBtn('sortSel', SORTS, filt.sort)}</div></div>`;
  h += res.length ? (showAlbums ? musicAlbumsHTML(res) : itemsHTML(res, limit)) : '<p class="msg">Nothing found.</p>';
  return h;
}

function renderSearch() {
  const q = $('#q').value.trim();
  const res = matchItems(q);
  view.innerHTML = filterBarHTML(filt, res) + `<div id="resArea">${searchResultsHTML(q, res)}</div>`;
  lastList = res;
}
let lastList = [];

function renderBrowse() {
  const f = byPath.get(browsePath) || byPath.get('');
  const crumbs = [];
  for (let c = f; c; c = c.parent) crumbs.unshift(c);
  let h = '<div class="crumbs">' + crumbs.map(c => `<span data-folder="${esc(c.p)}">${esc((c.parts.length === 1 && topicIcon(c.name) ? topicIcon(c.name) + ' ' : '') + dirLabel(c))}</span>`).join(' › ') + '</div>';
  const aud = f.items.filter(isPlayable);
  const asBook = c => grouping() && !c.children.length && groups.get('F|' + c.p);
  const subFolders = f.children.filter(c => !asBook(c));
  const bookChildren = f.children.map(asBook).filter(Boolean);
  const canSort = (f.items.length + bookChildren.length) >= 2;
  if (aud.length) {
    const lastId = (S.last['F:' + f.p] || {}).id;
    const resume = aud.find(x => x.id === lastId && !(S.pos[x.id] || {}).done) || aud.find(x => !(S.pos[x.id] || {}).done) || aud[0];
    h += `<div class="ctrl small"><button data-playfolder="${esc(f.p)}">▶︎ ${S.pos[resume.id] ? 'Resume: ' + esc(resume.title).slice(0, 40) : 'Play folder'}</button>` +
      `<button data-fav="${esc('F:' + f.p)}">${isFav('F:' + f.p) ? '♥ Favorite' : '♡ Favorite'}</button>${shuffleBtn('F:' + f.p)}${canSort ? sortBtn('bsortSel', BSORTS, browseSort) : ''}</div>`;
  } else if (f.p) {
    h += `<div class="ctrl small">${shuffleBtn('F:' + f.p, '🔀 Shuffle folder')}${canSort ? sortBtn('bsortSel', BSORTS, browseSort) : ''}</div>`;
  }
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

function narrDetailResultsHTML(arr) {
  const canClear = hasAnyItemFilter(ndf, '');
  let h = `<div class="hdr"><h3>Stories <span class="small">${arr.length.toLocaleString('en-US')}</span></h3>` +
    `<div class="hbtns">${canClear ? '<button class="hdr-reset" data-fresetall="1" type="button">Reset</button>' : ''}${sortBtn('ndsortSel', BSORTS, ndf.sort)}</div></div>`;
  h += arr.length ? itemsHTML(arr, limit) : '<p class="msg">No stories match this filter.</p>';
  return h;
}

function filterNarrators(q) {
  const wantLike = nf.likes.has('like'), wantDislike = nf.likes.has('dislike');
  const hb = hideBagger() && !wantDislike;
  const scActive = nf.minScore > 0 || nf.maxScore < 5;
  const nfOn = nsfwActive(nf);
  const arr = [...narrators.entries()].filter(([n, c]) => {
    const k = 'N:' + n, bad = rateOf(k) === -1, liked = isFav(k);
    const navg = (narrScores.get(n) || {}).avg || 0;
    const nnf = Math.round(narrNsfw.get(n) || 0);
    if (q && !fold(n).includes(q)) return false;
    if (hb && bad) return false;
    if (wantLike || wantDislike) {
      if (wantLike && wantDislike) { if (!liked && !bad) return false; }
      else if (wantLike && !liked) return false;
      else if (wantDislike && !bad) return false;
    }
    if (scActive && (!(navg > 0) || navg < nf.minScore - 1e-6 || navg > nf.maxScore + 1e-6)) return false;
    if (nfOn && (!(nnf > 0) || nnf < nf.minNsfw || nnf > nf.maxNsfw)) return false;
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
  return arr;
}

function narrListResultsHTML(arr) {
  const hasNf = nf.min > 0 || nf.minScore > 0 || nf.maxScore < 5 || nf.likes.size || nsfwActive(nf);
  return `<div class="hdr"><h3>Narrators <span class="small">${arr.length.toLocaleString('en-US')}</span></h3>` +
    `<div class="hbtns">${hasNf ? '<button class="hdr-reset" data-nfresetall="1" type="button">Reset</button>' : ''}${sortBtn('nsortSel', NSORTS, nf.sort)}</div></div>` +
    (arr.length ? listHTML(arr.slice(0, limit), ([n, c]) => narrRow(n, c), Math.max(0, arr.length - limit)) : '<p class="msg">No narrators match this filter.</p>');
}

function renderNarr() {
  const q = fold($('#q').value.trim());
  if (narrSel) {
    const k = 'N:' + narrSel, ns = narrScores.get(narrSel), nnf = narrNsfw.get(narrSel) || 0;
    const allArr = items.filter(i => i.narr === narrSel);
    const heard = allArr.filter(listened).length;
    const arr = filterItems(allArr, ndf, '', true);
    const head = `<div class="narrhead"><h2>🎙 ${esc(narrSel)}</h2>` +
      `<p class="small">${allArr.length === 1 ? '1 story' : allArr.length.toLocaleString('en-US') + ' stories'} · ${heard.toLocaleString('en-US')} played</p>` +
      `<div class="ctrl">${voteHTML(k, ns ? ns.avg : 0, ns ? ns.cnt : 0, ' rated', nnf)}</div>` +
      `<div class="ctrl small">${shuffleBtn(k)}</div></div>`;
    view.innerHTML = head + filterBarHTML(ndf, arr) + `<div id="resArea">${narrDetailResultsHTML(arr)}</div>`;
    lastList = arr; return;
  }
  const arr = filterNarrators(q);
  const stBdg = nf.min > 0 ? nf.min + '+' : '';
  const scBdg = scoreBadgeText(nf.minScore, nf.maxScore);
  const rtBdg = ratingBadgeText(nf);
  let fbar = `<div class="fwrap"><div class="fbar" style="grid-template-columns:repeat(3,minmax(0,1fr))">` +
    fbtnHTML('nstories', 'Stories', stBdg) +
    fbtnHTML('nscore', 'Score', scBdg) +
    fbtnHTML('nrating', 'Rating', rtBdg) +
    `</div>`;
  if (openDrop && ['nstories', 'nscore', 'nrating'].includes(openDrop)) {
    let body = '';
    if (openDrop === 'nstories') {
      body = `<div class="fp-sec">Minimum stories</div><div class="fp-grid2">` +
        NMINS.map(m => `<button class="ftog ${nf.min === m ? 'on' : ''}" data-nmin="${m}" type="button">${m ? m + '+ stories' : 'Any count'}</button>`).join('') + `</div>`;
    } else if (openDrop === 'nscore') {
      const hint = (nf.minScore > 0 || nf.maxScore < 5) ? `Showing narrators scored ${nf.minScore.toFixed(1)} – ${nf.maxScore.toFixed(1)} ★` : '0.0 – 5.0 shows all narrators';
      body = `<div class="fp-sec">Average catalog score (0.0 – 5.0)</div>` +
        `<div class="sc-row">` +
        `<label class="sc-box"><span>Min (0.0 – 5.0)</span><input id="scMinIn" class="sc-in" data-nsc="1" type="text" inputmode="decimal" autocomplete="off" value="${nf.minScore.toFixed(1)}"></label>` +
        `<label class="sc-box"><span>Max (0.0 – 5.0)</span><input id="scMaxIn" class="sc-in" data-nsc="1" type="text" inputmode="decimal" autocomplete="off" value="${nf.maxScore.toFixed(1)}"></label>` +
        `</div>` +
        `<input id="scRange" class="sc-range" data-nsc="1" type="range" min="0" max="5" step="0.1" value="${nf.minScore}">` +
        `<div id="scHint" class="small">${esc(hint)}</div>`;
    } else if (openDrop === 'nrating') {
      body = `<div class="fp-sec">Personal (toggles)</div><div class="fp-grid2">` +
        `<button class="ftog ${nf.likes.has('like') ? 'on' : ''}" data-nflike="like" type="button">♥ Liked</button>` +
        `<button class="ftog bad-tog ${nf.likes.has('dislike') ? 'on' : ''}" data-nflike="dislike" type="button">👎 Bad</button>` +
        `</div><div class="fp-sec">Average NSFW intensity (1 – 5)</div>` +
        nsfwDualSliderHTML(nf.minNsfw, nf.maxNsfw, 'narr', '🌶 Average NSFW');
    }
    const nqOn = isFav(qKeyForSpec(buildQuerySpec(true)));
    fbar += `<div class="fback" data-fclose="1"></div><div class="fpanel"><div class="fp-body">${body}</div>` +
      `<div class="fp-foot"><button class="fp-reset" data-nfreset="${openDrop}" type="button">Reset</button>` +
      `<button class="fp-save ${nqOn ? 'on' : ''}" data-fsaveq="narr" type="button">${nqOn ? '♥ Saved' : '♡ Save query'}</button>` +
      `<button class="fp-done" data-fclose="1" type="button">Show ${arr.length.toLocaleString('en-US')} narrators</button></div></div>`;
  }
  fbar += `</div>`;
  view.innerHTML = fbar + `<div id="resArea">${narrListResultsHTML(arr)}</div>`;
}

/* Live update when editing Score numeric input or dragging NSFW dual slider */
function syncDropBadge(sel, bdg) {
  const btn = $(sel);
  if (!btn) return;
  btn.classList.toggle('has', !!bdg);
  let bEl = btn.querySelector('.fbadge');
  if (bdg) { if (!bEl) { bEl = document.createElement('span'); bEl.className = 'fbadge'; btn.append(bEl); } bEl.textContent = bdg; }
  else if (bEl) bEl.remove();
}
function refreshRatingLive(isNarrList) {
  const sv = $('.fp-save');
  if (sv) {
    const qOn = isFav(qKeyForSpec(buildQuerySpec(isNarrList)));
    sv.classList.toggle('on', qOn);
    sv.textContent = qOn ? '♥ Saved' : '♡ Save query';
  }
  if (isNarrList) {
    const arr = filterNarrators(fold($('#q').value.trim()));
    if ($('#resArea')) $('#resArea').innerHTML = narrListResultsHTML(arr);
    const done = $('.fp-done'); if (done) done.textContent = `Show ${arr.length.toLocaleString('en-US')} narrators`;
    syncDropBadge('[data-fdrop="nrating"]', ratingBadgeText(nf));
    return;
  }
  const F = activeItemFilt();
  const q = $('#q').value.trim();
  const res = evalActivePool(F);
  if (tab === 'recent') {
    const { openRaw, doneRaw } = recentRawLists();
    const openArr = filterItems(openRaw, recFilt, '', 'recent');
    const doneArr = filterItems(doneRaw, recFilt, '', 'recent');
    lastList = openArr.concat(doneArr);
    if ($('#resArea')) $('#resArea').innerHTML = recentResultsHTML(openRaw, doneRaw, openArr, doneArr);
  } else {
    lastList = res;
    if ($('#resArea')) $('#resArea').innerHTML = tab === 'narr' && narrSel ? narrDetailResultsHTML(res) : searchResultsHTML(q, res);
  }
  const done = $('.fp-done'); if (done) done.textContent = `Show ${res.length.toLocaleString('en-US')} results`;
  syncDropBadge('[data-fdrop="rating"]', ratingBadgeText(F));
}
function refreshScoreLive(isNarrList) {
  const syncSaveBtn = () => {
    const sv = $('.fp-save');
    if (!sv) return;
    const qOn = isFav(qKeyForSpec(buildQuerySpec(isNarrList)));
    sv.classList.toggle('on', qOn);
    sv.textContent = qOn ? '♥ Saved' : '♡ Save query';
  };
  if (isNarrList) {
    const arr = filterNarrators(fold($('#q').value.trim()));
    if ($('#resArea')) $('#resArea').innerHTML = narrListResultsHTML(arr);
    const done = $('.fp-done'); if (done) done.textContent = `Show ${arr.length.toLocaleString('en-US')} narrators`;
    syncSaveBtn();
    const hint = $('#scHint');
    if (hint) hint.textContent = (nf.minScore > 0 || nf.maxScore < 5) ? `Showing narrators scored ${nf.minScore.toFixed(1)} – ${nf.maxScore.toFixed(1)} ★` : '0.0 – 5.0 shows all narrators';
    syncDropBadge('[data-fdrop="nscore"]', scoreBadgeText(nf.minScore, nf.maxScore));
    return;
  }
  const F = activeItemFilt();
  const q = $('#q').value.trim();
  const res = evalActivePool(F);
  if (tab === 'recent') {
    const { openRaw, doneRaw } = recentRawLists();
    const openArr = filterItems(openRaw, recFilt, '', 'recent');
    const doneArr = filterItems(doneRaw, recFilt, '', 'recent');
    lastList = openArr.concat(doneArr);
    if ($('#resArea')) $('#resArea').innerHTML = recentResultsHTML(openRaw, doneRaw, openArr, doneArr);
  } else {
    lastList = res;
    if ($('#resArea')) $('#resArea').innerHTML = tab === 'narr' && narrSel ? narrDetailResultsHTML(res) : searchResultsHTML(q, res);
  }
  const done = $('.fp-done'); if (done) done.textContent = `Show ${res.length.toLocaleString('en-US')} results`;
  syncSaveBtn();
  const hint = $('#scHint');
  if (hint) hint.textContent = (F.minScore > 0 || F.maxScore < 5) ? `Showing rated items between ${F.minScore.toFixed(1)} and ${F.maxScore.toFixed(1)} ★` : '0.0 – 5.0 shows all items (set Min > 0.0 to filter)';
  syncDropBadge('[data-fdrop="score"]', scoreBadgeText(F.minScore, F.maxScore));
}

function renderFav() {
  const keys = Object.entries(S.fav).filter(([, v]) => v.on).sort((a, b) => b[1].at - a[1].at).map(([k]) => k);
  const qs = keys.filter(k => k.startsWith('Q:') && S.fav[k] && S.fav[k].spec);
  const ns = keys.filter(k => k.startsWith('N:')).map(k => k.slice(2));
  const fs = keys.filter(k => k.startsWith('F:')).map(k => byPath.get(k.slice(2))).filter(Boolean);
  const gs = keys.filter(k => k.startsWith('G:')).map(k => groups.get(k.slice(2))).filter(Boolean);
  const is = keys.filter(k => !/^[QNFG]:/.test(k)).map(k => itemById.get(k)).filter(Boolean);
  let h = '';
  if (qs.length) h += `<div class="hdr"><h3>Saved queries <span class="small">${qs.length}</span></h3></div><ul class="list">${qs.map(savedQueryRow).join('')}</ul>`;
  if (gs.length) h += '<div class="hdr"><h3>Books</h3></div>' + `<ul class="list">${gs.map(groupRow).join('')}</ul>`;
  if (!keys.length) h = '<p class="msg">No favorites yet. Tap ♡ on any story, book, folder, narrator, or save a filter query.</p>';
  else if (favPool().length) h += `<div class="ctrl small">${shuffleBtn('fav', '🔀 Shuffle all favorites')}</div>`;
  if (ns.length) h += '<div class="hdr"><h3>Narrators</h3></div>' + listHTML(ns, n => narrRow(n, narrators.get(n) || 0));
  if (fs.length) h += '<div class="hdr"><h3>Folders &amp; books</h3></div>' + listHTML(fs, folderRow);
  if (is.length) h += '<div class="hdr"><h3>Stories</h3></div>' + itemsHTML(is, 1e9);
  const bad = Object.entries(S.rate).filter(([, r]) => r.v === -1).sort((a, b) => b[1].at - a[1].at).map(([k]) => k);
  if (bad.length) {
    const lbl = k => k.startsWith('N:') ? '🎙 ' + k.slice(2) : k.startsWith('G:') ? '📚 ' + ((groups.get(k.slice(2)) || {}).title || '?') :
      '🎧 ' + ((itemById.get(k) || {}).title || '?');
    h += `<div class="hdr"><h3>👎 Bad <span class="small">${bad.length}</span></h3><button class="shuf" data-togglebad="1">${showBadList ? 'Hide' : 'Show'}</button></div>`;
    if (showBadList) h += `<ul class="list">${bad.map(k => `<li class="bad-li"><div class="tx"><b>${esc(lbl(k))}</b></div><button class="shuf" data-unbad="${esc(k)}">Restore</button></li>`).join('')}</ul>`;
  }
  view.innerHTML = h; lastList = is;
}

function recentResultsHTML(openRaw, doneRaw, openArr, doneArr) {
  const canClear = hasAnyItemFilter(recFilt, '');
  let h = `<div class="hdr"><h3>Continue listening${openArr.length ? ` <span class="small">${openArr.length.toLocaleString('en-US')}</span>` : ''}</h3>` +
    `<div class="hbtns">${canClear ? '<button class="hdr-reset" data-fresetall="1" type="button">Reset</button>' : ''}` +
    `${openRaw.length ? '<button class="shuf" data-clearrecent="open">Clear</button>' : ''}` +
    `${(openRaw.length || doneRaw.length) ? sortBtn('rsortSel', RSORTS, recFilt.sort) : ''}</div></div>` +
    (openArr.length ? itemsHTML(openArr, 1e9) : `<p class="msg">${openRaw.length && canClear ? 'No in-progress items match this filter.' : 'Nothing in progress yet.'}</p>`);
  if (doneArr.length || (doneRaw.length && canClear)) {
    h += `<div class="hdr"><h3>Recently finished <span class="small">${doneArr.length.toLocaleString('en-US')}</span></h3>` +
      `${doneRaw.length ? '<button class="shuf" data-clearrecent="done">Clear</button>' : ''}</div>` +
      (doneArr.length ? itemsHTML(doneArr, 1e9) : '<p class="msg">No finished items match this filter.</p>');
  }
  h += '<p class="small">✕ only removes an item from this list. It still counts as played, so shuffle will skip it.</p>';
  return h;
}

function renderRecent() {
  const { openRaw, doneRaw, allRaw } = recentRawLists();
  const openArr = filterItems(openRaw, recFilt, '', 'recent');
  const doneArr = filterItems(doneRaw, recFilt, '', 'recent');
  const allRes = filterItems(allRaw, recFilt, '', 'recent');
  view.innerHTML = filterBarHTML(recFilt, allRes) + `<div id="resArea">${recentResultsHTML(openRaw, doneRaw, openArr, doneArr)}</div>`;
  lastList = openArr.concat(doneArr);
}

function rerenderCur() { document.querySelectorAll('ul.list li.cur').forEach(li => li.classList.remove('cur'));
  if (player.item) document.querySelectorAll(`ul.list li[data-it="${player.item.n}"]`).forEach(li => li.classList.add('cur')); }

/* ---------------- spelerweergave ---------------- */
function showMini() {
  const isM = !!(player.item && player.item.kind === 'm');
  $('#mini').hidden = !player.item;
  document.body.classList.toggle('has-mini', !!player.item);
  document.body.classList.toggle('has-mini-m', isM);
  if ($('#miniTempo')) $('#miniTempo').hidden = !isM;
}
function progressUI() {
  const d = audio.duration || 0, t = audio.currentTime || 0;
  $('#miniProg div').style.width = d ? (t / d * 100) + '%' : '0';
  if (!$('#player').hidden && !seeking) { $('#plSeek').value = d ? Math.round(t / d * 1000) : 0; $('#plCur').textContent = fmtT(t); $('#plDur').textContent = fmtT(d); }
}
function renderPlayer() {
  const it = player.item; if (!it) return;
  const playing = !audio.paused;
  const isM = it.kind === 'm';
  const mSub = isM ? [it.style, it.tempo, it.bpm ? it.bpm + ' BPM' : ''].filter(Boolean).join(' · ') : '';
  $('#miniTitle').textContent = it.title;
  $('#miniPlay').textContent = playing ? '❚❚' : '▶︎'; $('#plPlay').textContent = playing ? '❚❚' : '▶︎';
  const hasVisPool = player.queue.length <= 1 && lastList.includes(it) && lastList.filter(isPlayable).length > 1;
  const canNext = !!(nextInQueue() || hasVisPool || (player.shuffle && isM && player.pool && player.pool.length > 1));
  if ($('#miniNext')) $('#miniNext').classList.toggle('dim', !canNext);
  // Music-only Slower / Faster next-track tempo controls (mini-bar + full player)
  if ($('#miniTempo')) {
    $('#miniTempo').hidden = !isM;
    document.body.classList.toggle('has-mini-m', isM);
    if (isM) {
      const qn = player.queuedNext, dir = player.nextTempo, liked = isFav(it.id);
      $('#miniSlower').classList.toggle('on', dir === -1);
      $('#miniFaster').classList.toggle('on', dir === 1);
      if ($('#miniFav')) {
        $('#miniFav').textContent = liked ? '♥' : '♡';
        $('#miniFav').classList.toggle('on', liked);
      }
      const mid = $('#miniTempoMid');
      mid.classList.toggle('queued', !!qn);
      if (qn) {
        const diff = qn.bpm - estBpm(it);
        mid.textContent = `→ ${qn.bpm} (${diff > 0 ? '+' : ''}${diff}) ✕`;
      } else {
        mid.textContent = it.bpm ? `♩ ${it.bpm} BPM` : (it.tempo || '♩ Tempo');
      }
    }
  }
  if ($('#plTempoBox')) {
    $('#plTempoBox').hidden = !isM;
    if (isM) {
      const qn = player.queuedNext, dir = player.nextTempo;
      $('#plSlower').classList.toggle('on', dir === -1);
      $('#plTempoSame').classList.toggle('on', dir === 0);
      $('#plFaster').classList.toggle('on', dir === 1);
      const pv = $('#plNextPreview');
      if (qn) {
        const diff = qn.bpm - estBpm(it);
        pv.innerHTML = `<span class="tn-lbl">Up next: <b>${qn.bpm} BPM (${diff > 0 ? '+' : ''}${diff})</b> · ${esc(qn.title)}</span>` +
          `<button id="plTempoReroll" type="button" title="Pick another track">🔄</button>` +
          `<button id="plTempoGo" type="button" title="Play now">⏭</button>`;
        $('#plTempoReroll').onclick = () => setNextMusicTempo(dir, { reroll: true });
        $('#plTempoGo').onclick = () => playQueuedNext();
      } else {
        pv.innerHTML = `<span class="tn-lbl">Now: <b>${it.bpm ? it.bpm + ' BPM' : (it.tempo || 'Music')}</b> · Tap Slower or Faster to steer next track</span>`;
      }
    }
  }
  $('#plTitle').textContent = it.title;
  const g = it.g, cover = it.cover || (g && g.cover), desc = it.desc || (g && g.desc);
  const pc = $('#plCover');
  if (cover) { const u = coverURL(cover); if (pc.getAttribute('src') !== u) { pc.src = u; pc.onerror = () => pc.hidden = true; } pc.hidden = false; } else { pc.hidden = true; pc.removeAttribute('src'); }
  $('#plInfo').textContent = it.kind === 'm'
    ? [it.style, it.tempo, it.bpm ? '♩ ' + it.bpm + ' BPM' : '', it.series ? '💿 ' + it.series : '', it.author || '', it.year || ''].filter(Boolean).join(' · ')
    : [g && g.title !== it.title ? '📚 ' + g.title : '', it.author || (g && g.author) || '', it.series || '', it.year || (g && g.year) || ''].filter(Boolean).join(' · ');
  $('#plDescW').hidden = !desc; $('#plDesc').textContent = desc || '';
  const nk = 'N:' + it.narr, ns = it.narr ? narrScores.get(it.narr) : null;
  $('#plNarrRow').hidden = !it.narr;
  $('#plNarr').textContent = it.narr ? '🎙 ' + it.narr + (ns && ns.avg > 0 ? ' · ★ ' + fmtSc(ns.avg) : '') + (rateOf(nk) === -1 ? ' 👎' : '') : '';
  $('#plNarrFav').textContent = isFav(nk) ? '♥' : '♡'; $('#plNarrFav').classList.toggle('on', isFav(nk));
  $('#plRate').innerHTML = voteHTML(it.id, catScoreOf(it), catCountOf(it), '', nsfwOf(it));
  $('#miniSub').textContent = (player.shuffle ? '🔀 ' : '') + (it.narr || mSub || it.author || it.f.name);
  const fIc = topicIcon(it.f.parts[0]) || '📁';
  $('#plFolder').textContent = fIc + ' ' + it.f.p;
  $('#plTags').textContent = it.tags.map(t => { const ic = subjIcon(t); return (ic ? ic + ' ' : '') + t; }).join(' · ');
  $('#plSpeed').textContent = speed + '×';
  const sl = SLEEPS[sleepIdx];
  $('#plSleep').textContent = sl === 0 ? 'Sleep timer off' : sl === -1 ? 'Stop after track' : `Stop in ${Math.max(1, Math.round((player.sleepAt - Date.now()) / 60000))} min`;
  $('#plFav').textContent = isFav(it.id) ? '♥' : '♡'; $('#plFav').classList.toggle('on', isFav(it.id));
  $('#plScript').hidden = !it.script;
  const sm = player.shuffle || 'off';
  $('#plShuf').textContent = (SHUF_MODES.find(m => m[0] === sm) || SHUF_MODES[0])[1];
  $('#plShuf').classList.toggle('sel', !!player.shuffle);
  $('#plQueue').textContent = player.shuffle === 'inbook' ? `🔀 Shuffling chapters of "${it.g ? it.g.title : ''}"` :
    player.shuffle === 'story' ? (it.kind === 'm' ? `🎵 Shuffling ${player.queue.length} tracks` : '🔀 Shuffling unplayed tracks') :
    player.shuffle ? '🔀 By book: books stay intact, unplayed only' :
    it.g && player.queue === it.g.items ? `Part ${player.qi + 1} of ${it.g.items.length} · "${it.g.title}"` :
    player.queue.length > 1 ? `Track ${player.qi + 1} of ${player.queue.length} in folder` : '';
  progressUI();
}
let seeking = false;

/* ---------------- gebeurtenissen ---------------- */
document.addEventListener('click', e => {
  if (openDrop && !e.target.closest('.fwrap')) {
    openDrop = null;
    const panel = $('.fpanel'); if (panel) panel.remove();
    document.querySelectorAll('.fbtn.open').forEach(b => { b.classList.remove('open'); const c = b.querySelector('.chev'); if (c) c.textContent = '▾'; });
  }
  const t = e.target.closest('[data-fdrop],[data-fclose],[data-freset],[data-fresetall],[data-fsaveq],[data-editq],[data-shufq],[data-openq],[data-fpreset],[data-fkind],[data-ftopic],[data-ftag],[data-ftagmode],[data-mstyle],[data-mtempo],[data-mview],[data-malb],[data-playmalb],[data-shufmalb],[data-fdur],[data-flike],[data-dstick],[data-nflike],[data-nfreset],[data-nfresetall],[data-togglebad],[data-unbad],[data-shufgrp],[data-grp],[data-playgrp],[data-unrecentg],[data-nmin],[data-unrecent],[data-clearrecent],[data-done],[data-rate],[data-shuffle],[data-fav],[data-it],[data-folder],[data-narr],[data-more],[data-playfolder]');
  if (!t) return;
  if (t.dataset.fdrop !== undefined) {
    const k = t.dataset.fdrop;
    openDrop = openDrop === k ? null : k;
    const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.fclose !== undefined) { openDrop = null; const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.freset !== undefined) { resetOneDrop(activeItemFilt(), t.dataset.freset); limit = 150; const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.fresetall !== undefined) { resetAllItemFilt(activeItemFilt()); openDrop = null; limit = 150; render(); return; }
  if (t.dataset.fsaveq !== undefined) {
    const { saved } = toggleSaveQuery(t.dataset.fsaveq === 'narr');
    t.classList.toggle('on', saved);
    t.textContent = saved ? '♥ Saved' : '♡ Save query';
    toast(saved ? '♥ Query saved to Favorites' : 'Removed query from Favorites');
    return;
  }
  if (t.dataset.openq !== undefined) { applySavedQuery(t.dataset.openq); return; }
  if (t.dataset.shufq !== undefined) {
    e.stopPropagation();
    const entry = S.fav[t.dataset.shufq];
    if (entry && entry.spec) shuffle(evalSavedQuery(entry.spec));
    return;
  }
  if (t.dataset.editq !== undefined) {
    e.stopPropagation();
    const k = t.dataset.editq, entry = S.fav[k];
    if (!entry || !entry.spec) return;
    const d = describeSavedQuery(entry.spec, '');
    const nv = prompt('Name for saved query (leave blank for automatic name):', entry.name || d.autoTitle);
    if (nv === null) return;
    const clean = nv.trim();
    entry.name = clean === d.autoTitle ? '' : clean;
    entry.at = Date.now();
    touch();
    const y = scrollY; render(); scrollTo(0, y);
    return;
  }
  if (t.dataset.fpreset !== undefined) {
    const F = activeItemFilt();
    if (t.dataset.fpreset === 'music') {
      F.kinds = new Set(['m']); F.topics = new Set(['7 Music']);
    } else {
      F.kinds = new Set(['a']); F.topics = defaultSearchTopics();
      if (F.mStyles) F.mStyles.clear();
      if (F.mTempos) F.mTempos.clear();
    }
    openDrop = null; limit = 150; render(); scrollTo(0, 0); return;
  }
  if (t.dataset.fkind !== undefined) {
    const F = activeItemFilt(), k = t.dataset.fkind;
    if (F.kinds.has(k)) F.kinds.delete(k);
    else {
      F.kinds.add(k);
      if (k === 'm' && F.topics.size > 0 && !F.topics.has('7 Music')) F.topics.add('7 Music');
    }
    if (!isMusicFocus(F)) { if (F.mStyles) F.mStyles.clear(); if (F.mTempos) F.mTempos.clear(); }
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.ftopic !== undefined) {
    const F = activeItemFilt(), k = t.dataset.ftopic;
    if (F.topics.has(k)) {
      F.topics.delete(k);
      if (k === '7 Music' && F.kinds.has('m') && F.kinds.size > 1) F.kinds.delete('m');
    } else {
      F.topics.add(k);
      if (k === '7 Music' && F.kinds.size > 0 && !F.kinds.has('m')) F.kinds.add('m');
    }
    if (!isMusicFocus(F)) { if (F.mStyles) F.mStyles.clear(); if (F.mTempos) F.mTempos.clear(); }
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.mstyle !== undefined) {
    const F = activeItemFilt(), st = t.dataset.mstyle;
    if (!st) F.mStyles.clear();
    else F.mStyles.has(st) ? F.mStyles.delete(st) : F.mStyles.add(st);
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.mtempo !== undefined) {
    const F = activeItemFilt(), tp = t.dataset.mtempo;
    if (!tp) F.mTempos.clear();
    else F.mTempos.has(tp) ? F.mTempos.delete(tp) : F.mTempos.add(tp);
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.mview !== undefined) {
    musicView = t.dataset.mview; LS.set('lb_mview', musicView);
    const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.malb !== undefined) {
    const fp = t.dataset.malb;
    openMusicAlbums.has(fp) ? openMusicAlbums.delete(fp) : openMusicAlbums.add(fp);
    const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.playmalb !== undefined) {
    e.stopPropagation();
    const fp = t.dataset.playmalb, list = lastList.filter(x => x.f.p === fp);
    const q = list.length ? list : ((musicAlbums.get(fp) || {}).items || []);
    if (q.length) { player.shuffle = false; play(q[0], q, true); }
    return;
  }
  if (t.dataset.shufmalb !== undefined) {
    e.stopPropagation();
    const fp = t.dataset.shufmalb, list = lastList.filter(x => x.f.p === fp);
    const q = list.length ? list : ((musicAlbums.get(fp) || {}).items || []);
    if (q.length) shuffle(q, 'story');
    return;
  }
  if (t.dataset.ftag !== undefined) {
    const F = activeItemFilt(), k = t.dataset.ftag.toLowerCase();
    F.tags.has(k) ? F.tags.delete(k) : F.tags.add(k);
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.ftagmode !== undefined) {
    const F = activeItemFilt(); F.tagAll = !F.tagAll;
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.fdur !== undefined) {
    const F = activeItemFilt(), k = t.dataset.fdur;
    F.durs.has(k) ? F.durs.delete(k) : F.durs.add(k);
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.flike !== undefined) {
    const F = activeItemFilt(), k = t.dataset.flike;
    if (F.likes.has(k)) F.likes.delete(k);
    else {
      F.likes.add(k);
      if (k === 'notdone') F.likes.delete('done');
      if (k === 'done') F.likes.delete('notdone');
    }
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.dstick !== undefined) {
    const ctx = t.dataset.dsctx;
    if (ctx !== 'item' && ctx !== 'narr') return;
    const v = Math.max(1, Math.min(5, +t.dataset.dstick || 1));
    const isNarr = ctx === 'narr';
    const tgt = isNarr ? nf : activeItemFilt();
    const dMin = Math.abs(v - tgt.minNsfw), dMax = Math.abs(v - tgt.maxNsfw);
    if (dMin < dMax || (dMin === dMax && v < tgt.minNsfw)) tgt.minNsfw = Math.min(v, tgt.maxNsfw);
    else tgt.maxNsfw = Math.max(v, tgt.minNsfw);
    syncDualSliderDOM(t.closest('.ds-box'), tgt.minNsfw, tgt.maxNsfw);
    limit = 150;
    refreshRatingLive(isNarr);
    return;
  }
  if (t.dataset.nflike !== undefined) {
    const k = t.dataset.nflike;
    nf.likes.has(k) ? nf.likes.delete(k) : nf.likes.add(k);
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.nfreset !== undefined) {
    const w = t.dataset.nfreset;
    if (w === 'nstories') nf.min = 0;
    else if (w === 'nscore') { nf.minScore = 0; nf.maxScore = 5; }
    else if (w === 'nrating') { nf.likes.clear(); nf.minNsfw = 1; nf.maxNsfw = 5; }
    limit = 150; const y = scrollY; render(); scrollTo(0, y); return;
  }
  if (t.dataset.nfresetall !== undefined) {
    nf.min = 0; nf.minScore = 0; nf.maxScore = 5; nf.likes.clear(); nf.minNsfw = 1; nf.maxNsfw = 5; openDrop = null;
    limit = 150; render(); return;
  }
  if (t.dataset.togglebad !== undefined) { showBadList = !showBadList; const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.unbad !== undefined) { S.rate[t.dataset.unbad] = { v: 0, at: Date.now() }; touch(); const y = scrollY; render(); scrollTo(0, y); toast('Restored'); return; }
  if (t.dataset.shufgrp !== undefined) {
    const g = groups.get(t.dataset.shufgrp); if (!g) return;
    let q = rnd(g.items.filter(x => okItem(x) && !listened(x)));
    if (!q.length) { if (!confirm('You already played all chapters. Shuffle all chapters anyway?')) return; q = rnd(g.items.slice()); }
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
  if (t.dataset.nmin !== undefined) { nf.min = +t.dataset.nmin; limit = 150; const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.unrecent !== undefined) {
    e.stopPropagation();
    const p = S.pos[t.dataset.unrecent];
    if (p) { p.hidden = true; p.at = Date.now(); touch(); }
    render(); return;
  }
  if (t.dataset.clearrecent !== undefined) {
    const done = t.dataset.clearrecent === 'done';
    if (!confirm(done ? 'Clear "Recently finished" list?' : 'Clear "Continue listening" list? Your playback positions will be kept.')) return;
    const now = Date.now();
    for (const p of Object.values(S.pos)) if (!p.hidden && !!p.done === done) { p.hidden = true; p.at = now; }
    touch(); render(); return;
  }
  if (t.dataset.done !== undefined) {
    e.stopPropagation();
    const nv = toggleDone(t.dataset.done);
    if (!$('#player').hidden) renderPlayer();
    else { const y = scrollY; render(); scrollTo(0, y); }
    toast(nv ? 'Marked as done' : 'Marked as unread');
    return;
  }
  if (t.dataset.rate !== undefined) {
    e.stopPropagation();
    const i = t.dataset.rate.lastIndexOf('|');
    const key = t.dataset.rate.slice(0, i), v = +t.dataset.rate.slice(i + 1);
    if (v === -1 && player.item && player.item.id === key && rateOf(key) !== -1) {
      banCurrentTrack();
      return;
    }
    const before = rateOf(key), beforeFav = isFav(key);
    setRate(key, v);
    const redraw = () => { if (!$('#player').hidden) renderPlayer(); else { const y = scrollY; render(); scrollTo(0, y); } };
    if (v === -1 && rateOf(key) === -1) {
      toast(key.startsWith('N:') ? 'Narrator marked bad: hidden from search and shuffle.' : 'Marked bad: hidden from search and shuffle.', 7000,
        ['Undo', () => { S.rate[key] = { v: before, at: Date.now() }; if (beforeFav) S.fav[key] = { on: true, at: Date.now() }; touch(); redraw(); toast('Restored'); }]);
    }
    redraw();
    return;
  }
  if (t.dataset.shuffle !== undefined) { openDrop = null; shuffle(shufflePool(t.dataset.shuffle)); return; }
  if (t.dataset.fav !== undefined) {
    e.stopPropagation(); const fk = t.dataset.fav, on = toggleFav(fk);
    if (!on && fk.startsWith('Q:') && tab === 'fav') {
      toast('Removed saved query', 5000, ['Undo', () => { toggleFav(fk); render(); }]);
    }
    if (!$('#player').hidden) { renderPlayer(); return; }
    if (t.classList.contains('likebtn') || tab === 'fav' || filt.likes.size || nf.likes.size || ndf.likes.size || recFilt.likes.size || filt.sort === 'pscore' || recFilt.sort === 'pscore') {
      const y = scrollY; render(); scrollTo(0, y); return;
    }
    t.classList.toggle('on', on); t.textContent = t.textContent.includes('Favorite') ? (on ? '♥ Favorite' : '♡ Favorite') : (on ? '♥' : '♡');
    return;
  }
  if (t.dataset.it !== undefined) { openDrop = null; const it = items[+t.dataset.it]; openItem(it, itemQueue(it)); return; }
  if (t.dataset.folder !== undefined) { openDrop = null; pushState(); tab = 'browse'; browsePath = t.dataset.folder; limit = 150; render(); scrollTo(0, 0); return; }
  if (t.dataset.narr !== undefined) { openDrop = null; pushState(); tab = 'narr'; narrSel = t.dataset.narr; limit = 150; render(); scrollTo(0, 0); return; }
  if (t.dataset.more) { limit += 300; render(); return; }
  if (t.dataset.playfolder !== undefined) {
    const f = byPath.get(t.dataset.playfolder); const aud = folderQueue(f.items[0] || { f });
    const lastId = (S.last['F:' + f.p] || {}).id;
    const it = aud.find(x => x.id === lastId && !(S.pos[x.id] || {}).done) || aud.find(x => !(S.pos[x.id] || {}).done) || aud[0];
    if (it) { player.shuffle = false; play(it, aud, true); }
  }
});

document.addEventListener('focusin', e => {
  if (e.target.classList && e.target.classList.contains('sc-in')) setTimeout(() => e.target.select(), 0);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.classList && el.classList.contains('ds-in') && (el.dataset.dsctx === 'item' || el.dataset.dsctx === 'narr')) {
    const isNarr = el.dataset.dsctx === 'narr';
    const tgt = isNarr ? nf : activeItemFilt();
    const v = Math.max(1, Math.min(5, Math.round(parseFloat(el.value || '1'))));
    if (el.dataset.dsrole === 'min') {
      tgt.minNsfw = v;
      if (tgt.maxNsfw < v) tgt.maxNsfw = v;
    } else {
      tgt.maxNsfw = v;
      if (tgt.minNsfw > v) tgt.minNsfw = v;
    }
    syncDualSliderDOM(el.closest('.ds-box'), tgt.minNsfw, tgt.maxNsfw);
    limit = 150;
    refreshRatingLive(isNarr);
    return;
  }
  if (el.id === 'subjSearch') {
    subjQuery = el.value;
    const F = activeItemFilt();
    const res = evalActivePool(F);
    const grid = $('#subjGrid'); if (grid) grid.innerHTML = subjectButtonsHTML(res, F);
    return;
  }
  if (el.id === 'scMinIn' || el.id === 'scMaxIn' || el.id === 'scRange') {
    const isNarr = !!el.dataset.nsc;
    const tgt = isNarr ? nf : activeItemFilt();
    if (el.id === 'scRange') {
      tgt.minScore = Math.min(5, Math.max(0, Math.round(parseFloat(el.value || '0') * 10) / 10));
      if (tgt.maxScore < tgt.minScore) { tgt.maxScore = tgt.minScore; if ($('#scMaxIn')) $('#scMaxIn').value = tgt.maxScore.toFixed(1); }
      if ($('#scMinIn')) $('#scMinIn').value = tgt.minScore.toFixed(1);
    } else {
      const raw = el.value.replace(',', '.').trim();
      if (raw !== '' && !/^\d*\.?\d*$/.test(raw)) return;
      const isMax = el.id === 'scMaxIn';
      let v = raw === '' ? (isMax ? 5 : 0) : parseFloat(raw);
      if (!isFinite(v)) return;
      v = Math.min(5, Math.max(0, Math.round(v * 10) / 10));
      if (isMax) tgt.maxScore = v;
      else { tgt.minScore = v; if ($('#scRange')) $('#scRange').value = v; }
    }
    limit = 150;
    refreshScoreLive(isNarr);
  }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'scMinIn' || el.id === 'scMaxIn') {
    const isNarr = !!el.dataset.nsc;
    const tgt = isNarr ? nf : activeItemFilt();
    if (tgt.minScore > tgt.maxScore) { const tmp = tgt.minScore; tgt.minScore = tgt.maxScore; tgt.maxScore = tmp; }
    if ($('#scMinIn')) $('#scMinIn').value = tgt.minScore.toFixed(1);
    if ($('#scMaxIn')) $('#scMaxIn').value = tgt.maxScore.toFixed(1);
    if ($('#scRange')) $('#scRange').value = tgt.minScore;
    refreshScoreLive(isNarr);
    return;
  }
  if (el.id === 'sortSel') { filt.sort = el.value; LS.set('lb_sort2', filt.sort); limit = 150; render(); }
  if (el.id === 'bsortSel') { browseSort = el.value; LS.set('lb_bsort', browseSort); limit = 150; render(); }
  if (el.id === 'nsortSel') { nf.sort = el.value; LS.set('lb_nsort', nf.sort); limit = 150; render(); }
  if (el.id === 'ndsortSel') { ndf.sort = el.value; LS.set('lb_ndsort', ndf.sort); limit = 150; render(); }
  if (el.id === 'rsortSel') { recFilt.sort = el.value; LS.set('lb_rsort', recFilt.sort); limit = 150; render(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && openDrop) { openDrop = null; render(); }
});
function pushState() { stack.push({ tab, browsePath, narrSel, q: $('#q').value, y: scrollY }); }
$('#backBtn').onclick = () => { const s = stack.pop(); if (!s) return; openDrop = null; tab = s.tab; browsePath = s.browsePath; narrSel = s.narrSel; $('#q').value = s.q; render(); scrollTo(0, s.y); };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  openDrop = null;
  if (tab === b.dataset.tab) { if (tab === 'browse') browsePath = ''; if (tab === 'narr') narrSel = null; }
  stack.length = 0; tab = b.dataset.tab; limit = 150; render(); scrollTo(0, 0);
});
let qT;
$('#q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { openDrop = null; if (tab !== 'narr' || narrSel) { tab = 'search'; narrSel = null; } limit = 150; render(); }, 220); });
$('#mini').onclick = e => { if (e.target.closest('.mctrl,.mtempo')) return; $('#player').hidden = false; renderPlayer(); };
$('#miniPrev').onclick = e => { e.stopPropagation(); prevTrack(); };
$('#miniPlay').onclick = e => { e.stopPropagation(); audio.paused ? audio.play() : audio.pause(); };
$('#miniNext').onclick = e => { e.stopPropagation(); nextTrack(); };
if ($('#miniBad')) $('#miniBad').onclick = e => { e.stopPropagation(); banCurrentTrack(); };
if ($('#miniFav')) $('#miniFav').onclick = e => { e.stopPropagation(); likeCurrentTrack(); };
if ($('#miniSlower')) $('#miniSlower').onclick = e => { e.stopPropagation(); setNextMusicTempo(-1, { tapAgainPlays: true }); };
if ($('#miniFaster')) $('#miniFaster').onclick = e => { e.stopPropagation(); setNextMusicTempo(1, { tapAgainPlays: true }); };
if ($('#miniTempoMid')) $('#miniTempoMid').onclick = e => {
  e.stopPropagation();
  if (player.queuedNext) setNextMusicTempo(0);
  else { $('#player').hidden = false; renderPlayer(); }
};
if ($('#plSlower')) $('#plSlower').onclick = () => setNextMusicTempo(-1, { tapAgainPlays: true });
if ($('#plTempoSame')) $('#plTempoSame').onclick = () => setNextMusicTempo(0);
if ($('#plFaster')) $('#plFaster').onclick = () => setNextMusicTempo(1, { tapAgainPlays: true });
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
$('#plFav').onclick = () => { likeCurrentTrack(); };
$('#plScript').onclick = () => { if (player.item && player.item.script) window.open(`https://drive.google.com/file/d/${player.item.script}/view`, '_blank'); };
$('#plDrive').onclick = () => { if (player.item) window.open(`https://drive.google.com/file/d/${player.item.id}/view`, '_blank'); };
$('#plNarr').onclick = () => { if (!player.item || !player.item.narr) return; openDrop = null; $('#player').hidden = true; pushState(); tab = 'narr'; narrSel = player.item.narr; render(); scrollTo(0, 0); };
$('#plShuf').onclick = () => {
  if (!player.item) return;
  const order = SHUF_MODES.map(m => m[0]).filter(m => m !== 'inbook' || (player.item.g && grouping()));
  const cur = order.indexOf(player.shuffle || 'off');
  setShuffleMode(order[(cur + 1) % order.length]);
};
$('#plNarrFav').onclick =() => { if (player.item && player.item.narr) { toggleFav('N:' + player.item.narr); renderPlayer(); } };
$('#setBad').onchange = e => { LS.set('lb_showbad', e.target.checked); render(); };
$('#setGroup').onchange = e => { LS.set('lb_group', e.target.checked); render(); };
$('#setIconTags').onchange = e => { LS.set('lb_icontags', e.target.checked); render(); };
$('#setHideDone').onchange = e => {
  LS.set('lb_hidedone', e.target.checked);
  if (e.target.checked) { filt.likes.add('notdone'); filt.likes.delete('done'); }
  else filt.likes.delete('notdone');
  render();
};
$('#plFolder').onclick =() => { if (!player.item) return; openDrop = null; $('#player').hidden = true; pushState(); tab = 'browse'; browsePath = player.item.f.p; render(); scrollTo(0, 0); };
setInterval(() => { if (!$('#player').hidden && player.sleepAt) renderPlayer(); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { savePos(true); if (dirty) sync().catch(() => {}); } });

/* instellingen */
$('#setBtn').onclick = () => { $('#settings').hidden = false; $('#setAuto').checked = LS.get('lb_auto', true); $('#setBad').checked = LS.get('lb_showbad', false); $('#setGroup').checked = grouping(); $('#setIconTags').checked = iconTags(); $('#setHideDone').checked = LS.get('lb_hidedone', false);
  $('#setSecret').value = ''; $('#setSecret').placeholder = LS.get('lb_secret') ? 'Client secret saved' : 'Client secret (optional)';
  const ex = Auth.exp();
  $('#setStatus').textContent = (Auth.token() ? `Connected, token valid until ${new Date(ex).toLocaleTimeString('en-GB')}` : 'Not connected') +
    (Auth.canRefresh() ? ' · stays signed in' : ' · no client secret') + ` · ${items.length.toLocaleString('en-US')} items in index` +
    (swOk ? '' : ' · service worker inactive'); };
$('#setClose').onclick = () => { $('#settings').hidden = true; };
$('#setAuto').onchange = e => LS.set('lb_auto', e.target.checked);
$('#setSaveSecret').onclick = () => { const v = $('#setSecret').value.trim(); if (!v) { toast('Paste your client secret first'); return; } LS.set('lb_secret', v); Auth.login(); };
$('#setDelSecret').onclick = () => { LS.del('lb_secret'); LS.del('lb_rt'); toast('Client secret cleared'); $('#setBtn').onclick(); };
$('#setReindex').onclick = async () => { $('#settings').hidden = true; await start(true); };
$('#setSync').onclick = () => sync().then(() => toast('Synced')).catch(e => toast('Sync failed: ' + e.message, 5000));
$('#setLogin').onclick = () => Auth.login();
$('#setLogout').onclick = () => Auth.logout();
function diag(m) { $('#setDiag').textContent += m + '\n'; }

function needLoginBanner() {
  if (DEV || document.querySelector('.login')) return;
  const d = document.createElement('div');
  d.className = 'login';
  d.innerHTML = '<p class="small">Your Google Drive session expired.</p><button>Reconnect</button>';
  d.querySelector('button').onclick = () => Auth.login();
  view.prepend(d);
}

/* ---------------- opstarten ---------------- */
let swOk = false;
const DEV = location.hostname === 'localhost' && new URLSearchParams(location.search).has('dev');

async function loadPlayDecks(force = false) {
  if (DEV) {
    const r = await fetch('../luisterapp-index/play_decks.json.gz');
    if (!r.ok) throw new Error('play_decks not found');
    return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
  }
  const cache = await caches.open('lb-data');
  try {
    const q = encodeURIComponent("name='play_decks.json.gz' and trashed=false");
    const r = await api(`drive/v3/files?q=${q}&fields=files(id,modifiedTime)&pageSize=5`);
    const files = (await r.json()).files || [];
    if (!files.length) throw new Error('no play_decks on Drive');
    files.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    const key = new Request('./__pdeck/' + files[0].id + '/' + encodeURIComponent(files[0].modifiedTime));
    let resp = !force && await cache.match(key);
    if (!resp) {
      const d = await api(`drive/v3/files/${files[0].id}?alt=media`);
      const buf = await d.arrayBuffer();
      for (const k of await cache.keys()) if (k.url.includes('/__pdeck/')) await cache.delete(k);
      await cache.put(key, new Response(buf));
      resp = new Response(buf);
    }
    return JSON.parse(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).text());
  } catch (e) {
    const old = (await cache.keys()).find(k => k.url.includes('/__pdeck/'));
    if (old) {
      const resp = await cache.match(old);
      if (resp) {
        try { return JSON.parse(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).text()); }
        catch { return await resp.json(); }
      }
    }
    throw e;
  }
}

window.LBApp = {
  loadPlayDecks,
  hasDrive: () => !!(DEV || Auth.token() || Auth.canRefresh()),
  openPlay() { openDrop = null; stack.length = 0; tab = 'play'; render(); },
  openBookPage(bookId, page, title) {
    let it = itemById.get(bookId);
    const rd = (typeof Reader !== 'undefined' && Reader) || window.Reader;
    if (!it && rd && (DEV || Auth.token() || Auth.canRefresh())) {
      it = { id: bookId, title: title || 'eBook', ext: 'pdf', kind: 'b', cscore: 0, ccount: 0, nsfw: 0, f: { parts: [] } };
    }
    if (it && rd) { rd.open(it, { page: +page || 1 }); return true; }
    if (Auth.token() || Auth.canRefresh()) { window.open(`https://drive.google.com/file/d/${encodeURIComponent(bookId)}/view`, '_blank'); return true; }
    toast('Connect Google Drive on the main phone to open the full source eBook.', 4000);
    return false;
  },
  musicSummary() {
    const allM = items.filter(x => x.kind === 'm' && !isBagger(x));
    const it = player.item && player.item.kind === 'm' ? player.item : null;
    return {
      total: allM.length,
      styles: musicStyles.map(st => ({ name: st, icon: subjIcon(st) || '🎵', count: allM.filter(x => x.style === st).length })),
      tempos: MUSIC_TEMPOS.map(([k, lbl]) => ({ key: k, label: lbl, count: allM.filter(x => x.tempo === k).length })),
      countFor: (st, tp) => allM.filter(x => (!st || x.style === st) && (!tp || x.tempo === tp)).length,
      now: it ? {
        title: it.title, style: it.style, tempo: it.tempo, bpm: it.bpm, album: it.series || '', paused: audio.paused,
        liked: isFav(it.id),
        nextTempo: player.nextTempo,
        queuedNext: player.queuedNext ? { title: player.queuedNext.title, bpm: player.queuedNext.bpm } : null
      } : null
    };
  },
  setMusicTempo(dir, opts = {}) { return setNextMusicTempo(dir, opts); },
  likeCurrentMusic() { return likeCurrentTrack(); },
  banCurrentMusic() { return banCurrentTrack(); },
  playMusicMix(opts = {}) {
    const pool = items.filter(x => x.kind === 'm' && !isBagger(x) && (!opts.style || x.style === opts.style) && (!opts.tempo || x.tempo === opts.tempo));
    if (!pool.length) { toast('No matching music tracks found.', 3000); return 0; }
    shuffle(pool, 'story');
    return pool.length;
  },
  toggleAudio() {
    if (!player.item) return false;
    if (audio.paused) audio.play().catch(() => {}); else audio.pause();
    return !audio.paused;
  },
  prevMusicTrack() { prevTrack(); },
  nextMusicTrack() { nextTrack(); },
  openMusicTab(opts = {}) {
    openDrop = null; stack.length = 0; tab = 'search';
    filt.kinds = new Set(['m']); filt.topics = new Set(['7 Music']);
    filt.mStyles.clear(); filt.mTempos.clear();
    if (opts.style) filt.mStyles.add(opts.style);
    if (opts.tempo) filt.mTempos.add(opts.tempo);
    limit = 150; render(); scrollTo(0, 0);
  }
};

async function start(forceIndex) {
  const playBoot = /^#(pair|role|swipe|quiz|prof|tip)=/.test(location.hash) || !!(window.LBPlay && window.LBPlay.checkBootHash && window.LBPlay.checkBootHash());
  if (playBoot) tab = 'play';
  if (DEV) { // alleen lokaal testen van de weergave: index van schijf, geen Drive
    const r = await fetch('../luisterapp-index/' + (new URLSearchParams(location.search).get('idx') || CFG.indexName));
    buildModel(JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()));
    render(); return;
  }
  if (!CFG.clientId) { view.innerHTML = '<p class="msg">Not configured: set clientId in config.js.</p>'; return; }
  if (!Auth.token() && !Auth.canRefresh()) {
    if (playBoot || LS.get('lb_play_pair')) { tab = 'play'; render(); return; }
    view.innerHTML = '<div class="login"><h2>Luisterbieb</h2><p class="small">Connect your Google Drive to open your library, or tap 🎲 Play below.</p><button id="loginBtn">Connect with Google</button></div>';
    $('#loginBtn').onclick = () => Auth.login();
    return;
  }
  if (tab === 'play') render(); else view.innerHTML = '<p class="msg">Loading library…</p>';
  try {
    const idx = await loadIndex(forceIndex);
    buildModel(idx);
  } catch (e) {
    if (e instanceof NeedLogin) { LS.del('lb_at'); return start(); }
    if (tab !== 'play') view.innerHTML = `<p class="msg">Could not load index.<br><span class="small">${esc(e.message || e)}</span></p>`;
    return;
  }
  sync().then(() => { if (tab === 'fav' || tab === 'recent') render(); }).catch(e => console.warn('sync', e));
  const cur = LS.get('lb_cur');
  const it = cur && itemById.get(cur.id);
  if (it && !player.item) play(it, it.g && grouping() ? it.g.items : folderQueue(it), false);
  render();
}

(async () => {
  await Auth.handleRedirect();
  setupSW().then(v => { swOk = v; }).catch(e => { console.warn('sw', e); swOk = false; });  // niet wachten: alleen nodig voor afspelen
  await start(false);
})();
