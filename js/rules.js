// Règles déterministes (dossier §4.6). Aucune dépendance au navigateur ni à la base :
// ces fonctions sont testées sous Node (tests/rules.test.mjs).

/** Lit une quantité saisie : « 1,5 », « 1.5 », « 1/2 », « 1 1/2 ». Renvoie un nombre > 0 ou null. */
export function parseQuantite(texte) {
  if (typeof texte === 'number') return Number.isFinite(texte) && texte > 0 ? texte : null;
  const s = String(texte ?? '').trim().replace(',', '.');
  if (!s) return null;
  let m;
  let v;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) v = Number(m[1]) + Number(m[2]) / Number(m[3]);
  else if ((m = s.match(/^(\d+)\/(\d+)$/))) v = Number(m[1]) / Number(m[2]);
  else if (/^\d*\.?\d+$/.test(s)) v = Number(s);
  else return null;
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Quantité saisie -> quantité de base entière (mg, µl, milli-pièces). */
export function versBase(quantite, unite) {
  return Math.round((quantite * unite.facteur_base_num) / unite.facteur_base_den);
}

/** Quantité de base -> quantité dans une unité donnée (nombre, non arrondi). */
export function depuisBase(base, unite) {
  return (base * unite.facteur_base_den) / unite.facteur_base_num;
}

/** Passage masse <-> volume : uniquement via la densité (mg/ml), sinon refusé. */
export function convertirDimension(base, de, vers, densiteMgParMl) {
  if (de === vers) return base;
  if (!densiteMgParMl) throw new Error('conversion masse-volume refusee : densite inconnue');
  if (de === 'masse' && vers === 'volume') return Math.round((base * 1000) / densiteMgParMl);
  if (de === 'volume' && vers === 'masse') return Math.round((base * densiteMgParMl) / 1000);
  throw new Error('conversion impossible entre ' + de + ' et ' + vers);
}

/** Mise à l'échelle : arrondi à la moitié supérieure, division entière (§4.6). */
export function mettreALEchelle(q, portionsRef, portionsCible) {
  return Math.floor((q * portionsCible * 2 + portionsRef) / (2 * portionsRef));
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export const formaterNombre = (n) => nf.format(n);

/** Affichage lisible d'une quantité de base selon sa dimension. */
export function formaterQuantite(base, dimension) {
  if (dimension === 'masse') {
    if (base < 1000) return `${formaterNombre(base)} mg`;
    if (base < 1_000_000) return `${formaterNombre(base / 1000)} g`;
    return `${formaterNombre(base / 1_000_000)} kg`;
  }
  if (dimension === 'volume') {
    if (base < 1000) return `${formaterNombre(base)} µl`;
    if (base < 1_000_000) return `${formaterNombre(base / 1000)} ml`;
    return `${formaterNombre(base / 1_000_000)} l`;
  }
  const n = base / 1000;
  return `${formaterNombre(n)} ${n > 1 ? 'pièces' : 'pièce'}`;
}

/** JSON canonique : clés triées, sans espaces. */
export function canonique(v) {
  if (Array.isArray(v)) return '[' + v.map(canonique).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonique(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

/** Contenu figé d'une version (§4.6) : nature, portions, description, ingrédients et étapes ordonnés. */
export function contenuCanonique(version, ingredients, etapes) {
  const parRang = (a, b) => a.rang - b.rang;
  return {
    nature: version.nature,
    portions_ref: version.portions_ref,
    description: version.description ?? null,
    ingredients: [...ingredients].sort(parRang).map((i) => ({
      ingredient: i.ingredient_id,
      quantite_base: i.quantite_base ?? null,
      unite: i.unite_saisie_id ?? null,
      preparation: i.preparation ?? null,
      facultatif: Number(i.facultatif) ? 1 : 0,
    })),
    etapes: [...etapes].sort(parRang).map((e) => ({
      instruction: e.instruction,
      duree_s: e.duree_s ?? null,
      temperature_c: e.temperature_c ?? null,
    })),
  };
}

/** SHA-256 hexadécimal de l'UTF-8 du JSON canonique. */
export async function checksum(contenu) {
  const data = new TextEncoder().encode(canonique(contenu));
  const h = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Lots triés « premier périmé, premier sorti » : dates proches d'abord, sans date en dernier. */
export function trierLotsFEFO(lots) {
  return [...lots].sort((a, b) => {
    if (!a.date_limite !== !b.date_limite) return a.date_limite ? -1 : 1;
    if (a.date_limite !== b.date_limite) return a.date_limite < b.date_limite ? -1 : 1;
    return String(a.cree_le).localeCompare(String(b.cree_le));
  });
}

/** Alertes allergènes d'une recette pour des restrictions données. L'absence d'info = « inconnu ». */
export function alertesAllergenes(ingredients, restrictions, statuts) {
  // ingredients: [{ingredient_id, nom}], restrictions: [{allergene_id, libelle, gravite, membre}],
  // statuts: Map "ingredient|allergene" -> statut
  const parAllergene = new Map();
  for (const r of restrictions) {
    if (!parAllergene.has(r.allergene_id)) parAllergene.set(r.allergene_id, { libelle: r.libelle, membres: [], gravites: new Set() });
    const e = parAllergene.get(r.allergene_id);
    e.membres.push(r.membre);
    e.gravites.add(r.gravite);
  }
  const alertes = [];
  for (const [aid, info] of parAllergene) {
    const presents = [];
    const inconnus = [];
    for (const ing of ingredients) {
      const s = statuts.get(ing.ingredient_id + '|' + aid);
      if (s === 'absent_verifie') continue;
      if (!s || s === 'inconnu') inconnus.push(ing.nom);
      else presents.push(ing.nom);
    }
    if (!presents.length && !inconnus.length) continue;
    alertes.push({
      niveau: presents.length ? 'danger' : 'inconnu',
      allergene: info.libelle,
      membres: [...new Set(info.membres)],
      gravites: [...info.gravites],
      presents,
      inconnus,
    });
  }
  return alertes;
}
