// Domaine de la tranche 1 : transactions T-01 à T-11 (dossier §4.5) et requêtes de lecture.
// Toute écriture multi-tables passe par tx() (BEGIN IMMEDIATE). Les triggers sont le filet de sécurité.
import { all, get, run, tx } from './db.js';
import { uuid7 } from './uuid.js';
import { versBase, mettreALEchelle, contenuCanonique, checksum, trierLotsFEFO, alertesAllergenes } from './rules.js';

export const ctx = { userId: null, foyerId: null, deviceId: null };
const maintenant = () => new Date().toISOString();

/* ------------------------------ identité, foyer ------------------------------ */

export function chargerContexte() {
  const u = get('SELECT id FROM utilisateur ORDER BY cree_le LIMIT 1');
  if (!u) return null;
  ctx.userId = u.id;
  ctx.foyerId = get('SELECT id FROM foyer ORDER BY cree_le LIMIT 1')?.id ?? null;
  ctx.deviceId = get('SELECT id FROM appareil ORDER BY cree_le LIMIT 1')?.id ?? null;
  return { ...ctx };
}

export function creerProfil({ pseudonyme, foyerNom, appareilLibelle = 'Cet appareil', ingredientsBase = [] }) {
  const t = maintenant();
  tx(() => {
    const userId = uuid7(), foyerId = uuid7(), deviceId = uuid7();
    run('INSERT INTO appareil(id,libelle,cree_le) VALUES(?,?,?)', [deviceId, appareilLibelle, t]);
    run('INSERT INTO utilisateur(id,pseudonyme,cree_le) VALUES(?,?,?)', [userId, pseudonyme, t]);
    run('INSERT INTO foyer(id,nom,cree_le) VALUES(?,?,?)', [foyerId, foyerNom, t]);
    run('INSERT INTO foyer_membre(id,foyer_id,utilisateur_id,nom_affiche,portions_defaut,cree_le) VALUES(?,?,?,?,?,?)',
      [uuid7(), foyerId, userId, pseudonyme, 2, t]);
    for (const [nom, type] of [['Frigo', 'frigo'], ['Congélateur', 'congelateur'], ['Placard', 'placard']]) {
      run('INSERT INTO emplacement_stock(id,foyer_id,parent_id,nom,type) VALUES(?,?,NULL,?,?)', [uuid7(), foyerId, nom, type]);
    }
    for (const [nom, categorie, dimension, densite] of ingredientsBase) {
      run('INSERT OR IGNORE INTO ingredient(id,nom_normalise,categorie,dimension_base,densite_mg_par_ml,est_generique) VALUES(?,?,?,?,?,1)',
        [uuid7(), nom, categorie, dimension, densite ?? null]);
    }
  });
  return chargerContexte();
}

export function renommerProfil(pseudonyme, foyerNom) {
  tx(() => {
    run('UPDATE utilisateur SET pseudonyme=? WHERE id=?', [pseudonyme, ctx.userId]);
    run('UPDATE foyer SET nom=? WHERE id=?', [foyerNom, ctx.foyerId]);
  });
}
export const profil = () => get('SELECT u.pseudonyme, u.statut, f.nom AS foyer FROM utilisateur u, foyer f WHERE u.id=? AND f.id=?', [ctx.userId, ctx.foyerId]);

/** T-11 : l'historique reste, rattaché à une identité neutre. */
export function anonymiser() {
  tx(() => {
    run("UPDATE utilisateur SET pseudonyme='anonyme', statut='anonymise' WHERE id=?", [ctx.userId]);
    run("UPDATE foyer_membre SET nom_affiche='Membre anonyme' WHERE utilisateur_id=?", [ctx.userId]);
  });
}

export const membres = () => all('SELECT * FROM foyer_membre WHERE foyer_id=? ORDER BY cree_le', [ctx.foyerId]);
export function ajouterMembre(nom, portions) {
  tx(() => run('INSERT INTO foyer_membre(id,foyer_id,nom_affiche,portions_defaut,cree_le) VALUES(?,?,?,?,?)', [uuid7(), ctx.foyerId, nom, portions, maintenant()]));
}
export function majMembre(id, nom, portions) { tx(() => run('UPDATE foyer_membre SET nom_affiche=?, portions_defaut=? WHERE id=?', [nom, portions, id])); }
export const restrictions = () => all(
  `SELECT r.membre_id, r.allergene_id, r.gravite, m.nom_affiche AS membre, a.libelle
   FROM membre_restriction r JOIN foyer_membre m ON m.id=r.membre_id JOIN allergene a ON a.id=r.allergene_id
   WHERE m.foyer_id=? ORDER BY m.cree_le, a.libelle`, [ctx.foyerId]);
export function definirRestriction(membreId, allergeneId, gravite) {
  tx(() => run('INSERT OR REPLACE INTO membre_restriction(membre_id,allergene_id,gravite,declare_le) VALUES(?,?,?,?)', [membreId, allergeneId, gravite, maintenant()]));
}
export function retirerRestriction(membreId, allergeneId) {
  tx(() => run('DELETE FROM membre_restriction WHERE membre_id=? AND allergene_id=?', [membreId, allergeneId]));
}

/* -------------------------------- référentiels -------------------------------- */

export const unites = () => all('SELECT * FROM unite ORDER BY dimension, facteur_base_num');
export const ingredients = () => all('SELECT * FROM ingredient ORDER BY nom_normalise');
export const allergenes = () => all('SELECT * FROM allergene ORDER BY libelle');
export const emplacements = () => all('SELECT * FROM emplacement_stock WHERE foyer_id=? ORDER BY nom', [ctx.foyerId]);

export function creerIngredient({ nom, categorie, dimension }) {
  const id = uuid7();
  tx(() => run('INSERT INTO ingredient(id,nom_normalise,categorie,dimension_base,est_generique) VALUES(?,?,?,?,0)', [id, nom.trim().toLowerCase(), categorie || 'autre', dimension]));
  return id;
}

/* --------------------------------- inventaire --------------------------------- */

export function lotsActifs() {
  return all(
    `SELECT l.id, l.ingredient_id, l.emplacement_id, l.unite_saisie_id, l.date_limite, l.date_achat, l.cree_le,
            i.nom_normalise AS nom, i.dimension_base AS dimension, e.nom AS emplacement,
            s.quantite_restante_base AS restant
     FROM lot_alimentaire l
     JOIN ingredient i ON i.id=l.ingredient_id
     JOIN emplacement_stock e ON e.id=l.emplacement_id
     JOIN vue_solde_lot s ON s.lot_id=l.id
     WHERE l.foyer_id=? AND l.etat='actif' AND s.quantite_restante_base>0
     ORDER BY i.nom_normalise`, [ctx.foyerId]);
}

/** T-01 : le trigger crée le mouvement initial. */
export function creerLot({ ingredientId, quantiteBase, uniteId, emplacementId, dateLimite, dateAchat }) {
  const id = uuid7();
  tx(() => run(
    `INSERT INTO lot_alimentaire(id,foyer_id,emplacement_id,ingredient_id,quantite_initiale_base,unite_saisie_id,date_achat,date_limite,utilisateur_id,appareil_id,cree_le)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [id, ctx.foyerId, emplacementId, ingredientId, quantiteBase, uniteId, dateAchat || null, dateLimite || null, ctx.userId, ctx.deviceId, maintenant()]));
  return id;
}

const prochaineSequence = () => get('SELECT COALESCE(MAX(sequence_appareil),0)+1 AS n FROM mouvement_stock WHERE appareil_id=?', [ctx.deviceId]).n;

function insererMouvement(lotId, type, delta, motif = null) {
  const t = maintenant();
  const id = uuid7();
  run(`INSERT INTO mouvement_stock(id,lot_id,type,delta_base,utilisateur_id,appareil_id,sequence_appareil,motif,horodatage_client,cree_le)
       VALUES(?,?,?,?,?,?,?,?,?,?)`, [id, lotId, type, delta, ctx.userId, ctx.deviceId, prochaineSequence(), motif, t, t]);
  return id;
}
export const soldeLot = (lotId) => get('SELECT quantite_restante_base AS q FROM vue_solde_lot WHERE lot_id=?', [lotId])?.q ?? 0;

/** T-02 : entrée, sortie ou perte. Le trigger refuse un solde négatif. */
export function enregistrerMouvement(lotId, type, quantiteBase, motif) {
  const delta = type === 'entree' ? quantiteBase : -quantiteBase;
  return tx(() => insererMouvement(lotId, type, delta, motif || null));
}

/** T-03 : comptage physique. Aucun ajustement nul. */
export function comptage(lotId, compteeBase) {
  return tx(() => {
    const theorique = soldeLot(lotId);
    const delta = compteeBase - theorique;
    if (delta === 0) return { ecart: 0 };
    const mid = insererMouvement(lotId, 'ajustement', delta, 'inventaire');
    run('INSERT INTO comptage_stock(id,lot_id,mouvement_id,quantite_comptee_base,quantite_theorique_base,utilisateur_id,compte_le) VALUES(?,?,?,?,?,?,?)',
      [uuid7(), lotId, mid, compteeBase, theorique, ctx.userId, maintenant()]);
    return { ecart: delta };
  });
}

/** Jeter un lot : perte du reste puis état « jeté ». Le lot n'est jamais supprimé. */
export function jeterLot(lotId) {
  tx(() => {
    const reste = soldeLot(lotId);
    if (reste > 0) insererMouvement(lotId, 'perte', -reste, 'jeté');
    run("UPDATE lot_alimentaire SET etat='jete' WHERE id=?", [lotId]);
  });
}

export const historiqueLot = (lotId) => all('SELECT type, delta_base, motif, cree_le FROM mouvement_stock WHERE lot_id=? ORDER BY cree_le, rowid', [lotId]);

/* ---------------------------------- recettes ---------------------------------- */

export const recettes = () => all(
  `SELECT r.id, r.titre,
     (SELECT COUNT(*) FROM version_recette v WHERE v.recette_id=r.id) AS nb_versions,
     (SELECT COUNT(*) FROM version_recette v WHERE v.recette_id=r.id AND v.statut='figee') AS nb_figees
   FROM recette r WHERE r.statut='active' AND r.proprietaire_utilisateur_id=? ORDER BY r.cree_le DESC`, [ctx.userId]);

export const recette = (id) => get('SELECT * FROM recette WHERE id=?', [id]);
export const versions = (recetteId) => all('SELECT * FROM version_recette WHERE recette_id=? ORDER BY numero', [recetteId]);
export const sources = (recetteId) => all('SELECT * FROM source_recette WHERE recette_id=?', [recetteId]);

export function creerRecette({ titre, nature, portions, description, source }) {
  const rid = uuid7(), vid = uuid7(), t = maintenant();
  tx(() => {
    run("INSERT INTO recette(id,proprietaire_type,proprietaire_utilisateur_id,titre,cree_le) VALUES(?,'utilisateur',?,?,?)", [rid, ctx.userId, titre, t]);
    run('INSERT INTO version_recette(id,recette_id,numero,nature,portions_ref,description,cree_le) VALUES(?,?,1,?,?,?,?)', [vid, rid, nature, portions, description || null, t]);
    if (source?.reference) {
      run('INSERT INTO source_recette(id,recette_id,type,reference,url,consulte_le) VALUES(?,?,?,?,?,?)',
        [uuid7(), rid, source.type || 'autre', source.reference, source.url || null, t.slice(0, 10)]);
    }
  });
  return { recetteId: rid, versionId: vid };
}

export function chargerVersion(vid) {
  const version = get('SELECT * FROM version_recette WHERE id=?', [vid]);
  if (!version) return null;
  const ingr = all(
    `SELECT ir.*, i.nom_normalise AS nom, i.dimension_base AS dimension, u.symbole AS symbole, u.code AS unite_code
     FROM ingredient_recette ir JOIN ingredient i ON i.id=ir.ingredient_id LEFT JOIN unite u ON u.id=ir.unite_saisie_id
     WHERE ir.version_id=? ORDER BY ir.rang`, [vid]);
  const etapes = all('SELECT * FROM etape_recette WHERE version_id=? ORDER BY rang', [vid]);
  return { version, recette: recette(version.recette_id), ingredients: ingr, etapes };
}

/** T-04 : réécriture complète d'un brouillon. */
export function sauverBrouillon(vid, { portions, description, ingredients: lignes, etapes }) {
  tx(() => {
    run('UPDATE version_recette SET portions_ref=?, description=? WHERE id=?', [portions, description || null, vid]);
    run('DELETE FROM ingredient_recette WHERE version_id=?', [vid]);
    run('DELETE FROM etape_recette WHERE version_id=?', [vid]);
    lignes.forEach((l, i) => run(
      'INSERT INTO ingredient_recette(id,version_id,rang,ingredient_id,quantite_base,unite_saisie_id,preparation,facultatif) VALUES(?,?,?,?,?,?,?,?)',
      [uuid7(), vid, i + 1, l.ingredient_id, l.quantite_base ?? null, l.unite_id ?? null, l.preparation || null, l.facultatif ? 1 : 0]));
    etapes.forEach((e, i) => run(
      'INSERT INTO etape_recette(id,version_id,rang,instruction,duree_s,temperature_c) VALUES(?,?,?,?,?,?)',
      [uuid7(), vid, i + 1, e.instruction, e.duree_s ?? null, e.temperature_c ?? null]));
  });
}

export async function checksumVersion(vid) {
  const c = chargerVersion(vid);
  return checksum(contenuCanonique(c.version, c.ingredients, c.etapes));
}

/** T-05 : le checksum est calculé avant la transaction ; le trigger exige ingrédient et étape. */
export async function figerVersion(vid) {
  const cs = await checksumVersion(vid);
  tx(() => run("UPDATE version_recette SET statut='figee', figee_le=?, checksum_contenu=? WHERE id=?", [maintenant(), cs, vid]));
}

export async function verifierVersion(vid) {
  const v = get('SELECT statut, checksum_contenu FROM version_recette WHERE id=?', [vid]);
  if (v.statut !== 'figee') return { applicable: false };
  const calcule = await checksumVersion(vid);
  return { applicable: true, ok: calcule === v.checksum_contenu };
}

/** T-06 : variante = nouvelle version dont le parent est figé ; contenu copié en brouillon. */
export function creerVariante(parentId) {
  const parent = chargerVersion(parentId);
  const vid = uuid7(), t = maintenant();
  tx(() => {
    const n = get('SELECT MAX(numero)+1 AS n FROM version_recette WHERE recette_id=?', [parent.version.recette_id]).n;
    run("INSERT INTO version_recette(id,recette_id,numero,nature,version_parente_id,portions_ref,description,cree_le) VALUES(?,?,?,'variante',?,?,?,?)",
      [vid, parent.version.recette_id, n, parentId, parent.version.portions_ref, parent.version.description, t]);
    for (const i of parent.ingredients) run(
      'INSERT INTO ingredient_recette(id,version_id,rang,ingredient_id,quantite_base,unite_saisie_id,preparation,facultatif) VALUES(?,?,?,?,?,?,?,?)',
      [uuid7(), vid, i.rang, i.ingredient_id, i.quantite_base, i.unite_saisie_id, i.preparation, i.facultatif]);
    for (const e of parent.etapes) run(
      'INSERT INTO etape_recette(id,version_id,rang,instruction,duree_s,temperature_c) VALUES(?,?,?,?,?,?)',
      [uuid7(), vid, e.rang, e.instruction, e.duree_s, e.temperature_c]);
  });
  return vid;
}

export function versionsFigees() {
  return all(
    `SELECT v.id, v.numero, v.nature, v.portions_ref, r.titre
     FROM version_recette v JOIN recette r ON r.id=v.recette_id
     WHERE v.statut='figee' AND r.statut='active' AND r.proprietaire_utilisateur_id=? ORDER BY r.titre, v.numero`, [ctx.userId]);
}

/** Alertes selon les restrictions du foyer. Absence d'information = « inconnu », jamais « absent ». */
export function alertesRecette(ingredientsRecette) {
  const rs = restrictions().filter((r) => r.gravite !== 'preference');
  if (!rs.length) return [];
  const statuts = new Map(all('SELECT ingredient_id, allergene_id, statut FROM ingredient_allergene').map((r) => [r.ingredient_id + '|' + r.allergene_id, r.statut]));
  const ings = ingredientsRecette.map((i) => ({ ingredient_id: i.ingredient_id, nom: i.nom }));
  return alertesAllergenes(ings, rs, statuts);
}

/* ------------------------------ cuisine guidée ------------------------------ */

export const realisationEnCours = () => get("SELECT id FROM realisation WHERE foyer_id=? AND statut='en_cours' ORDER BY debut_le DESC LIMIT 1", [ctx.foyerId])?.id ?? null;

/** T-07 + T-08 : réalisation sur version figée, consommations proposées mises à l'échelle. */
export function demarrerRealisation(versionId, portions) {
  const id = uuid7();
  tx(() => {
    const v = get('SELECT portions_ref FROM version_recette WHERE id=?', [versionId]);
    run('INSERT INTO realisation(id,foyer_id,utilisateur_id,version_id,portions,etape_courante,debut_le) VALUES(?,?,?,?,?,1,?)',
      [id, ctx.foyerId, ctx.userId, versionId, portions, maintenant()]);
    for (const l of all('SELECT * FROM ingredient_recette WHERE version_id=? AND quantite_base IS NOT NULL ORDER BY rang', [versionId])) {
      const q = mettreALEchelle(l.quantite_base, v.portions_ref, portions);
      if (q > 0) run('INSERT INTO consommation_realisation(id,realisation_id,ingredient_id,quantite_proposee_base) VALUES(?,?,?,?)', [uuid7(), id, l.ingredient_id, q]);
    }
  });
  return id;
}

export function chargerRealisation(id) {
  const r = get('SELECT * FROM realisation WHERE id=?', [id]);
  if (!r) return null;
  const v = chargerVersion(r.version_id);
  const consommations = all(
    `SELECT c.*, i.nom_normalise AS nom, i.dimension_base AS dimension FROM consommation_realisation c
     JOIN ingredient i ON i.id=c.ingredient_id WHERE c.realisation_id=? ORDER BY i.nom_normalise`, [id]);
  return { realisation: r, ...v, consommations };
}

export function majEtape(id, n) { tx(() => run("UPDATE realisation SET etape_courante=? WHERE id=? AND statut='en_cours'", [n, id])); }

export const lotsPourIngredient = (ingredientId) => trierLotsFEFO(lotsActifs().filter((l) => l.ingredient_id === ingredientId));

/** T-09 : mouvement de consommation puis validation, dans la même transaction. */
export function validerConsommation(cid, lotId, quantiteBase) {
  tx(() => {
    const mid = insererMouvement(lotId, 'consommation', -quantiteBase, null);
    run("UPDATE consommation_realisation SET statut='validee', lot_id=?, quantite_validee_base=?, mouvement_id=? WHERE id=?", [lotId, quantiteBase, mid, cid]);
  });
}
export function refuserConsommation(cid) { tx(() => run("UPDATE consommation_realisation SET statut='refusee' WHERE id=?", [cid])); }

/** T-10 */
export function cloreRealisation(id, statut, note) {
  tx(() => {
    run('UPDATE realisation SET statut=?, fin_le=? WHERE id=?', [statut, maintenant(), id]);
    if (note && (note.note || note.commentaire)) {
      run('INSERT INTO note_realisation(id,realisation_id,utilisateur_id,note,difficulte,commentaire,cree_le) VALUES(?,?,?,?,?,?,?)',
        [uuid7(), id, ctx.userId, note.note || null, note.difficulte || null, note.commentaire || null, maintenant()]);
    }
  });
}

export const historiqueRealisations = () => all(
  `SELECT r.id, r.statut, r.portions, r.debut_le, rc.titre FROM realisation r
   JOIN version_recette v ON v.id=r.version_id JOIN recette rc ON rc.id=v.recette_id
   WHERE r.foyer_id=? ORDER BY r.debut_le DESC LIMIT 20`, [ctx.foyerId]);

export { versBase };
