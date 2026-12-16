// Serveur statique local minimal : npm start  ->  http://localhost:8080  (localhost est un contexte sécurisé).
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const racine = fileURLToPath(new URL('../', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.sql': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const port = Number(process.env.PORT ?? 8080);
http.createServer((req, res) => {
  const chemin = normalize(join(racine, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')));
  if (!chemin.startsWith(racine) || chemin.includes('node_modules') || !existsSync(chemin) || !statSync(chemin).isFile()) { res.statusCode = 404; return res.end('introuvable'); }
  res.setHeader('content-type', types[extname(chemin)] ?? 'application/octet-stream');
  res.setHeader('cache-control', 'no-store');
  res.end(readFileSync(chemin));
}).listen(port, () => console.log(`Cuisine Magique : http://localhost:${port}`));
