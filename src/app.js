// Interfaz. Es el MISMO archivo en la web y en la app Android.
import { CONFIG } from './config.js';
import { createStore, price, used, taken, keyOf } from './db.js';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const store = createStore();
const S = store.state;
const C = { date: '', t: -1, n: 5, wh: 0, sf: 0, pay: 'Bizum', done: false };
let tab = 'res', ad = '', cf = null;

function openUrl(url) {
  if (isNative) { try { window.Capacitor.registerPlugin('Browser').open({ url }); return; } catch (e) { /* cae al navegador */ } }
  window.open(url, '_blank', 'noopener');
}

// ---------- Fechas ----------
const ymd = d => d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
function sats() { const a = [], d = new Date(); d.setHours(12, 0, 0, 0); while (d.getDay() !== 6) d.setDate(d.getDate() + 1); for (let i = 0; i < 12; i++) { a.push(ymd(d)); d.setDate(d.getDate() + 7); } return a; }
const fd = s => new Date(s + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

// ---------- Cliente ----------
function say(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; }
function head() {
  const c = S.cfg;
  document.title = c.name + ' · Reserva de mesas'; $('lg').textContent = c.name;
  $('b1').textContent = c.base + '€'; $('b2').textContent = 'Entran ' + c.incl + ' sin pagar entrada';
  $('ad').innerHTML = esc(c.addr) + ' · <b>' + esc(c.phone) + '</b>';
  const t = '<span>Mesa con consumición mínima ' + c.base + '€</span><span>Entran ' + c.incl + ' personas sin pagar entrada</span><span>Aforo ' + c.cap + ' personas</span><span>Reserva por Bizum o transferencia</span>';
  $('mq').innerHTML = t + t;
  $('demo').hidden = store.cloud;
  const sy = $('sync'); sy.hidden = !store.cloud; sy.textContent = S.online ? 'Sincronizado' : 'Sin conexión'; sy.className = 'sync' + (S.online ? '' : ' off');
}
function fillDates() { const o = sats().map(d => '<option value="' + d + '"' + (d === C.date ? ' selected' : '') + '>' + esc(fd(d)) + '</option>').join(''); $('dt').innerHTML = o; }
function draw() {
  const c = S.cfg, d = C.date, u = used(S, d), cl = !!c.closed[d];
  C.n = Math.max(1, Math.min(c.maxp, C.n));
  if (C.t >= 0 && taken(S, d, C.t)) { C.t = -1; C.lost = 'La mesa que habías elegido acaba de ocuparse. Elige otra.'; if (!C.done) say(C.lost); }
  $('af').textContent = cl ? 'Este sábado no hay reservas de mesa.' : 'Aforo: ' + u + ' de ' + c.cap + ' personas reservadas · quedan ' + Math.max(0, c.cap - u);
  $('afb').style.width = Math.min(100, u / Math.max(1, c.cap) * 100) + '%';
  $('tb').innerHTML = c.tables.map((n, i) => { const off = taken(S, d, i); return '<button type="button" class="t' + (C.t === i ? ' sel' : '') + '" data-i="' + i + '"' + (off ? ' disabled' : '') + '><b>' + (i + 1) + '</b>' + esc(n) + '</button>'; }).join('');
  $('wh').innerHTML = c.wh.map((n, i) => '<button type="button" class="o' + (C.wh === i ? ' sel' : '') + '" data-w="' + i + '">' + esc(n) + '</button>').join('');
  $('sf').innerHTML = c.sf.map((n, i) => '<button type="button" class="o' + (C.sf === i ? ' sel' : '') + '" data-s="' + i + '">' + esc(n) + '</button>').join('');
  $('np').textContent = C.n;
  $('pn').textContent = c.incl + ' personas incluidas en la reserva · cada persona extra +' + c.extra + '€ (máximo ' + c.maxp + ' por mesa)';
  $('rm').textContent = C.t < 0 ? '—' : c.tables[C.t]; $('rn').textContent = c.incl; $('rb').textContent = c.base + '€';
  $('rx').textContent = Math.max(0, C.n - c.incl) * c.extra + '€'; $('rt').textContent = price(c, C.n) + '€';
  $('pi').innerHTML = C.pay === 'Bizum'
    ? 'Envía <b>' + price(c, C.n) + '€</b> por Bizum al <b>' + esc(c.phone) + '</b> con tu nombre en el concepto.'
    : 'Transfiere <b>' + price(c, C.n) + '€</b> a <b>' + esc(c.iban) + '</b> (titular ' + esc(c.holder) + ') con tu nombre en el concepto.';
  $('pbz').className = 'o' + (C.pay === 'Bizum' ? ' sel' : ''); $('ptr').className = 'o' + (C.pay !== 'Bizum' ? ' sel' : '');
}
async function reserve() {
  say('');
  const nm = $('nm').value.trim(), tl = $('tl').value.trim(), d = C.date, b = $('go');
  if (C.t < 0) return say(C.lost || 'Elige una mesa.');
  if (nm.length < 3) return say('Escribe tu nombre y apellidos.');
  if (tl.replace(/\D/g, '').length < 9) return say('El teléfono no es válido.');
  b.disabled = true;
  try {
    await store.load(); draw();
    const c = S.cfg;
    if (c.closed[d]) throw 'Ese sábado está cerrado a reservas.';
    if (taken(S, d, C.t)) throw 'Esa mesa acaba de ocuparse. Elige otra.';
    if (used(S, d) + C.n > c.cap) throw 'No queda aforo para ' + C.n + ' personas ese sábado.';
    const rec = { date: d, t: C.t, name: nm, phone: tl, n: C.n, wh: c.wh[C.wh], sf: c.sf[C.sf], pay: C.pay, total: price(c, C.n), paid: false };
    await store.reserve(rec);
    done(rec);
  } catch (e) {
    b.disabled = false; draw();
    say(typeof e === 'string' ? e : e && e.code === 'TAKEN' ? 'Esa mesa acaba de ocuparse. Elige otra.'
      : 'No hay conexión con el servidor. La reserva NO se ha guardado. Inténtalo de nuevo.');
  }
}
function done(r) {
  C.done = true; $('cli').hidden = true; const ok = $('ok'); ok.hidden = false; window.scrollTo(0, 0);
  const c = S.cfg, dest = r.pay === 'Bizum' ? c.phone : c.iban;
  const tx = 'Hola, soy ' + r.name + '. Reserva en ' + c.name + ': ' + fd(r.date) + ', ' + c.tables[r.t] + ', ' + r.n + ' personas, ' + r.wh + ' + ' + r.sf + '. Total ' + r.total + '€ por ' + r.pay + '. Adjunto el justificante.';
  const wa = 'https://wa.me/34' + c.phone.replace(/\D/g, '') + '?text=' + encodeURIComponent(tx);
  const fb = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(CONFIG.WEB_URL);
  ok.innerHTML = '<h2 style="color:var(--lime);font-size:30px">¡Mesa reservada!</h2>'
    + '<div class="row"><span>Día</span><b>' + esc(fd(r.date)) + '</b></div><div class="row"><span>Mesa</span><b>' + esc(c.tables[r.t]) + '</b></div><div class="row"><span>Personas</span><b>' + r.n + '</b></div><div class="row"><span>Bebida</span><b>' + esc(r.wh) + ' + ' + esc(r.sf) + '</b></div>'
    + '<div class="row"><span>A pagar</span><span class="tot">' + r.total + '€</span></div>'
    + '<div class="pay">' + (r.pay === 'Bizum' ? 'Bizum al <b>' + esc(c.phone) + '</b>' : 'Transferencia a <b>' + esc(c.iban) + '</b> · ' + esc(c.holder)) + '<br>Concepto: tu nombre y la mesa.<br><button type="button" class="btn sec sm2" id="cp" style="margin-top:8px">Copiar ' + (r.pay === 'Bizum' ? 'número' : 'IBAN') + '</button></div>'
    + '<p class="sm">La mesa queda confirmada cuando recibamos el pago. Envíanos el justificante por WhatsApp.</p>'
    + '<button type="button" class="btn go" data-open="' + esc(wa) + '">Enviar justificante</button>'
    + '<button type="button" class="btn sec" data-open="' + esc(fb) + '">Compartir en Facebook</button>'
    + '<button type="button" class="btn sec" id="nw">Hacer otra reserva</button>';
  $('cp').onclick = function () { const b = this; try { navigator.clipboard.writeText(dest).then(() => { b.textContent = 'Copiado'; }, () => { b.textContent = 'Cópialo a mano'; }); } catch (e) { b.textContent = 'Cópialo a mano'; } };
  $('nw').onclick = () => { C.done = false; C.t = -1; $('ok').hidden = true; $('cli').hidden = false; $('go').disabled = false; draw(); };
}

// ---------- Panel del local ----------
function adGate(msg) {
  $('cli').hidden = true; $('ok').hidden = true; $('adm').hidden = false;
  $('adm').innerHTML = '<div class="step"><h2>Acceso del local</h2>'
    + '<label for="ae">Correo</label><input id="ae" type="email" autocomplete="username" value="' + esc(CONFIG.ADMIN_EMAIL) + '">'
    + '<label for="pin">Contraseña</label><input id="pin" type="password" autocomplete="current-password">'
    + (store.cloud ? '' : '<p class="sm">Modo prueba: la contraseña es <b>admin</b>.</p>')
    + '<div class="msg" id="pm" role="alert"' + (msg ? '' : ' hidden') + '>' + esc(msg || '') + '</div>'
    + '<button type="button" class="btn" id="pgo">Entrar</button><button type="button" class="btn sec" id="pback">Volver</button></div>';
  $('pback').onclick = () => { $('adm').hidden = true; $('cli').hidden = C.done; $('ok').hidden = !C.done; };
  $('pgo').onclick = async () => {
    const b = $('pgo'); b.disabled = true;
    try { await store.login($('ae').value.trim(), $('pin').value); ad = ad || sats()[0]; adr(); }
    catch (e) { adGate(e.code === 'NET' ? 'Sin conexión. Inténtalo de nuevo.' : 'Correo o contraseña incorrectos.'); }
  };
}
const dsel = () => '<select id="adt" aria-label="Sábado">' + sats().map(d => '<option value="' + d + '"' + (d === ad ? ' selected' : '') + '>' + esc(fd(d)) + '</option>').join('') + '</select>';
const fi = (l, k, num) => '<label for="f_' + k + '">' + l + '</label><input id="f_' + k + '" data-k="' + k + '"' + (num ? ' data-num="1" type="number" min="0" inputmode="numeric"' : '') + ' value="' + esc(S.cfg[k]) + '">';
function adr() {
  const c = S.cfg;
  let h = '<div class="tabs">' + [['res', 'Reservas'], ['mes', 'Mesas'], ['aj', 'Ajustes']].map(x => '<button type="button" class="' + (tab === x[0] ? 'on' : '') + '" data-tab="' + x[0] + '">' + x[1] + '</button>').join('') + '<button type="button" data-out="1">Salir</button></div><div class="msg" id="anote" hidden></div>';
  if (tab === 'res') {
    const L = S.res.filter(r => r.date === ad).sort((a, b) => a.t - b.t);
    h += '<div class="step"><h2>Reservas</h2>' + dsel() + '<p>Aforo reservado: <b>' + used(S, ad) + ' / ' + c.cap + '</b> · Importe: <b>' + L.reduce((a, r) => a + r.total, 0) + '€</b> · Cobrado: <b>' + L.filter(r => r.paid).reduce((a, r) => a + r.total, 0) + '€</b></p>';
    L.forEach(r => {
      h += '<div class="res"><div><b>' + esc(c.tables[r.t]) + '</b> · ' + esc(r.name) + ' <span class="pill ' + (r.paid ? 'ok' : 'pe') + '">' + (r.paid ? 'PAGADA' : 'PENDIENTE') + '</span><br><span class="sm">' + r.n + ' pers · ' + esc(r.wh) + ' + ' + esc(r.sf) + ' · ' + r.total + '€ ' + esc(r.pay) + ' · ' + esc(r.phone) + '</span></div><div class="tr" style="margin:0"><button type="button" class="btn sec sm2" data-pd="' + r.key + '">' + (r.paid ? 'Desmarcar' : 'Marcar pagada') + '</button>'
        + (cf === r.key ? '<button type="button" class="btn sm2 lock" data-cx="' + r.key + '">Confirmar anular</button><button type="button" class="btn sec sm2" data-no="1">No</button>' : '<button type="button" class="btn sec sm2" data-ask="' + r.key + '">Anular</button>') + '</div></div>';
    });
    if (!L.length) h += '<p class="sm">Sin reservas para este sábado.</p>';
    h += '</div>';
  }
  if (tab === 'mes') {
    const cl = !!c.closed[ad];
    h += '<div class="step"><h2>Mesas</h2>' + dsel() + '<button type="button" class="btn sec' + (cl ? ' lock' : '') + '" data-close="1">' + (cl ? 'Sábado cerrado a reservas (pulsa para abrir)' : 'Cerrar este sábado a reservas') + '</button><p class="sm">Cambia el nombre de cada mesa. Bloquear una mesa solo afecta al sábado elegido arriba.</p>';
    c.tables.forEach((n, i) => { const b = (c.blk[ad] || []).indexOf(i) > -1; h += '<div class="tr"><b>' + (i + 1) + '</b><input aria-label="Nombre de la mesa ' + (i + 1) + '" data-arr="tables" data-i="' + i + '" value="' + esc(n) + '"><button type="button" class="btn sec sm2' + (b ? ' lock' : '') + '" data-bk="' + i + '">' + (b ? 'Bloqueada' : 'Bloquear') + '</button></div>'; });
    h += '</div>';
  }
  if (tab === 'aj') {
    h += '<div class="step"><h2>Ajustes</h2>' + fi('Nombre de la discoteca', 'name') + fi('Dirección', 'addr') + fi('Teléfono (también Bizum)', 'phone') + fi('IBAN para transferencias', 'iban') + fi('Titular de la cuenta', 'holder')
      + fi('Precio de la reserva = consumición mínima (€)', 'base', 1) + fi('Personas que entran sin pagar entrada', 'incl', 1) + fi('Precio por cada persona extra (€)', 'extra', 1) + fi('Máximo de personas por mesa', 'maxp', 1) + fi('Aforo máximo del local', 'cap', 1)
      + '<p class="sm">Precio = mínimo + extra × (personas − incluidas).</p>'
      + '<label>Whiskys o destilados (5)</label>' + c.wh.map((n, i) => '<input style="margin-bottom:6px" aria-label="Destilado ' + (i + 1) + '" data-arr="wh" data-i="' + i + '" value="' + esc(n) + '">').join('')
      + '<label>Refrescos (5)</label>' + c.sf.map((n, i) => '<input style="margin-bottom:6px" aria-label="Refresco ' + (i + 1) + '" data-arr="sf" data-i="' + i + '" value="' + esc(n) + '">').join('')
      + '<p class="sm">Los cambios se guardan solos y llegan a la web y a la app al momento.</p></div>';
  }
  $('adm').innerHTML = h;
  const s = $('adt'); if (s) s.onchange = function () { ad = this.value; cf = null; adr(); };
}
function anote(t) { const n = $('anote'); if (n) { n.textContent = t; n.hidden = !t; } }
async function run(p) { try { await p; } catch (e) { anote(e && e.code === 'NET' ? 'Sin conexión: el cambio no se ha guardado.' : 'No se pudo guardar el cambio. Comprueba la sesión y la conexión.'); } }

$('adm').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
  if (D.tab) { tab = D.tab; cf = null; adr(); }
  else if (D.out) { store.logout().then(() => location.reload()); }
  else if (D.pd) { const r = S.res.find(x => x.key === D.pd); if (r) run(store.setPaid(r.key, !r.paid).then(adr)); }
  else if (D.ask) { cf = D.ask; adr(); }
  else if (D.no) { cf = null; adr(); }
  else if (D.cx) { cf = null; run(store.cancel(D.cx).then(adr)); }
  else if (D.bk !== undefined) { const a = (S.cfg.blk[ad] || []).slice(), i = +D.bk, p = a.indexOf(i); p > -1 ? a.splice(p, 1) : a.push(i); run(store.saveCfg({ blk: Object.assign({}, S.cfg.blk, { [ad]: a }) }).then(adr)); }
  else if (D.close) { const cl = Object.assign({}, S.cfg.closed); if (cl[ad]) delete cl[ad]; else cl[ad] = true; run(store.saveCfg({ closed: cl }).then(adr)); }
});
$('adm').addEventListener('change', e => {
  const t = e.target, D = t.dataset;
  if (D.k) run(store.saveCfg({ [D.k]: D.num ? Math.max(0, +t.value || 0) : t.value.trim() }));
  else if (D.arr) { const arr = S.cfg[D.arr].slice(), v = t.value.trim(); if (v) { arr[+D.i] = v; run(store.saveCfg({ [D.arr]: arr })); } else t.value = arr[+D.i]; }
});

// ---------- Arranque ----------
$('dt').onchange = function () { C.date = this.value; C.t = -1; C.lost = ''; say(''); draw(); };
$('tb').onclick = e => { const b = e.target.closest('button[data-i]'); if (b && !b.disabled) { C.t = +b.dataset.i; C.lost = ''; say(''); draw(); } };
$('wh').onclick = e => { const b = e.target.closest('button[data-w]'); if (b) { C.wh = +b.dataset.w; draw(); } };
$('sf').onclick = e => { const b = e.target.closest('button[data-s]'); if (b) { C.sf = +b.dataset.s; draw(); } };
$('mi').onclick = () => { C.n--; draw(); }; $('pl').onclick = () => { C.n++; draw(); };
$('pbz').onclick = () => { C.pay = 'Bizum'; draw(); }; $('ptr').onclick = () => { C.pay = 'Transferencia'; draw(); };
$('go').onclick = reserve;
$('ent').onclick = () => (S.admin ? ($('cli').hidden = $('ok').hidden = true, $('adm').hidden = false, ad = ad || sats()[0], adr()) : adGate());
document.body.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { e.preventDefault(); openUrl(b.dataset.open); } });

store.subscribe(() => {
  const wasN = C.n; head();
  if (wasN < S.cfg.incl && !C.done) C.n = S.cfg.incl;
  draw();
  if (!$('adm').hidden && S.admin) { const a = document.activeElement; if (!(a && a.tagName === 'INPUT')) adr(); }
});
ad = C.date = sats()[0]; C.n = S.cfg.incl; head(); fillDates(); draw();
store.start();

// Web: instalable y con caché sin conexión. En la app Android el código ya va dentro del APK.
if ('serviceWorker' in navigator && !isNative && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// App Android: avisa si hay una versión nueva publicada.
if (isNative && CONFIG.WEB_URL && CONFIG.APK_URL) {
  Promise.all([fetch('version.json').then(r => r.json()), fetch(CONFIG.WEB_URL + 'version.json?' + Date.now()).then(r => r.json())])
    .then(([mine, last]) => { if (last.version && mine.version !== last.version) { const u = $('upd'); u.hidden = false; u.innerHTML = 'Hay una versión nueva de la app (' + esc(last.version) + '). <a href="#" data-open="' + esc(CONFIG.APK_URL) + '">Descargar</a>'; } })
    .catch(() => {});
}
