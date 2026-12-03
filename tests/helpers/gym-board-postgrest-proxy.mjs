import { createServer, request } from 'node:http';

// Ephemeral CI only: mimic the Supabase prefix, and only for the public read tested here.
createServer((incoming, outgoing) => {
  const path = incoming.url ?? '';
  if (incoming.method !== 'GET' || !path.startsWith('/rest/v1/cima_org_posts?')) {
    outgoing.writeHead(404).end();
    return;
  }
  const upstream = request({ hostname: '127.0.0.1', port: 39170, method: 'GET', path: path.slice('/rest/v1'.length),
    headers: { accept: 'application/json' } }, response => {
    outgoing.writeHead(response.statusCode ?? 502, { 'content-type': 'application/json' });
    response.pipe(outgoing);
  });
  upstream.on('error', () => outgoing.writeHead(502).end());
  upstream.end();
}).listen(39171, '127.0.0.1');
