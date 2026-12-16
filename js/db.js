// Couche d'accès à la base, indépendante du moteur (adaptateur, dossier §1.9).
// Un moteur expose : exec(sql), run(sql, params), all(sql, params), export().
// Implémentations : sql.js (navigateur, moteur-sqljs.js) et node:sqlite (tests).

export const MIGRATIONS = [
  [1, '001_referentiels.sql'],
  [2, '002_recettes.sql'],
  [3, '003_inventaire.sql'],
  [4, '004_cuisine.sql'],
];

let moteur = null;
let apresEcriture = () => {};

export const definirMoteur = (m) => { moteur = m; };
export const surEcriture = (fn) => { apresEcriture = fn; };

/** Pragmas imposés à chaque ouverture, relus ; une divergence bloque le démarrage (§4.2). */
export function appliquerPragmas() {
  moteur.exec('PRAGMA foreign_keys = ON');
  moteur.exec('PRAGMA recursive_triggers = ON');
  for (const [nom, attendu] of [['foreign_keys', 1], ['recursive_triggers', 1]]) {
    const v = Object.values(moteur.all('PRAGMA ' + nom)[0] ?? {})[0];
    if (v !== attendu) throw new Error(`PRAGMA ${nom} = ${v} (attendu ${attendu}) : demarrage bloque`);
  }
}

export async function migrer(lireMigration) {
  const existe = moteur.all("SELECT 1 AS x FROM sqlite_master WHERE name = 'schema_migration'").length > 0;
  const courante = existe ? (moteur.all('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migration')[0].v ?? 0) : 0;
  const connues = MIGRATIONS[MIGRATIONS.length - 1][0];
  if (courante > connues) throw new Error(`Base plus recente que l'application (migration ${courante} > ${connues})`);
  const appliquees = [];
  for (const [version, fichier] of MIGRATIONS) {
    if (version <= courante) continue;
    const sql = await lireMigration(fichier);
    moteur.exec('BEGIN');
    try {
      moteur.exec(sql);
      moteur.exec('COMMIT');
    } catch (e) {
      try { moteur.exec('ROLLBACK'); } catch { /* déjà annulée */ }
      throw new Error(`Migration ${fichier} echouee : ${e.message}`);
    }
    appliquees.push(fichier);
  }
  return appliquees;
}

export function integrite() {
  const fk = moteur.all('PRAGMA foreign_key_check');
  const ic = Object.values(moteur.all('PRAGMA integrity_check')[0] ?? {})[0];
  return { ok: fk.length === 0 && ic === 'ok', cles_etrangeres: fk.length, integrity_check: ic };
}

const nettoyer = (p) => p.map((x) => (x === undefined ? null : x));
export const all = (sql, p = []) => moteur.all(sql, nettoyer(p));
export const get = (sql, p = []) => moteur.all(sql, nettoyer(p))[0] ?? null;
export const run = (sql, p = []) => moteur.run(sql, nettoyer(p));
export const exporter = () => moteur.export();

/** Transaction applicative : BEGIN IMMEDIATE, tout ou rien (§4.5). */
export function tx(fn) {
  moteur.exec('BEGIN IMMEDIATE');
  let resultat;
  try {
    resultat = fn();
    moteur.exec('COMMIT');
  } catch (e) {
    try { moteur.exec('ROLLBACK'); } catch { /* déjà annulée */ }
    throw e;
  }
  apresEcriture();
  return resultat;
}
