// Servidor de PRUEBA que imita lo que usa la app de Firebase Realtime Database
// (REST + eventos en tiempo real + login). Solo para test; no se publica.
import http from 'node:http';

export function startMock(port = 0, adminEmail = 'admin@delevel.es') {
  let db = {};
  const streams = [];
  const get = (p) => p.split('/').filter(Boolean).reduce((o, k) => (o == null ? null : o[k] ?? null), db);
  const set = (p, v) => {
    const ks = p.split('/').filter(Boolean);
    if (!ks.length) { db = v || {}; return; }
    let o = db; ks.slice(0, -1).forEach(k => { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; });
    const last = ks[ks.length - 1]; if (v === null) delete o[last]; else o[last] = v;
  };
  const resolve = v => (v && typeof v === 'object' && v['.sv'] === 'timestamp') ? Date.now()
    : (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)])) : v);
  const tokens = new Map();
  const isAdmin = u => tokens.has(u.searchParams.get('auth'));
  // Reglas equivalentes a database.rules.json
  const canWrite = (u, path, v) => {
    if (isAdmin(u)) return true;
    const ks = path.split('/').filter(Boolean);
    if (ks.length === 3 && ks[0] === 'pub' && ks[1] === 'taken') return get(path) === null;
    if (ks.length === 2 && ks[0] === 'res') return get(path) === null && !!v && v.paid === false;
    return false;
  };
  const canRead = (u, path) => { const r = path.split('/').filter(Boolean)[0]; return r === 'pub' || (r === 'res' && isAdmin(u)); };
  const push = (path) => streams.forEach(s => { if (path.startsWith(s.path) || s.path.startsWith(path)) s.res.write('event: put\ndata: {"path":"/","data":null}\n\n'); });

  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(o)); };
      if (u.pathname === '/v1/accounts:signInWithPassword') {
        const b = JSON.parse(raw); if (b.email === adminEmail && b.password === 'secreto') { const t = 'tok' + Math.random(); tokens.set(t, 1); return json(200, { idToken: t, refreshToken: 'ref-' + t, expiresIn: '3600' }); }
        return json(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
      }
      if (u.pathname === '/v1/token') { const p = new URLSearchParams(raw); const t = 'tok' + Math.random(); tokens.set(t, 1); return json(200, { id_token: t, refresh_token: p.get('refresh_token'), expires_in: '3600' }); }
      const path = u.pathname.replace(/\.json$/, '').replace(/^\//, '');
      if (req.method === 'GET' && (req.headers.accept || '').includes('text/event-stream')) {
        if (!canRead(u, path)) return json(401, { error: 'Permission denied' });
        res.writeHead(200, { 'Content-Type': 'text/event-stream', ...cors });
        res.write('event: put\ndata: {"path":"/","data":null}\n\n'); const s = { path, res }; streams.push(s); res.on('close', () => { const i = streams.indexOf(s); if (i > -1) streams.splice(i, 1); }); return;
      }
      if (req.method === 'GET') return canRead(u, path) ? json(200, get(path)) : json(401, { error: 'Permission denied' });
      const body = raw ? resolve(JSON.parse(raw)) : null;
      if (req.method === 'PUT') { if (!canWrite(u, path, body)) return json(401, { error: 'Permission denied' }); set(path, body); push(path); return json(200, body); }
      if (req.method === 'DELETE') { if (!canWrite(u, path, null)) return json(401, { error: 'Permission denied' }); set(path, null); push(path); return json(200, null); }
      if (req.method === 'PATCH') {
        const base = path ? path + '/' : '';
        const entries = Object.entries(body || {});
        for (const [k, v] of entries) if (!canWrite(u, base + k, v)) return json(401, { error: 'Permission denied' });   // todo o nada
        entries.forEach(([k, v]) => set(base + k, v)); push(path || 'pub'); push('pub'); push('res'); return json(200, body);
      }
      json(405, {});
    });
  });
  return new Promise(ok => srv.listen(port, '127.0.0.1', () => ok({ srv, port: srv.address().port, dump: () => db, close: () => { streams.forEach(s => s.res.end()); srv.close(); } })));
}
