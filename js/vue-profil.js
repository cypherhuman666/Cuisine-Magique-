import * as D from './data.js';
import * as P from './persistance.js';
import * as DB from './db.js';
import { octetsSauvegarde, importer } from './demarrage.js';
import { S, ACTIONS, render } from './etat.js';
import { esc, dialogue, options, toast, messageErreur } from './ui.js';

const TAILLES = { petit: 'Normale', moyen: 'Grande', grand: 'Très grande' };
const GRAVITES = { allergie: 'Allergie', intolerance: 'Intolérance', preference: 'Préférence (n\'est pas une allergie)' };
export const pref = (k, def) => localStorage.getItem('cm:' + k) ?? def;

export function appliquerApparence() {
  const r = document.documentElement;
  const t = pref('theme', 'auto');
  if (t === 'auto') r.removeAttribute('data-theme'); else r.dataset.theme = t;
  r.dataset.taille = pref('taille', 'petit');
}

export function joursDepuisSauvegarde() {
  const t = localStorage.getItem(P.DERNIERE_SAUVEGARDE_FICHIER);
  return t ? Math.floor((Date.now() - Date.parse(t)) / 86400000) : null;
}
export function sauvegardeConseillee() {
  const j = joursDepuisSauvegarde();
  if (j !== null && j < 14) return false;
  const n = DB.get('SELECT (SELECT COUNT(*) FROM lot_alimentaire) + (SELECT COUNT(*) FROM recette) AS n').n;
  return n > 0;
}

const Mo = (n) => (n == null ? 'inconnu' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo');

export async function vueProfil() {
  const p = D.profil();
  const membres = D.membres();
  const restr = D.restrictions();
  const stock = await P.statutStockage();
  const ps = P.etatPersistance();
  const int = DB.integrite();
  const j = joursDepuisSauvegarde();
  return `<section class="ecran"><div class="barre"><h1>Profil</h1></div>
    <h2>Moi et mon foyer</h2>
    <div class="carte pad"><div class="duo"><label>Pseudonyme<input id="p-pseudo" value="${esc(p.pseudonyme)}"></label>
      <label>Nom du foyer<input id="p-foyer" value="${esc(p.foyer)}"></label></div>
      <button class="btn" data-act="pro-renommer">Enregistrer</button></div>
    <h2>Membres et restrictions</h2>
    <p class="aide">Les restrictions servent à signaler les recettes concernées. Une préférence n'est jamais traitée comme une allergie. Aucune garantie d'absence d'allergène n'est donnée.</p>
    ${membres.map((m) => `<article class="carte pad"><strong>${esc(m.nom_affiche)}</strong> <span class="meta">· ${m.portions_defaut} portion${m.portions_defaut > 1 ? 's' : ''} par défaut</span>
      <ul class="liste-simple">${restr.filter((r) => r.membre_id === m.id).map((r) => `<li>${esc(r.libelle)} · ${esc(GRAVITES[r.gravite].split(' (')[0])}
        <button class="btn petit" data-act="pro-retirer-restr" data-m="${esc(m.id)}" data-a="${esc(r.allergene_id)}" aria-label="Retirer ${esc(r.libelle)}">Retirer</button></li>`).join('') || '<li class="meta">Aucune restriction déclarée.</li>'}</ul>
      <div class="actions-lot"><button class="btn petit" data-act="pro-restriction" data-m="${esc(m.id)}">Ajouter une restriction</button>
      <button class="btn petit" data-act="pro-membre-modifier" data-m="${esc(m.id)}" data-nom="${esc(m.nom_affiche)}" data-p="${m.portions_defaut}">Modifier</button></div></article>`).join('')}
    <button class="btn" data-act="pro-membre">Ajouter un membre du foyer</button>

    <h2>Données et sauvegarde</h2>
    <div class="carte pad">
      <p>Vos données restent sur cet appareil. ${stock.persistant ? '<span class="ok">Stockage protégé par le navigateur.</span>' : '<strong>Stockage non protégé :</strong> le navigateur peut l\'effacer (surtout sur iPhone si l\'application n\'est pas installée). Sauvegardez régulièrement.'}</p>
      <p class="meta">Espace utilisé : ${Mo(stock.usage)} · dernière écriture : ${ps.derniereEcriture ? new Date(ps.derniereEcriture).toLocaleString('fr-FR') : 'aucune cette session'}${ps.erreur ? ` · <strong>erreur : ${esc(ps.erreur)}</strong>` : ''}</p>
      <p class="meta">Dernière sauvegarde par fichier : ${j === null ? '<strong>jamais</strong>' : j === 0 ? 'aujourd\'hui' : `il y a ${j} jour${j > 1 ? 's' : ''}`}</p>
      <div class="actions-lot"><button class="btn primaire" data-act="pro-exporter">Sauvegarder dans un fichier</button>
      <button class="btn" data-act="pro-importer">Restaurer un fichier</button>
      <input type="file" id="fichier-import" accept=".sqlite,.db,application/octet-stream" hidden></div>
      <p class="meta">Intégrité de la base : ${int.ok ? '<span class="ok">saine</span>' : `<strong>problème détecté (${int.cles_etrangeres} clé(s) étrangère(s), ${esc(String(int.integrity_check))})</strong>`}</p>
      <p class="meta">Chiffrement : la version web n'est <strong>pas</strong> chiffrée au repos. Le chiffrement complet (SQLCipher) viendra avec la coque native.</p>
    </div>

    <h2>Apparence</h2>
    <div class="carte pad"><div class="duo"><label>Thème<select id="pref-theme">${[['auto', 'Automatique'], ['sombre', 'Sombre'], ['clair', 'Clair']].map(([k, l]) => `<option value="${k === 'sombre' ? 'dark' : k === 'clair' ? 'light' : 'auto'}" ${pref('theme', 'auto') === (k === 'sombre' ? 'dark' : k === 'clair' ? 'light' : 'auto') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Taille du texte<select id="pref-taille">${Object.entries(TAILLES).map(([k, l]) => `<option value="${k}" ${pref('taille', 'petit') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div></div>
    ${S.installation ? '<button class="btn" data-act="pro-installer">Installer l\'application</button>' : '<p class="aide">Pour installer : menu du navigateur, « Ajouter à l\'écran d\'accueil » (sur iPhone : Partager, puis « Sur l\'écran d\'accueil »).</p>'}

    <h2>Effacer mes données personnelles</h2>
    <div class="carte pad"><p class="meta">Anonymise votre profil. L'historique du stock et des recettes est conservé, rattaché à une identité neutre.</p>
      <button class="btn danger" data-act="pro-anonymiser">Anonymiser mon profil</button></div>
    <p class="meta pied">Cuisine Magique · tranche 1 (version web) · base v${DB.MIGRATIONS.length} · hors ligne</p>
  </section>`;
}

export function brancherProfil() {
  document.getElementById('pref-theme')?.addEventListener('change', (e) => { localStorage.setItem('cm:theme', e.target.value); appliquerApparence(); });
  document.getElementById('pref-taille')?.addEventListener('change', (e) => { localStorage.setItem('cm:taille', e.target.value); appliquerApparence(); });
  document.getElementById('fichier-import')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const octets = new Uint8Array(await f.arrayBuffer());
    dialogue({
      titre: 'Restaurer cette sauvegarde ?', danger: true, bouton: 'Remplacer mes données',
      corps: `<p>Toutes les données actuelles de cet appareil seront remplacées par le contenu de « ${esc(f.name)} ». Pensez à sauvegarder d'abord si vous n'êtes pas sûr.</p>`,
      async onSubmit() {
        await importer(octets);
        S.recettes.vue = null; S.cuisine.realisation = null;
        D.chargerContexte();
        toast('Sauvegarde restaurée.');
        location.reload();
      },
    });
  });
}

ACTIONS['pro-renommer'] = () => {
  try {
    const a = document.getElementById('p-pseudo').value.trim(), b = document.getElementById('p-foyer').value.trim();
    if (!a || !b) throw new Error('Pseudonyme et nom du foyer sont obligatoires.');
    D.renommerProfil(a, b); toast('Profil enregistré.'); render();
  } catch (e) { toast(messageErreur(e), 'erreur'); }
};
ACTIONS['pro-membre'] = () => dialogue({
  titre: 'Nouveau membre du foyer',
  corps: '<label>Nom affiché<input name="nom" required></label><label>Portions par défaut<input name="p" type="number" min="1" max="10" value="1" required></label>',
  onSubmit(fd) { D.ajouterMembre(fd.get('nom').trim(), Number(fd.get('p'))); render(); },
});
ACTIONS['pro-membre-modifier'] = (el) => dialogue({
  titre: 'Modifier le membre',
  corps: `<label>Nom affiché<input name="nom" required value="${esc(el.dataset.nom)}"></label><label>Portions par défaut<input name="p" type="number" min="1" max="10" value="${esc(el.dataset.p)}" required></label>`,
  onSubmit(fd) { D.majMembre(el.dataset.m, fd.get('nom').trim(), Number(fd.get('p'))); render(); },
});
ACTIONS['pro-restriction'] = (el) => dialogue({
  titre: 'Ajouter une restriction',
  corps: `<label>Allergène<select name="a">${options(D.allergenes(), 'id', (a) => a.libelle)}</select></label>
    <label>Gravité<select name="g"><option value="allergie">Allergie</option><option value="intolerance">Intolérance</option><option value="preference">Préférence (n'est pas une allergie)</option></select></label>`,
  onSubmit(fd) { D.definirRestriction(el.dataset.m, fd.get('a'), fd.get('g')); render(); },
});
ACTIONS['pro-retirer-restr'] = (el) => { D.retirerRestriction(el.dataset.m, el.dataset.a); render(); };

ACTIONS['pro-exporter'] = async () => {
  await P.sauvegarderMaintenant();
  const octets = octetsSauvegarde();
  const nom = `cuisine-magique-${new Date().toISOString().slice(0, 10)}.sqlite`;
  const url = URL.createObjectURL(new Blob([octets], { type: 'application/octet-stream' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nom });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  localStorage.setItem(P.DERNIERE_SAUVEGARDE_FICHIER, new Date().toISOString());
  toast('Sauvegarde téléchargée : ' + nom);
  render();
};
ACTIONS['pro-importer'] = () => document.getElementById('fichier-import').click();
ACTIONS['pro-anonymiser'] = () => dialogue({
  titre: 'Anonymiser votre profil ?', danger: true, bouton: 'Anonymiser',
  corps: '<p>Votre pseudonyme sera remplacé par « anonyme ». Cette action est définitive ; l\'historique reste conservé sous une identité neutre.</p>',
  onSubmit() { D.anonymiser(); toast('Profil anonymisé.'); render(); },
});
ACTIONS['pro-installer'] = async () => {
  const ev = S.installation; if (!ev) return;
  ev.prompt(); await ev.userChoice; S.installation = null; render();
};
