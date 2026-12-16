// Démarrage du moteur navigateur, migrations, import/export de sauvegarde.
import { creerMoteur } from './moteur-sqljs.js';
import * as DB from './db.js';
import * as P from './persistance.js';

export async function lireMigration(fichier) {
  const r = await fetch('migrations/' + fichier);
  if (!r.ok) throw new Error('migration introuvable : ' + fichier);
  return r.text();
}

let courant = null;

export async function demarrer() {
  const octets = await P.lireBase();
  courant = await creerMoteur(octets);
  DB.definirMoteur(courant);
  DB.appliquerPragmas();
  const appliquees = await DB.migrer(lireMigration);
  DB.appliquerPragmas();
  DB.surEcriture(P.planifierSauvegarde);
  if (appliquees.length) await P.sauvegarderMaintenant();
  P.surSortie();
  return DB.integrite();
}

/** Octets du fichier de sauvegarde (même format pour la sauvegarde web et le passage à la coque native). */
export function octetsSauvegarde() {
  const o = DB.exporter();
  DB.appliquerPragmas();
  return o;
}

export async function importer(octets) {
  const test = await creerMoteur(octets);
  try {
    const tables = test.all("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('schema_migration','utilisateur','lot_alimentaire')");
    if (tables.length < 3) throw new Error('structure inconnue');
    const v = test.all('SELECT COALESCE(MAX(version),0) AS v FROM schema_migration')[0].v;
    if (v > DB.MIGRATIONS[DB.MIGRATIONS.length - 1][0]) throw new Error('sauvegarde créée par une version plus récente de l\'application');
    const ic = Object.values(test.all('PRAGMA integrity_check')[0])[0];
    if (ic !== 'ok') throw new Error('intégrité du fichier non valide');
  } catch (e) {
    try { test.close(); } catch { /* ignoré */ }
    throw new Error('Fichier de sauvegarde refusé : ' + e.message);
  }
  const ancien = courant;
  courant = test;
  DB.definirMoteur(test);
  DB.appliquerPragmas();
  await DB.migrer(lireMigration);
  DB.appliquerPragmas();
  await P.sauvegarderMaintenant();
  try { ancien?.close(); } catch { /* ignoré */ }
  return DB.integrite();
}
