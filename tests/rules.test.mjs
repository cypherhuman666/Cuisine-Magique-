// Tests unitaires des règles déterministes (dossier §0.1 et §4.6). Lancer : npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuantite, versBase, depuisBase, convertirDimension, mettreALEchelle, formaterQuantite,
  canonique, contenuCanonique, checksum, trierLotsFEFO, alertesAllergenes } from '../js/rules.js';

const G = { facteur_base_num: 1000, facteur_base_den: 1 };
const KG = { facteur_base_num: 1000000, facteur_base_den: 1 };
const CAS = { facteur_base_num: 15000, facteur_base_den: 1 };
const PIECE = { facteur_base_num: 1000, facteur_base_den: 1 };

test('parseQuantite accepte virgule, point et fractions', () => {
  assert.equal(parseQuantite('1,5'), 1.5);
  assert.equal(parseQuantite('1.5'), 1.5);
  assert.equal(parseQuantite('1/2'), 0.5);
  assert.equal(parseQuantite('1 1/2'), 1.5);
  assert.equal(parseQuantite('0'), null);
  assert.equal(parseQuantite('-2'), null);
  assert.equal(parseQuantite('abc'), null);
  assert.equal(parseQuantite(''), null);
});

test('conversions d\'unités vers la base entière', () => {
  assert.equal(versBase(250, G), 250000);
  assert.equal(versBase(1.5, KG), 1500000);
  assert.equal(versBase(2, CAS), 30000);
  assert.equal(versBase(0.5, PIECE), 500);
  assert.equal(depuisBase(250000, G), 250);
});

test('masse <-> volume uniquement via la densité', () => {
  assert.throws(() => convertirDimension(1000, 'masse', 'volume', null), /densite/);
  assert.equal(convertirDimension(1_030_000, 'masse', 'volume', 1030), 1_000_000);
  assert.equal(convertirDimension(1_000_000, 'volume', 'masse', 1030), 1_030_000);
  assert.equal(convertirDimension(5, 'masse', 'masse', null), 5);
  assert.throws(() => convertirDimension(5, 'compte', 'masse', 1000));
});

test('mise à l\'échelle pour 1, 2, 4, 6 et 10 portions (référence 4)', () => {
  const q = 250000; // 250 g pour 4 portions
  assert.deepEqual([1, 2, 4, 6, 10].map((p) => mettreALEchelle(q, 4, p)), [62500, 125000, 250000, 375000, 625000]);
});

test('mise à l\'échelle : arrondi à la moitié supérieure, division entière', () => {
  assert.equal(mettreALEchelle(1, 4, 2), 1); // 0,5 -> 1
  assert.equal(mettreALEchelle(1, 4, 1), 0); // 0,25 -> 0
  assert.equal(mettreALEchelle(3, 4, 1), 1); // 0,75 -> 1
  assert.equal(mettreALEchelle(1000, 3, 10), 3333); // 3333,33 -> 3333
  assert.equal(mettreALEchelle(1000, 3, 5), 1667); // 1666,67 -> 1667
});

test('formatage des quantités', () => {
  assert.equal(formaterQuantite(500, 'masse'), '500 mg');
  assert.equal(formaterQuantite(250000, 'masse'), '250 g');
  assert.equal(formaterQuantite(1_500_000, 'masse'), '1,5 kg');
  assert.equal(formaterQuantite(250000, 'volume'), '250 ml');
  assert.equal(formaterQuantite(1000, 'compte'), '1 pièce');
  assert.equal(formaterQuantite(6000, 'compte'), '6 pièces');
});

test('JSON canonique : clés triées, sans espaces', () => {
  assert.equal(canonique({ b: 1, a: [2, { d: null, c: 'é' }] }), '{"a":[2,{"c":"é","d":null}],"b":1}');
});

const version = { nature: 'originale', portions_ref: 4, description: null };
const ingredients = [
  { rang: 2, ingredient_id: 'ing-lait', quantite_base: 500000, unite_saisie_id: 'unite-ml', preparation: null, facultatif: 0 },
  { rang: 1, ingredient_id: 'ing-farine', quantite_base: 250000, unite_saisie_id: 'unite-g', preparation: 'tamisée', facultatif: 0 },
];
const etapes = [{ rang: 1, instruction: 'Mélanger', duree_s: 60, temperature_c: null }];

test('checksum canonique : vecteur de référence commun aux plateformes', async () => {
  // Vecteur confirmé par une implémentation Python indépendante (json.dumps trié, sans espaces,
  // ensure_ascii=False). Il doit rester identique sous SQLCipher / coque native (dossier §7.2).
  const REFERENCE = '4166809baeb3f4555d94f0dfa02f9eed8d991ec6a1e037552cc00fcaa82a3745';
  const c = await checksum(contenuCanonique(version, ingredients, etapes));
  assert.equal(c, REFERENCE);
  assert.equal(c, await checksum(contenuCanonique(version, [...ingredients].reverse(), etapes)), "indépendant de l'ordre de lecture");
});

test('checksum : toute modification du contenu change l\'empreinte', async () => {
  const base = await checksum(contenuCanonique(version, ingredients, etapes));
  const autre = structuredClone(ingredients); autre[0].quantite_base = 500001;
  assert.notEqual(base, await checksum(contenuCanonique(version, autre, etapes)));
  assert.notEqual(base, await checksum(contenuCanonique({ ...version, portions_ref: 6 }, ingredients, etapes)));
  assert.notEqual(base, await checksum(contenuCanonique(version, ingredients, [{ ...etapes[0], duree_s: 61 }])));
});

test('lots triés par date limite proche, sans date en dernier', () => {
  const lots = [
    { id: 'a', date_limite: null, cree_le: '2026-01-01' },
    { id: 'b', date_limite: '2026-03-01', cree_le: '2026-01-02' },
    { id: 'c', date_limite: '2026-02-01', cree_le: '2026-01-03' },
  ];
  assert.deepEqual(trierLotsFEFO(lots).map((l) => l.id), ['c', 'b', 'a']);
});

test('allergènes : absence d\'information = inconnu, jamais absent', () => {
  const ings = [{ ingredient_id: 'i1', nom: 'farine' }, { ingredient_id: 'i2', nom: 'lait' }, { ingredient_id: 'i3', nom: 'sel' }];
  const restr = [{ allergene_id: 'alg-lait', libelle: 'Lait', gravite: 'allergie', membre: 'Léa' }];
  const statuts = new Map([['i2|alg-lait', 'present_confirme'], ['i3|alg-lait', 'absent_verifie']]);
  const a = alertesAllergenes(ings, restr, statuts);
  assert.equal(a.length, 1);
  assert.equal(a[0].niveau, 'danger');
  assert.deepEqual(a[0].presents, ['lait']);
  assert.deepEqual(a[0].inconnus, ['farine']);
  const b = alertesAllergenes(ings, restr, new Map());
  assert.equal(b[0].niveau, 'inconnu');
  assert.deepEqual(b[0].inconnus, ['farine', 'lait', 'sel']);
  const c = alertesAllergenes([ings[2]], restr, statuts);
  assert.deepEqual(c, []);
});
