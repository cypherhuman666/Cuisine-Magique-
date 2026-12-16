// Persistance web : la base SQLite est sérialisée dans IndexedDB après chaque transaction.
// OPFS sera mesuré en tranche 0 ; en attendant, la sauvegarde par fichier est obligatoire (§1.9).
import { exporter, appliquerPragmas } from './db.js';

const BASE = 'cuisine-magique';
const STORE = 'fichiers';

function ouvrirIdb() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idb(mode, fn) {
  const d = await ouvrirIdb();
  return new Promise((ok, ko) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); ok(req.result); };
    t.onerror = () => { d.close(); ko(t.error); };
    t.onabort = () => { d.close(); ko(t.error); };
  });
}

export const lireBase = () => idb('readonly', (s) => s.get('base'));
const ecrireBase = (octets) => idb('readwrite', (s) => s.put(octets, 'base'));

const etat = { derniereEcriture: null, enAttente: false, erreur: null };
export const etatPersistance = () => ({ ...etat });
let minuteur = null;
let ecoute = () => {};
export const surEtat = (fn) => { ecoute = fn; };

export async function sauvegarderMaintenant() {
  clearTimeout(minuteur);
  minuteur = null;
  try {
    const octets = exporter();
    appliquerPragmas(); // export() réinitialise les pragmas du moteur
    await ecrireBase(octets);
    etat.derniereEcriture = new Date().toISOString();
    etat.enAttente = false;
    etat.erreur = null;
  } catch (e) {
    etat.erreur = e.message;
  }
  ecoute();
}

export function planifierSauvegarde() {
  etat.enAttente = true;
  clearTimeout(minuteur);
  minuteur = setTimeout(sauvegarderMaintenant, 300);
  ecoute();
}

export function surSortie() {
  const flush = () => { if (etat.enAttente) sauvegarderMaintenant(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('pagehide', flush);
}

export async function demanderPersistance() {
  if (!navigator.storage?.persist) return { supporte: false, persistant: false };
  const deja = await navigator.storage.persisted();
  return { supporte: true, persistant: deja || (await navigator.storage.persist()) };
}

export async function statutStockage() {
  const p = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  const e = navigator.storage?.estimate ? await navigator.storage.estimate() : {};
  return { persistant: p, usage: e.usage ?? null, quota: e.quota ?? null };
}

export const DERNIERE_SAUVEGARDE_FICHIER = 'cm:derniere-sauvegarde-fichier';
