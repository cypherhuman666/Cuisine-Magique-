// Copie SQLite WebAssembly (sql.js) dans vendor/ pour que l'application fonctionne hors ligne sans CDN.
import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
const src = new URL('../node_modules/sql.js/dist/', import.meta.url);
const dst = new URL('../vendor/', import.meta.url);
if (!existsSync(new URL('sql-wasm.js', src))) { console.error('sql.js absent : lancez d\'abord « npm install ».'); process.exit(1); }
mkdirSync(dst, { recursive: true });
for (const f of ['sql-wasm.js', 'sql-wasm.wasm']) { copyFileSync(new URL(f, src), new URL(f, dst)); console.log('copié', 'vendor/' + f); }
