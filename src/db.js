// Capa de datos. La usan igual la web y la app Android.
// Modo "cloud": Firebase Realtime Database por REST + streaming (sin librerías).
// Modo "local": solo este dispositivo (pruebas, si no hay DB_URL).
import { CONFIG } from './config.js';

export const DEF = {
  name: 'D´ELEVEL', addr: 'C/ Manuel de Falla 1, Albacete', phone: '686416404',
  iban: 'ES00 0000 0000 0000 0000 0000', holder: 'D´ELEVEL',
  base: 45, incl: 5, extra: 9, maxp: 10, cap: 290,
  tables: Array.from({ length: 16 }, (_, i) => 'Mesa ' + (i + 1)),
  blk: {}, closed: {},
  wh: ['Jack Daniel’s', 'Johnnie Walker', 'Ballantine’s', 'JB', 'Cutty Sark'],
  sf: ['Coca-Cola', 'Coca-Cola Zero', 'Fanta Naranja', 'Sprite', 'Tónica'],
};
const NUM = ['base', 'incl', 'extra', 'maxp', 'cap'];

export const toArr = v => Array.isArray(v) ? v.filter(x => x != null)
  : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]) : [];
export const keyOf = (date, t) => date + '_' + t;

// Firebase devuelve arrays como objetos y omite los vacíos: se normaliza todo aquí.
export function normCfg(c) {
  const o = Object.assign({}, DEF, c || {});
  o.tables = toArr(o.tables); while (o.tables.length < 16) o.tables.push('Mesa ' + (o.tables.length + 1)); o.tables = o.tables.slice(0, 16);
  o.wh = toArr(o.wh); o.sf = toArr(o.sf);
  if (!o.wh.length) o.wh = DEF.wh.slice(); if (!o.sf.length) o.sf = DEF.sf.slice();
  NUM.forEach(k => { o[k] = Number(o[k]) || 0; });
  if (o.incl < 1) o.incl = 1; if (o.maxp < o.incl) o.maxp = o.incl;
  const blk = {}; Object.keys(o.blk || {}).forEach(d => { blk[d] = toArr(o.blk[d]).map(Number); }); o.blk = blk;
  o.closed = o.closed && typeof o.closed === 'object' ? o.closed : {};
  return o;
}
const toRes = (key, r) => { const [date, t] = key.split('_'); return Object.assign({ key, date, t: +t, n: +r.n }, r, { t: +t, n: +r.n, total: +r.total || 0, paid: !!r.paid }); };

const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } },
};

export function createStore() {
  const DB = (CONFIG.DB_URL || '').replace(/\/+$/, '');
  const cloud = !!(DB && CONFIG.API_KEY);
  const subs = new Set();
  const S = { mode: cloud ? 'cloud' : 'local', cfg: normCfg(ls.get('delevel_cfg')), res: [], admin: false, online: true, ready: false };
  let token = '', exp = 0, refresh = '', streams = [], timer = 0, kickT = 0;

  const emit = () => subs.forEach(f => { try { f(S); } catch (e) { console.error(e); } });
  const fail = (status, code) => Object.assign(new Error(code || ('http ' + status)), { status, code });

  // ---------- Modo local ----------
  const L = { load() { return ls.get('delevel_local') || { cfg: {}, res: {} }; }, save(v) { ls.set('delevel_local', v); } };

  // ---------- REST ----------
  async function api(method, path, body) {
    await ensureToken();
    const q = token ? '?auth=' + encodeURIComponent(token) : '';
    let r;
    try { r = await fetch(DB + '/' + path + '.json' + q, { method, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch (e) { S.online = false; throw fail(0, 'NET'); }
    S.online = true;
    if (!r.ok) throw fail(r.status);
    return r.json();
  }
  async function ensureToken() {
    if (!refresh || (token && Date.now() < exp - 60000)) return;
    const r = await fetch(CONFIG.TOKEN_URL + '/v1/token?key=' + CONFIG.API_KEY, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh) });
    if (!r.ok) { await logout(true); throw fail(401, 'SESSION'); }
    const j = await r.json(); setSession(j.id_token, j.refresh_token, j.expires_in);
  }
  function setSession(idToken, refreshToken, secs) {
    const changed = token !== idToken; token = idToken; refresh = refreshToken; exp = Date.now() + (+secs || 3600) * 1000;
    S.admin = true; ls.set('delevel_admin', { refresh });
    if (changed) openStreams();
  }

  // ---------- Carga ----------
  async function load() {
    if (!cloud) {
      const d = L.load(); S.cfg = normCfg(d.cfg);
      S.res = Object.keys(d.res).map(k => toRes(k, d.res[k])); S.ready = true; emit(); return S;
    }
    try {
      let cfg, rows;
      if (S.admin) [cfg, rows] = await Promise.all([api('GET', 'pub/cfg'), api('GET', 'res')]);
      else { const pub = (await api('GET', 'pub')) || {}; cfg = pub.cfg; rows = pub.taken; }
      S.cfg = normCfg(cfg); ls.set('delevel_cfg', cfg || {});
      S.res = Object.keys(rows || {}).map(k => toRes(k, rows[k]));
      ls.set('delevel_snapshot', { res: rows || {}, admin: S.admin });
      S.ready = true;
    } catch (e) {
      S.online = false;
      if (!S.ready) { const sn = ls.get('delevel_snapshot'); if (sn && !sn.admin) { S.res = Object.keys(sn.res || {}).map(k => toRes(k, sn.res[k])); } }
    }
    emit(); return S;
  }
  const kick = () => { clearTimeout(kickT); kickT = setTimeout(load, 250); };

  // ---------- Tiempo real ----------
  function closeStreams() { streams.forEach(s => s.close()); streams = []; }
  function openStreams() {
    closeStreams();
    if (!cloud || typeof EventSource === 'undefined') return;
    const paths = S.admin ? ['pub/cfg', 'res'] : ['pub'];
    paths.forEach(p => {
      const es = new EventSource(DB + '/' + p + '.json' + (token ? '?auth=' + encodeURIComponent(token) : ''));
      es.addEventListener('put', kick); es.addEventListener('patch', kick);
      es.addEventListener('auth_revoked', () => { ensureToken().then(openStreams).catch(() => {}); });
      streams.push(es);
    });
  }
  function start() {
    load().then(() => { if (cloud) openStreams(); });
    clearInterval(timer); timer = setInterval(() => { if (!document.hidden) load(); }, 20000);   // red de seguridad
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
    addEventListener('online', load);
    if (cloud) {
      const a = ls.get('delevel_admin');
      if (a && a.refresh) { refresh = a.refresh; ensureToken().then(() => load()).catch(() => {}); }
    }
  }

  // ---------- Operaciones ----------
  // Crea la reserva de forma atómica: o se guardan "taken" y "res" juntos, o no se guarda nada.
  // Si la mesa ya existe, el servidor rechaza la escritura (permiso denegado) y no hay duplicados.
  async function reserve(rec) {
    const key = keyOf(rec.date, rec.t);
    if (!cloud) {
      const d = L.load(); if (d.res[key]) throw fail(409, 'TAKEN');
      d.res[key] = Object.assign({}, rec, { at: Date.now() }); L.save(d); await load(); return key;
    }
    const at = { '.sv': 'timestamp' };
    const body = { ['pub/taken/' + key]: { n: rec.n, at }, ['res/' + key]: Object.assign({}, rec, { at }) };
    try { await api('PATCH', '', body); }
    catch (e) { if (e.status === 401 || e.status === 403) { await load(); throw fail(e.status, 'TAKEN'); } throw e; }
    await load(); return key;
  }
  async function setPaid(key, paid) {
    if (!cloud) { const d = L.load(); if (d.res[key]) d.res[key].paid = paid; L.save(d); return load(); }
    await api('PUT', 'res/' + key + '/paid', paid); await load();
  }
  async function cancel(key) {
    if (!cloud) { const d = L.load(); delete d.res[key]; L.save(d); return load(); }
    await api('PATCH', '', { ['pub/taken/' + key]: null, ['res/' + key]: null }); await load();
  }
  async function saveCfg(patch) {
    Object.assign(S.cfg, patch); S.cfg = normCfg(S.cfg); ls.set('delevel_cfg', S.cfg);
    if (!cloud) { const d = L.load(); d.cfg = Object.assign(d.cfg || {}, patch); L.save(d); emit(); return; }
    await api('PATCH', 'pub/cfg', patch); emit();
  }
  async function login(email, pass) {
    if (!cloud) { if (pass !== 'admin') throw fail(401, 'BADLOGIN'); S.admin = true; emit(); return; }
    let r;
    try { r = await fetch(CONFIG.AUTH_URL + '/v1/accounts:signInWithPassword?key=' + CONFIG.API_KEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pass, returnSecureToken: true }) }); }
    catch (e) { throw fail(0, 'NET'); }
    if (!r.ok) throw fail(r.status, 'BADLOGIN');
    const j = await r.json(); setSession(j.idToken, j.refreshToken, j.expiresIn); await load();
  }
  async function logout(silent) {
    token = ''; refresh = ''; exp = 0; S.admin = false; ls.set('delevel_admin', null);
    if (cloud) { openStreams(); if (!silent) await load(); }
    emit();
  }

  return {
    state: S, cloud, start, load, reserve, setPaid, cancel, saveCfg, login, logout,
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}

// ---------- Cálculos comunes ----------
export const price = (c, n) => c.base + Math.max(0, n - c.incl) * c.extra;
export const used = (S, d) => S.res.filter(r => r.date === d).reduce((a, r) => a + r.n, 0);
export const taken = (S, d, i) => !!S.cfg.closed[d] || S.res.some(r => r.date === d && r.t === i) || (S.cfg.blk[d] || []).indexOf(i) > -1;
