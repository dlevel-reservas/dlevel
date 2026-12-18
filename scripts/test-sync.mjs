// Prueba de sincronización: dos "dispositivos" (web y app) contra el mismo servidor simulado.
import { createRequire } from 'node:module';
import http from 'node:http';
import { cpSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { extname, join } from 'node:path';
import { startMock } from './mock-firebase.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

execSync('node scripts/build.mjs', { stdio: 'inherit' });
const mock = await startMock(0, 'admin@delevel.es');
const dir = '/tmp/delevel-test-www'; rmSync(dir, { recursive: true, force: true }); cpSync('www', dir, { recursive: true });
writeFileSync(join(dir, 'config.js'), `export const CONFIG={DB_URL:'http://127.0.0.1:${mock.port}',API_KEY:'k',ADMIN_EMAIL:'admin@delevel.es',WEB_URL:'',APK_URL:'',AUTH_URL:'http://127.0.0.1:${mock.port}',TOKEN_URL:'http://127.0.0.1:${mock.port}'};`);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const web = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = join(dir, p); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[extname(f)] || 'text/plain' }); r.end(readFileSync(f)); });
await new Promise(ok => web.listen(0, '127.0.0.1', ok));
const URL_ = 'http://127.0.0.1:' + web.address().port + '/';

let fails = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'OK    ' : 'FALLA ') + name + (extra ? ' · ' + extra : '')); if (!ok) fails++; };
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* reintento */ } await new Promise(r => setTimeout(r, 150)); } return false; };

const browser = await chromium.launch();
const mk = async () => { const ctx = await browser.newContext({ viewport: { width: 400, height: 900 }, serviceWorkers: 'block' }); const p = await ctx.newPage(); p.on('pageerror', e => { console.log('ERROR PAGINA', e.message); fails++; }); await p.goto(URL_); await p.waitForSelector('#tb button'); return { ctx, p }; };
const A = await mk(), B = await mk();       // A = web, B = app Android
const disabled = (p, i) => p.$eval(`#tb button[data-i="${i}"]`, b => b.disabled);
const fill = async (p, i, name) => { await p.click(`#tb button[data-i="${i}"]`); await p.fill('#nm', name); await p.fill('#tl', '600123456'); };

// 1. Reserva desde la web
await fill(A.p, 2, 'Ana García'); await A.p.click('#go');
check('Web: la reserva se confirma', await until(() => A.p.$eval('#ok', e => !e.hidden && /Mesa reservada/.test(e.textContent))));
// 2. Aparece sola en la app, sin recargar
check('App: la mesa 3 pasa a ocupada sin recargar', await until(() => disabled(B.p, 2)));
check('App: el aforo sube a 5', await until(() => B.p.$eval('#af', e => /5 de 290/.test(e.textContent))));
// 3. Sin duplicados: dos dispositivos reservan la misma mesa a la vez
await A.p.click('#nw'); await fill(A.p, 4, 'Luis Pérez'); await fill(B.p, 4, 'Marta Ruiz');
await Promise.all([A.p.click('#go'), B.p.click('#go')]);
await until(() => Object.keys(mock.dump().res || {}).length >= 2); await new Promise(r => setTimeout(r, 600));
const mesa5 = Object.keys(mock.dump().res).filter(k => k.endsWith('_4'));
check('Misma mesa a la vez: solo una reserva guardada', mesa5.length === 1, mesa5.join());
const oks = [await A.p.$eval('#ok', e => !e.hidden), await B.p.$eval('#ok', e => !e.hidden)].filter(Boolean).length;
check('Misma mesa a la vez: solo uno recibe la confirmación', oks === 1);
const loser = (await A.p.$eval('#ok', e => !e.hidden)) ? B : A;
check('El que llega tarde ve un aviso claro', await until(() => loser.p.$eval('#msg', e => !e.hidden && /ocup/.test(e.textContent))));
// 4. Privacidad: el público no puede leer nombres ni teléfonos
const pub = await fetch(`http://127.0.0.1:${mock.port}/res.json`);
check('Público no puede leer /res (datos personales)', pub.status === 401);
const tk = await (await fetch(`http://127.0.0.1:${mock.port}/pub/taken.json`)).json();
check('Lo público no contiene nombres', !JSON.stringify(tk).includes('Ana'));
// 5. Panel del local desde la app
await B.p.click('#ent'); await B.p.fill('#ae', 'admin@delevel.es'); await B.p.fill('#pin', 'mala'); await B.p.click('#pgo');
check('Contraseña incorrecta se rechaza', await until(() => B.p.$eval('#pm', e => !e.hidden && /incorrectos/.test(e.textContent))));
await B.p.fill('#pin', 'secreto'); await B.p.click('#pgo');
check('Admin entra y ve la reserva de Ana', await until(() => B.p.$eval('#adm', e => /Ana García/.test(e.textContent) && /PENDIENTE/.test(e.textContent))));
await B.p.click('[data-pd]');
check('Marcar pagada se guarda en la base de datos', await until(() => Object.values(mock.dump().res).some(r => r.name === 'Ana García' && r.paid === true)));
// 6. Cambio de precio y bloqueo de mesa llegan a la web al instante
await B.p.click('[data-tab="aj"]'); await B.p.fill('#f_base', '50'); await B.p.dispatchEvent('#f_base', 'change');
check('Web: el nuevo precio (50€) llega sin recargar', await until(() => A.p.$eval('#b1', e => e.textContent === '50€')));
await B.p.fill('#f_incl', '6'); await B.p.dispatchEvent('#f_incl', 'change');
check('Web: personas incluidas pasan a 6', await until(() => A.p.$eval('#b2', e => /6 sin pagar/.test(e.textContent))));
await B.p.click('[data-tab="mes"]'); await B.p.click('[data-bk="6"]');
check('Web: mesa 7 bloqueada por el local', await until(() => disabled(A.p, 6)));
// 7. Anular libera la mesa
await B.p.click('[data-tab="res"]'); await B.p.click('[data-ask]'); await B.p.click('[data-cx]');
check('Web: al anular, la mesa 3 vuelve a estar libre', await until(async () => !(await disabled(A.p, 2))));
check('Anular borra reserva y bloqueo a la vez', !Object.keys(mock.dump().res).some(k => k.endsWith('_2')) && !Object.keys(mock.dump().pub.taken).some(k => k.endsWith('_2')));
// 8. Sin conexión no se pierde nada ni se finge éxito
await A.p.click('#nw'); await fill(A.p, 9, 'Sin Red'); await A.ctx.setOffline(true); await A.p.click('#go');
check('Sin conexión: avisa de que NO se guardó', await until(() => A.p.$eval('#msg', e => !e.hidden && /NO se ha guardado/.test(e.textContent))));
check('Sin conexión: no queda nada a medias en el servidor', !Object.keys(mock.dump().res).some(k => k.endsWith('_9')));
await A.ctx.setOffline(false);
await A.p.waitForTimeout(300); await A.p.click('#go');
check('Al volver la conexión se puede reservar', await until(() => A.p.$eval('#ok', e => !e.hidden)));
// 9. Pantallas
for (const [w, h] of [[360, 740], [820, 1180], [1366, 768]]) { await A.p.setViewportSize({ width: w, height: h }); await A.p.evaluate(() => { document.getElementById('ok').hidden = true; document.getElementById('cli').hidden = false; }); const sx = await A.p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`Sin scroll horizontal a ${w}px`, sx <= 1, 'sobra ' + sx); }
await A.p.setViewportSize({ width: 1366, height: 768 }); await A.p.screenshot({ path: '/tmp/delevel-desktop.png', fullPage: false });
await A.p.setViewportSize({ width: 390, height: 844 }); await A.p.screenshot({ path: '/tmp/delevel-mobile.png', fullPage: false });

await browser.close(); mock.close(); web.close();
console.log(fails ? `\n${fails} COMPROBACIONES FALLARON` : '\nTODO CORRECTO'); process.exit(fails ? 1 : 0);
