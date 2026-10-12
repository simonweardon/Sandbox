/*
 * A very small static file server, so the app can be run locally or put
 * online with no dependencies to install.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = process.env.PORT || 3000;
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// The service worker and app shell must stay fresh; book text never changes.
const cacheFor = (file) => (/[\\/]books[\\/]/.test(file) && !file.endsWith('index.json')
  ? 'public, max-age=86400' : 'no-cache');

const server = http.createServer((req, res) => {
  const requested = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const filePath = path.join(ROOT, requested === '/' ? 'index.html' : requested);

  // Never serve anything outside the project directory, whatever the path says.
  if (!path.resolve(filePath).startsWith(ROOT + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  // Keep the build tooling and tests out of reach.
  if (/^[\\/](tools|test|node_modules)[\\/]|[\\/]\./.test(requested)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    return;
  }

  fs.readFile(filePath, (err, body) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    const type = CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cacheFor(filePath) });
    res.end(body);
  });
});

server.listen(PORT, () => console.log(`Bookworm serving on :${PORT}`));
