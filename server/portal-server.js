/**
 * CRM Canvas — Static Portal Servers
 * Serves each portal on its own port so they feel like separate deployments.
 *
 * Service  → http://localhost:3002
 * Sales    → http://localhost:3003
 * Admin    → http://localhost:3004
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORTALS = [
  { name: 'Service', port: 3002, dir: path.join(__dirname, '../portals/service') },
  { name: 'Sales',   port: 3003, dir: path.join(__dirname, '../portals/sales') },
  { name: 'Admin',   port: 3004, dir: path.join(__dirname, '../portals/admin') },
];

const MIME = {
  '.html': 'text/html',
  '.css':  'text/css',
  '.js':   'text/javascript',
  '.json': 'application/json',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
};

// Root of the whole project (for shared assets)
const PROJECT_ROOT = path.join(__dirname, '..');

function serve(portalDir) {
  return http.createServer((req, res) => {
    let urlPath = req.url.split('?')[0];
    if (urlPath === '/') urlPath = '/index.html';

    // Resolve relative paths (e.g. ../../shared/css/shared.css)
    // by resolving against the portal dir, then confirming it's under project root
    let filePath = path.resolve(portalDir, '.' + urlPath);

    // If not found relative to portal, try from project root directly
    if (!fs.existsSync(filePath)) {
      // Strip any leading ../ segments and try from project root
      const stripped = urlPath.replace(/^(\.\.\/)+/, '/');
      filePath = path.join(PROJECT_ROOT, stripped);
    }

    // Security: must stay within project root
    if (!filePath.startsWith(PROJECT_ROOT)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found: ' + urlPath);
      return;
    }

    const ext = path.extname(filePath);
    const mime = MIME[ext] || 'text/plain';
    res.writeHead(200, {
      'Content-Type': mime,
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

PORTALS.forEach(({ name, port, dir }) => {
  serve(dir).listen(port, () => {
    console.log(`[Portal] ${name} Portal → http://localhost:${port}`);
  });
});
