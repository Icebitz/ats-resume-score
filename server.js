import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 5173;
const host = process.env.HOST || '127.0.0.1';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

createServer(async (req, res) => {
  // /js/v27/main.js and the modules it imports share one directory, so a reload
  // cannot mix a new main.js with modules the browser kept for hours.
  let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  urlPath = urlPath.replace(/^\/js\/v\d+\//, '/js/');
  const file = normalize(join(root, urlPath === '/' ? 'index.html' : urlPath));
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || /[\\/](node_modules|tests|\.git)([\\/]|$)/.test(file.slice(root.length - 1))) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, host, () => console.log(`Resume Score running at http://${host}:${port}`));
