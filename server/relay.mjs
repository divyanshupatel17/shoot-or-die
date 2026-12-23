import { networkInterfaces } from 'node:os';

/**
 * Introduces phones that open the game on the same network, and passes their small messages along
 * until they are linked directly. Nothing is stored. Works as middleware for Vite or any Node server.
 */
export function relay() {
  const clients = new Map();
  const isLocal = (ip) => /^(::1|::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^::1$|^f[cd]|^fe80/i.test(ip);
  const lan = () => Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address)
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
  const event = (c, type, data) => c.res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  const tell = (group) => {
    const all = [...clients.values()].filter((c) => c.group === group);
    for (const c of all) event(c, 'peers', all.filter((p) => p !== c).map(({ id, name }) => ({ id, name })));
  };

  return (req, res, next) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.endsWith('/relay')) return next();
    if (req.method === 'GET') {
      const id = url.searchParams.get('id') ?? '';
      if (!/^[a-z0-9]{12,40}$/.test(id) || clients.size > 500) { res.statusCode = 400; return res.end(); }
      const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      clients.get(id)?.res.end();
      const me = { id, name: (url.searchParams.get('name') ?? '').slice(0, 14), group: isLocal(ip) ? 'lan' : ip, res };
      clients.set(id, me);
      event(me, 'hello', { lan: lan() });
      tell(me.group);
      const beat = setInterval(() => res.write(': \n\n'), 15000);
      req.on('close', () => {
        clearInterval(beat);
        if (clients.get(id) === me) { clients.delete(id); tell(me.group); }
      });
      return;
    }
    if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 20000) req.destroy(); });
    req.on('end', () => {
      try {
        const { from, to, data } = JSON.parse(body), a = clients.get(from), b = clients.get(to);
        if (!a || !b || a.group !== b.group) { res.statusCode = 404; return res.end(); }
        event(b, 'msg', { from, name: a.name, data });
        res.statusCode = 204;
      } catch { res.statusCode = 400; }
      res.end();
    });
  };
}
