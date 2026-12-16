import * as D from './data.js';
import { formaterQuantite, formaterNombre, parseQuantite } from './rules.js';
import { S, ACTIONS, render } from './etat.js';
import { esc, dialogue, toast, formaterDuree, horloge, beep, messageErreur, joursAvant } from './ui.js';

const C = () => S.cuisine;

/* ------------------------------ minuteurs (mémoire) ------------------------------ */
const minuteurs = [];
let horloge1s = null;
export function dessinerMinuteurs() {
  const zone = document.getElementById('minuteurs');
  if (!zone) return;
  zone.hidden = minuteurs.length === 0;
  zone.innerHTML = minuteurs.map((m, i) => {
    const reste = Math.max(0, Math.round((m.fin - Date.now()) / 1000));
    return `<div class="minuteur ${reste === 0 ? 'fini' : ''}"><span>${esc(m.label)}</span>
      <strong>${reste === 0 ? 'Terminé' : horloge(reste)}</strong>
      <button class="btn petit" data-act="min-stop" data-i="${i}">${reste === 0 ? 'OK' : 'Arrêter'}</button></div>`;
  }).join('');
}
function tic() {
  for (const m of minuteurs) {
    if (!m.sonne && Date.now() >= m.fin) { m.sonne = true; beep(); toast(`Minuteur terminé : ${m.label}`); }
  }
  dessinerMinuteurs();
  if (!minuteurs.length) { clearInterval(horloge1s); horloge1s = null; }
}
function lancerMinuteur(label, secondes) {
  minuteurs.push({ label, fin: Date.now() + secondes * 1000, sonne: false });
  if (!horloge1s) horloge1s = setInterval(tic, 1000);
  tic();
}
ACTIONS['min-stop'] = (el) => { minuteurs.splice(Number(el.dataset.i), 1); dessinerMinuteurs(); };

/* ------------------------------- écran maintenu allumé ------------------------------- */
let verrou = null;
export async function veille(actif) {
  try {
    if (actif && !verrou && 'wakeLock' in navigator) {
      verrou = await navigator.wakeLock.request('screen');
      verrou.addEventListener('release', () => { verrou = null; });
    } else if (!actif && verrou) { await verrou.release(); verrou = null; }
  } catch { /* non supporté ou refusé : la cuisine fonctionne sans */ }
}

/* ------------------------------------- vues ------------------------------------- */
export function vueCuisine() {
  const id = C().realisation ?? D.realisationEnCours();
  C().realisation = id;
  if (id) return vueEnCours(id);
  veille(false);
  const figees = D.versionsFigees();
  const hist = D.historiqueRealisations();
  return `<section class="ecran"><div class="barre"><h1>Cuisiner</h1></div>
    ${figees.length ? `<p class="aide">Choisissez une recette figée. Les quantités sont mises à l'échelle et la consommation du stock vous est proposée, jamais appliquée sans votre validation.</p>
      <div class="liste">${figees.map((v) => `<article class="carte"><button class="ligne-stock" data-act="cui-demarrer" data-vid="${esc(v.id)}" data-ref="${v.portions_ref}" data-titre="${esc(v.titre)}">
        <span class="nom">${esc(v.titre)}</span><span class="meta">version ${v.numero} · pour ${v.portions_ref} portion${v.portions_ref > 1 ? 's' : ''}</span></button></article>`).join('')}</div>`
      : `<div class="vide"><p><strong>Aucune recette prête.</strong></p><p>Rédigez une recette dans l'onglet Recettes, puis figez-la : elle apparaîtra ici.</p></div>`}
    ${hist.length ? `<h2>Dernières réalisations</h2><ul class="liste-simple">${hist.map((h) => `<li>${esc(h.titre)} · ${h.portions} portion${h.portions > 1 ? 's' : ''} · <span class="meta">${h.statut === 'terminee' ? 'terminée' : h.statut === 'abandonnee' ? 'abandonnée' : 'en cours'} le ${esc(h.debut_le.slice(0, 10).split('-').reverse().join('/'))}</span></li>`).join('')}</ul>` : ''}
  </section>`;
}

export function demarrerDialogue({ vid, ref, titre }) {
  const defaut = D.membres().reduce((t, m) => t + m.portions_defaut, 0) || ref;
  dialogue({
    titre, bouton: 'Commencer',
    corps: `<label>Nombre de portions<input name="portions" type="number" min="1" max="99" value="${defaut}" required></label>
      <p class="aide">Référence de la recette : ${esc(ref)} portions.</p>`,
    onSubmit(fd) {
      C().realisation = D.demarrerRealisation(vid, Math.round(Number(fd.get('portions'))));
      C().segment = 'etapes';
      S.onglet = 'cuisiner';
      render();
    },
  });
}
ACTIONS['cui-demarrer'] = (el) => demarrerDialogue({ vid: el.dataset.vid, ref: Number(el.dataset.ref), titre: el.dataset.titre });

function vueEnCours(id) {
  const r = D.chargerRealisation(id);
  veille(true);
  const seg = C().segment;
  const n = r.etapes.length;
  const courante = Math.min(Math.max(r.realisation.etape_courante ?? 1, 1), n);
  const e = r.etapes[courante - 1];
  const entete = `<div class="barre"><h1>${esc(r.recette.titre)}</h1></div>
    <p class="meta">${r.realisation.portions} portion${r.realisation.portions > 1 ? 's' : ''} · version ${r.version.numero}</p>
    <div class="segments" role="tablist">${[['etapes', 'Pas à pas'], ['ingredients', 'Ingrédients'], ['stock', 'Stock']].map(([k, l]) =>
      `<button role="tab" aria-selected="${seg === k}" class="segment ${seg === k ? 'actif' : ''}" data-act="cui-segment" data-seg="${k}">${l}</button>`).join('')}</div>`;
  let corps = '';
  if (seg === 'etapes') {
    corps = `<div class="etape-grande"><p class="meta">Étape ${courante} / ${n}</p>
      <p class="texte-etape">${esc(e.instruction)}</p>
      <div class="puces">${e.temperature_c != null ? `<span class="puce">${e.temperature_c} °C</span>` : ''}${e.duree_s ? `<span class="puce">${esc(formaterDuree(e.duree_s))}</span>` : ''}</div>
      ${e.duree_s ? `<button class="btn grand" data-act="cui-minuteur" data-s="${e.duree_s}" data-l="${esc(`Étape ${courante}`)}">Lancer le minuteur · ${esc(formaterDuree(e.duree_s))}</button>` : ''}</div>
      <div class="nav-etapes"><button class="btn grand" data-act="cui-etape" data-d="-1" ${courante === 1 ? 'disabled' : ''}>‹ Précédente</button>
      <button class="btn grand primaire" data-act="cui-etape" data-d="1">${courante === n ? 'Terminer ›' : 'Suivante ›'}</button></div>`;
  } else if (seg === 'ingredients') {
    const porte = D.chargerVersion(r.realisation.version_id);
    const cons = new Map(r.consommations.map((c) => [c.ingredient_id, c]));
    corps = `<ul class="liste-simple gros">${porte.ingredients.map((i) => {
      const c = cons.get(i.ingredient_id);
      return `<li>${i.quantite_base === null ? `<strong>${esc(i.nom)}</strong> <span class="meta">au goût</span>`
        : `<strong>${esc(formaterQuantite(c?.quantite_proposee_base ?? i.quantite_base, i.dimension))}</strong> ${esc(i.nom)}`}${i.preparation ? `, ${esc(i.preparation)}` : ''}${i.facultatif ? ' <span class="meta">(facultatif)</span>' : ''}</li>`;
    }).join('')}</ul>`;
  } else {
    corps = vueStock(r);
  }
  return `<section class="ecran">${entete}${corps}</section>`;
}

function vueStock(r) {
  const restantes = r.consommations.filter((c) => c.statut === 'proposee').length;
  return `<p class="aide">Rien n'est déduit sans votre validation. Choisissez le lot réellement utilisé (le plus proche de sa date limite est proposé en premier).</p>
  <div class="liste">${r.consommations.map((c) => {
    const entete = `<strong>${esc(c.nom)}</strong> · <span class="meta">prévu ${esc(formaterQuantite(c.quantite_proposee_base, c.dimension))}</span>`;
    if (c.statut === 'validee') return `<article class="carte pad">${entete}<p class="ok">Déduit : ${esc(formaterQuantite(c.quantite_validee_base, c.dimension))}</p></article>`;
    if (c.statut === 'refusee') return `<article class="carte pad">${entete}<p class="meta">Non déduit du stock.</p></article>`;
    const lots = D.lotsPourIngredient(c.ingredient_id);
    const premier = lots[0];
    const valeurDefaut = premier ? formaterNombre(Math.min(c.quantite_proposee_base, premier.restant) / 1000).replace(/\s/g, '').replace(',', '.') : '';
    const unite = c.dimension === 'masse' ? 'g' : c.dimension === 'volume' ? 'ml' : 'pièces';
    return `<article class="carte pad" data-conso="${esc(c.id)}">${entete}
      ${lots.length ? `<div class="duo"><label>Lot<select data-lot>${lots.map((l) => {
        const j = joursAvant(l.date_limite);
        return `<option value="${esc(l.id)}" data-max="${l.restant}">${esc(l.emplacement)} · reste ${esc(formaterQuantite(l.restant, l.dimension))}${l.date_limite ? ` · ${j < 0 ? 'périmé' : 'dlc ' + esc(l.date_limite)}` : ''}</option>`;
      }).join('')}</select></label>
      <label>Quantité (${unite})<input data-qte inputmode="decimal" value="${esc(valeurDefaut)}"></label></div>
      <div class="actions-lot"><button class="btn primaire" data-act="cui-valider" data-id="${esc(c.id)}" data-dim="${esc(c.dimension)}">Valider</button>
      <button class="btn" data-act="cui-refuser" data-id="${esc(c.id)}">Ne pas déduire</button></div>`
      : `<p class="meta">Aucun lot en stock pour cet ingrédient.</p><div class="actions-lot"><button class="btn" data-act="cui-refuser" data-id="${esc(c.id)}">Ne pas déduire</button></div>`}
    </article>`;
  }).join('')}</div>
  <div class="actions-bas"><button class="btn primaire" data-act="cui-clore" data-restantes="${restantes}">Terminer la recette</button>
  <button class="btn danger" data-act="cui-abandonner">Abandonner</button></div>`;
}

ACTIONS['cui-segment'] = (el) => { C().segment = el.dataset.seg; render(); };
ACTIONS['cui-minuteur'] = (el) => lancerMinuteur(el.dataset.l, Number(el.dataset.s));
ACTIONS['cui-etape'] = (el) => {
  const r = D.chargerRealisation(C().realisation);
  const n = r.etapes.length;
  const suivante = (r.realisation.etape_courante ?? 1) + Number(el.dataset.d);
  if (suivante > n) { C().segment = 'stock'; toast('Dernière étape faite. Vérifiez ce qui sort du stock.'); render(); return; }
  D.majEtape(C().realisation, Math.max(1, suivante));
  render();
};

ACTIONS['cui-valider'] = (el) => {
  const carte = el.closest('[data-conso]');
  const lot = carte.querySelector('[data-lot]').value;
  const q = parseQuantite(carte.querySelector('[data-qte]').value);
  if (!q) { toast('Saisissez la quantité réellement utilisée.', 'erreur'); return; }
  try { D.validerConsommation(el.dataset.id, lot, Math.round(q * 1000)); toast('Stock mis à jour.'); render(); }
  catch (e) { toast(messageErreur(e), 'erreur'); }
};
ACTIONS['cui-refuser'] = (el) => { try { D.refuserConsommation(el.dataset.id); render(); } catch (e) { toast(messageErreur(e), 'erreur'); } };

ACTIONS['cui-clore'] = (el) => {
  const restantes = Number(el.dataset.restantes);
  dialogue({
    titre: 'Terminer la recette', bouton: 'Terminer',
    corps: `${restantes ? `<p class="bandeau">${restantes} consommation${restantes > 1 ? 's' : ''} non traitée${restantes > 1 ? 's' : ''} : ${restantes > 1 ? 'elles ne seront' : 'elle ne sera'} pas déduite${restantes > 1 ? 's' : ''} du stock.</p>` : ''}
      <div class="duo"><label>Note (1 à 5)<input name="note" type="number" min="1" max="5"></label><label>Difficulté (1 à 5)<input name="diff" type="number" min="1" max="5"></label></div>
      <label>Commentaire<textarea name="com" rows="2"></textarea></label>`,
    onSubmit(fd) {
      D.cloreRealisation(C().realisation, 'terminee', { note: Number(fd.get('note')) || null, difficulte: Number(fd.get('diff')) || null, commentaire: fd.get('com').trim() });
      C().realisation = null; toast('Bon appétit !'); render();
    },
  });
};
ACTIONS['cui-abandonner'] = () => {
  dialogue({
    titre: 'Abandonner cette réalisation ?', bouton: 'Abandonner', danger: true,
    corps: '<p>Les consommations déjà validées restent enregistrées dans le stock ; les autres ne seront pas déduites.</p>',
    onSubmit() { D.cloreRealisation(C().realisation, 'abandonnee'); C().realisation = null; render(); },
  });
};
