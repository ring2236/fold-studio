import './build.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

export function studioServer() {
  const types = new Map([
    ['index.html', 'text/html; charset=utf-8'],
    ['sw.js', 'text/javascript; charset=utf-8'],
    ['manifest.webmanifest', 'application/manifest+json'],
    ['fold-192.png', 'image/png'],
    ['fold-512.png', 'image/png'],
  ]);
  return createServer(async (req, res) => {
    const path = req.url.split('?')[0].replace(/^\/(?:fold-studio\/)?/, '') || 'index.html';
    if (!types.has(path)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': types.get(path), 'Cache-Control': 'no-store' });
    res.end(await readFile('docs/' + path));
  });
}
if (process.argv[1] === new URL(import.meta.url).pathname || process.argv[1]?.endsWith('/serve.mjs')) {
  const port = Number(process.env.PORT || 4180);
  studioServer().listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
}
