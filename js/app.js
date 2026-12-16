// Point d'entrée : démarrage, routage par onglets, délégation d'événements.
import * as D from './data.js';
import * as P from './persistance.js';
import { demarrer } from './demarrage.js';
import { S, ACTIONS, BIND, definirRafraichir } from './etat.js';
import { esc, toast, messageErreur } from './ui.js';
import { vueInventaire } from './vue-inventaire.js';
import { vueRecettes } from './vue-recettes.js';
import { vueCuisine, dessinerMinuteurs, veille } from './vue-cuisine.js';
import { vueProfil, brancherProfil, appliquerApparence, sauvegardeConseillee } from './vue-profil.js';

const ICONES = {
  inventaire: '<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
  recettes: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>',
  cuisiner: '<path d="M6 10h12v6a4 4 0 01-4 4h-4a4 4 0 01-4-4z"/><path d="M8 10a4 4 0 118 0M12 6V3"/>',
  profil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
};
const ONGLETS = [['inventaire', 'Inventaire'], ['recettes', 'Recettes'], ['cuisiner', 'Cuisiner'], ['profil', 'Profil']];

const racine = document.getElementById('vue');
let jeton = 0;

async function dessiner() {
  const mon = ++jeton;
  const actif = document.activeElement;
  const lien = actif?.dataset?.bind && actif.tagName === 'INPUT' ? { bind: actif.dataset.bind, debut: actif.selectionStart, fin: actif.selectionEnd } : null;
  if (!D.ctx.userId) { racine.innerHTML = vueAccueil(); majNavigation(false); return; }
  let html;
  try {
    html = S.onglet === 'inventaire' ? vueInventaire()
      : S.onglet === 'recettes' ? vueRecettes()
      : S.onglet === 'cuisiner' ? vueCuisine()
      : await vueProfil();
  } catch (e) { html = `<section class="ecran"><div class="bandeau danger" role="alert">Erreur d'affichage : ${esc(messageErreur(e))}</div></section>`; console.error(e); }
  if (mon !== jeton) return;
  const rappel = sauvegardeConseillee() && S.onglet !== 'profil'
    ? '<div class="bandeau" role="note">Vous n\'avez pas de sauvegarde récente. <button class="btn petit" data-act="aller-profil">Sauvegarder</button></div>' : '';
  racine.innerHTML = rappel + html;
  if (S.onglet !== 'cuisiner') veille(false);
  majNavigation(true);
  if (S.onglet === 'profil') brancherProfil();
  if (lien) {
    const el = racine.querySelector(`[data-bind="${lien.bind}"]`);
    if (el) { el.focus(); try { el.setSelectionRange(lien.debut, lien.fin); } catch { /* type sans sélection */ } }
  }
  dessinerMinuteurs();
}
definirRafraichir(dessiner);

function majNavigation(visible) {
  const nav = document.getElementById('onglets');
  nav.hidden = !visible;
  nav.innerHTML = ONGLETS.map(([k, l]) => `<button class="onglet" data-act="onglet" data-k="${k}" ${S.onglet === k ? 'aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg><span>${l}</span></button>`).join('');
}

function vueAccueil() {
  return `<section class="ecran accueil"><h1>Bienvenue dans Cuisine Magique</h1>
    <p>Votre stock, vos recettes et votre cuisine guidée, sur votre appareil. Aucun compte n'est nécessaire et rien ne quitte votre téléphone.</p>
    <label>Comment vous appelez-vous ?<input id="onb-pseudo" autocomplete="nickname" required></label>
    <label>Nom de votre foyer<input id="onb-foyer" value="Maison" required></label>
    <button class="btn primaire grand" data-act="onb-valider">Commencer</button></section>`;
}

ACTIONS.onglet = (el) => { S.onglet = el.dataset.k; dessiner(); window.scrollTo(0, 0); };
ACTIONS['aller-profil'] = () => { S.onglet = 'profil'; dessiner(); };
ACTIONS['onb-valider'] = async () => {
  const pseudo = document.getElementById('onb-pseudo').value.trim();
  const foyer = document.getElementById('onb-foyer').value.trim();
  if (!pseudo || !foyer) { toast('Renseignez votre nom et celui du foyer.', 'erreur'); return; }
  const base = await (await fetch('data/ingredients-base.json')).json();
  D.creerProfil({ pseudonyme: pseudo, foyerNom: foyer, ingredientsBase: base });
  await P.sauvegarderMaintenant();
  P.demanderPersistance();
  toast('Votre espace est prêt.');
  dessiner();
};

BIND.inv = (el) => { S.recherche = el.value; dessiner(); };

/* délégation d'événements */
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  try { await fn(el, ev); } catch (e) { console.error(e); toast(messageErreur(e), 'erreur'); }
});
function lier(ev) {
  const el = ev.target.closest('[data-bind]');
  if (!el) return;
  const [ns, ...reste] = el.dataset.bind.split('.');
  try { BIND[ns]?.(el, reste.join('.')); } catch (e) { console.error(e); toast(messageErreur(e), 'erreur'); }
}
document.addEventListener('input', (ev) => { if (!['SELECT'].includes(ev.target.tagName) && ev.target.type !== 'checkbox') lier(ev); });
document.addEventListener('change', (ev) => { if (ev.target.tagName === 'SELECT' || ev.target.type === 'checkbox') lier(ev); });

/* état de l'application */
function majStatut() {
  const e = P.etatPersistance();
  const el = document.getElementById('statut');
  const hors = !navigator.onLine;
  el.innerHTML = `${hors ? '<span class="puce">Hors ligne</span>' : ''}<span class="puce ${e.erreur ? 'alerte' : ''}">${e.erreur ? 'Erreur d\'enregistrement' : e.enAttente ? 'Enregistrement…' : 'Enregistré'}</span>`;
}
P.surEtat(majStatut);
addEventListener('online', majStatut);
addEventListener('offline', majStatut);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installation = e; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.onglet === 'cuisiner') dessiner(); });

async function boot() {
  appliquerApparence();
  majStatut();
  try {
    const int = await demarrer();
    D.chargerContexte();
    if (!int.ok) toast('Attention : la vérification d\'intégrité a signalé un problème. Voir Profil.', 'erreur');
    if (D.ctx.userId) P.demanderPersistance();
    await dessiner();
    majStatut();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) {
    console.error(e);
    racine.innerHTML = `<section class="ecran"><div class="bandeau danger" role="alert"><strong>Démarrage impossible.</strong><br>${esc(e.message)}</div>
      <p class="aide">Vos données ne sont pas modifiées. Rechargez la page ; si le problème persiste, signalez-le avec ce message.</p></section>`;
  }
}
boot();
