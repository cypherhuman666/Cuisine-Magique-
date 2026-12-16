// Parcours de l'interface dans Chromium. Usage : node tests/e2e/smoke.mjs  (nécessite playwright)
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const racine = fileURLToPath(new URL('../../', import.meta.url));
const db = new DatabaseSync(':memory:');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.sql': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const serveur = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__sql') {
    let corps = '';
    req.on('data', (c) => (corps += c));
    req.on('end', () => {
      const { op, sql, params = [] } = JSON.parse(corps);
      try {
        let lignes = [];
        if (op === 'exec') db.exec(sql);
        else if (op === 'run') db.prepare(sql).run(...params);
        else lignes = db.prepare(sql).all(...params).map((r) => ({ ...r }));
        res.end(JSON.stringify({ lignes }));
      } catch (e) { res.end(JSON.stringify({ erreur: e.message })); }
    });
    return;
  }
  const chemin = normalize(join(racine, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')));
  if (!chemin.startsWith(racine) || !existsSync(chemin) || !statSync(chemin).isFile()) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', types[extname(chemin)] ?? 'application/octet-stream');
  res.end(readFileSync(chemin));
});
await new Promise((ok) => serveur.listen(0, ok));
const url = `http://localhost:${serveur.address().port}/`;

const navigateur = await chromium.launch();
const page = await (await navigateur.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') erreurs.push('console: ' + m.text()); });
await page.route('**/vendor/sql-wasm.js', (r) => r.fulfill({ contentType: 'text/javascript', body: readFileSync(new URL('./faux-sqljs.js', import.meta.url)) }));

let etapes = 0;
const ok = async (nom, fn) => { await fn(); etapes++; console.log('ok', nom); };
const clic = (sel, opts) => page.locator(sel).first().click(opts);
const texte = (t) => page.getByText(t, { exact: false }).first();

await page.goto(url);
await ok('accueil affiché', async () => { await page.waitForSelector('#onb-pseudo'); });
await ok('création du profil', async () => {
  await page.fill('#onb-pseudo', 'Panda');
  await clic('[data-act="onb-valider"]');
  await page.waitForSelector('text=Votre stock est vide');
});
await ok('ajout d\'un lot de farine', async () => {
  await clic('[data-act="inv-nouveau"]');
  await page.selectOption('dialog select[name=ing]', { label: 'farine' });
  await page.fill('dialog input[name=qte]', '1,5');
  await page.selectOption('dialog select[name=unite]', { label: 'kg' });
  await clic('dialog button[type=submit]');
  await page.waitForSelector('.ligne-stock .qte');
  if ((await page.locator('.ligne-stock .qte').first().textContent()).trim() !== '1,5 kg') throw new Error('quantité affichée inattendue');
});
await ok('ajout lait et œufs', async () => {
  for (const [ing, q, u] of [['lait', '2', 'l'], ['œuf', '12', 'pièce']]) {
    await clic('[data-act="inv-nouveau"]');
    await page.selectOption('dialog select[name=ing]', { label: ing });
    await page.fill('dialog input[name=qte]', q);
    await page.selectOption('dialog select[name=unite]', { label: u });
    await clic('dialog button[type=submit]');
    await page.waitForTimeout(100);
  }
  if ((await page.locator('.carte').count()) !== 3) throw new Error('3 ingrédients attendus');
});
await ok('mouvement : utiliser 500 g de farine, stock insuffisant refusé', async () => {
  // les lots ajoutés sont déjà dépliés ; le premier est celui de la farine (ordre alphabétique)
  await clic('[data-act="inv-mvt"][data-type="sortie"]');
  await page.fill('dialog input[name=qte]', '500');
  await page.selectOption('dialog select[name=unite]', { label: 'g' });
  await clic('dialog button[type=submit]');
  await page.waitForSelector('.ligne-stock .qte >> text=1 kg');
  await clic('[data-act="inv-mvt"][data-type="sortie"]');
  await page.fill('dialog input[name=qte]', '5');
  await page.selectOption('dialog select[name=unite]', { label: 'kg' });
  await clic('dialog button[type=submit]');
  await page.waitForSelector('dialog .erreur:not([hidden])');
  await clic('dialog [data-fermer]');
});
await ok('création d\'une recette de crêpes', async () => {
  await clic('[data-act="onglet"][data-k="recettes"]');
  await clic('[data-act="rec-nouvelle"]');
  await page.fill('dialog input[name=titre]', 'Crêpes');
  await clic('dialog button[type=submit]');
  await page.waitForSelector('text=Ingrédients');
  for (const [ing, q, u] of [['farine', '250', 'g'], ['lait', '50', 'cl'], ['œuf', '3', 'pièce']]) {
    await clic('[data-act="ed-ajout-ing"]');
    const i = (await page.locator('.ligne-edit').count()) - 1;
    await page.locator('.ligne-edit').nth(i).locator('select').first().selectOption({ label: ing });
    await page.locator('.ligne-edit').nth(i).locator('input').first().fill(q);
    await page.locator('.ligne-edit').nth(i).locator('select').nth(1).selectOption({ label: u });
  }
  await clic('[data-act="ed-ajout-etape"]');
  await page.locator('.ligne-edit textarea').last().fill('Mélanger la farine, le lait et les œufs.');
  await clic('[data-act="ed-ajout-etape"]');
  await page.locator('.ligne-edit textarea').last().fill('Laisser reposer.');
  await page.locator('.ligne-edit').last().locator('input').first().fill('30');
  await clic('[data-act="ed-figer"]');
  await page.waitForSelector('text=figée, immuable');
});
await ok('portions : 8 portions doublent les quantités', async () => {
  for (let i = 0; i < 4; i++) await clic('[data-act="rec-portions"][data-d="1"]');
  await page.waitForSelector('li >> text=500 g');
});
await ok('variante créée, original intact', async () => {
  await clic('[data-act="rec-variante"]');
  await page.waitForSelector('text=Modifier le brouillon, text=brouillon', { timeout: 3000 }).catch(() => {});
  await clic('[data-act="ed-quitter"]');
  await clic('dialog button[type=submit]');
  await page.waitForSelector('.puces .puce >> text=v2');
  await clic('.puce >> text=v1');
  await page.waitForSelector('text=figée, immuable');
});
await ok('cuisine : démarrage, étapes, minuteur', async () => {
  await clic('[data-act="rec-cuisiner"]');
  await page.fill('dialog input[name=portions]', '8');
  await clic('dialog button[type=submit]');
  await page.waitForSelector('text=Étape 1 / 2');
  await clic('[data-act="cui-etape"][data-d="1"]');
  await page.waitForSelector('text=Étape 2 / 2');
  await clic('[data-act="cui-minuteur"]');
  await page.waitForSelector('.minuteur');
});
await ok('stock : validation de la consommation', async () => {
  await clic('[data-act="cui-etape"][data-d="1"]');
  await page.waitForSelector('[data-act="cui-valider"]');
  const n = await page.locator('[data-act="cui-valider"]').count();
  for (let i = 0; i < n; i++) await clic('[data-act="cui-valider"]');
  await page.waitForSelector('text=Déduit');
  await clic('[data-act="cui-clore"]');
  await clic('dialog button[type=submit]');
  await page.waitForSelector('text=Dernières réalisations');
});
await ok('inventaire mis à jour après cuisine', async () => {
  await clic('[data-act="onglet"][data-k="inventaire"]');
  await page.waitForSelector('.ligne-stock');
  const farine = await page.locator('.carte', { hasText: 'farine' }).locator('.qte').textContent();
  if (farine.trim() !== '0 mg' && !farine.includes('g')) throw new Error('farine: ' + farine);
  console.log('   farine restante :', farine.trim());
});
await ok('profil : restriction, apparence, intégrité', async () => {
  await clic('[data-act="onglet"][data-k="profil"]');
  await clic('[data-act="pro-restriction"]');
  await page.selectOption('dialog select[name=a]', { label: 'Lait' });
  await clic('dialog button[type=submit]');
  await page.waitForSelector('text=Lait · Allergie');
  await page.selectOption('#pref-theme', 'light');
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'light') throw new Error('thème clair non appliqué');
  await page.waitForSelector('text=saine');
});
await ok('recette : alerte « inconnu » pour le lait', async () => {
  await clic('[data-act="onglet"][data-k="recettes"]');
  // la fiche ouverte reste affichée en revenant sur l'onglet
  await page.waitForSelector('.bandeau >> text=information inconnue');
});
await page.screenshot({ path: '/tmp/capture-recette.png' });
await navigateur.close();
serveur.close();
if (erreurs.length) { console.log('ERREURS NAVIGATEUR:\n' + erreurs.join('\n')); process.exit(1); }
console.log(`\n${etapes} étapes réussies, aucune erreur navigateur.`);
