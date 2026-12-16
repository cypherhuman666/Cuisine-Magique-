import * as D from './data.js';
import { versBase, depuisBase, parseQuantite, mettreALEchelle, formaterQuantite, formaterNombre } from './rules.js';
import { S, ACTIONS, BIND, render } from './etat.js';
import { demarrerDialogue } from './vue-cuisine.js';
import { esc, dialogue, options, toast, messageErreur, UNITE_DEFAUT, NATURES, formaterDuree } from './ui.js';

const R = () => S.recettes;

export function vueRecettes() {
  const v = R().vue;
  if (v?.nom === 'editeur') return vueEditeur(v);
  if (v?.nom === 'recette') return vueDetail(v);
  const liste = D.recettes();
  return `<section class="ecran">
    <div class="barre"><h1>Recettes</h1><button class="btn primaire" data-act="rec-nouvelle">Nouvelle recette</button></div>
    ${liste.length ? `<div class="liste">${liste.map((r) => `
      <article class="carte"><button class="ligne-stock" data-act="rec-ouvrir" data-id="${esc(r.id)}">
        <span class="nom">${esc(r.titre)}</span>
        <span class="meta">${r.nb_versions} version${r.nb_versions > 1 ? 's' : ''} · ${r.nb_figees} figée${r.nb_figees > 1 ? 's' : ''}</span>
      </button></article>`).join('')}</div>`
      : `<div class="vide"><p><strong>Aucune recette pour l'instant.</strong></p>
         <p>Créez votre première recette : vous la rédigez en brouillon, puis vous la figez pour pouvoir la cuisiner. Une version figée ne change plus ; on crée une variante pour l'adapter.</p></div>`}
  </section>`;
}

/* ----------------------------------- détail ----------------------------------- */

function vueDetail(v) {
  const rec = D.recette(v.id);
  const vers = D.versions(v.id);
  if (!v.vid || !vers.some((x) => x.id === v.vid)) v.vid = vers[vers.length - 1].id;
  const c = D.chargerVersion(v.vid);
  const ver = c.version;
  v.portions ||= ver.portions_ref;
  const alertes = D.alertesRecette(c.ingredients);
  const srcs = D.sources(v.id);
  const figee = ver.statut === 'figee';
  return `<section class="ecran">
    <div class="barre"><button class="btn" data-act="rec-retour">‹ Recettes</button></div>
    <h1>${esc(rec.titre)}</h1>
    <div class="puces">${vers.map((x) => `<button class="puce bouton ${x.id === v.vid ? 'actif' : ''}" data-act="rec-version" data-vid="${esc(x.id)}">v${x.numero}${x.statut === 'figee' ? '' : ' (brouillon)'}</button>`).join('')}</div>
    <p class="meta">${esc(NATURES[ver.nature])}${ver.version_parente_id ? ` · variante de la version ${esc(vers.find((x) => x.id === ver.version_parente_id)?.numero ?? '?')}` : ''} · ${figee ? 'figée, immuable' : 'brouillon, modifiable'}</p>
    ${srcs.map((s) => `<p class="meta">Source : ${esc(s.reference)}${s.url ? ` · <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">lien</a>` : ''}${s.consulte_le ? ` · consultée le ${esc(s.consulte_le)}` : ''}</p>`).join('')}
    ${alertes.map((a) => a.niveau === 'danger'
      ? `<div class="bandeau danger" role="alert"><strong>Attention · ${esc(a.allergene)}</strong> (${esc(a.membres.join(', '))}) : ${esc(a.presents.join(', '))} contient ou peut contenir cet allergène.${a.inconnus.length ? ` Non renseigné pour : ${esc(a.inconnus.join(', '))}.` : ''}</div>`
      : `<div class="bandeau" role="note"><strong>${esc(a.allergene)} : information inconnue</strong> (${esc(a.membres.join(', '))}) pour ${esc(a.inconnus.join(', '))}. L'absence d'information ne signifie pas l'absence d'allergène : vérifiez les emballages.</div>`).join('')}
    ${ver.description ? `<p>${esc(ver.description)}</p>` : ''}
    <div class="stepper" role="group" aria-label="Portions">
      <button class="btn rond" data-act="rec-portions" data-d="-1" aria-label="Moins de portions">−</button>
      <span><strong>${v.portions}</strong> portion${v.portions > 1 ? 's' : ''}</span>
      <button class="btn rond" data-act="rec-portions" data-d="1" aria-label="Plus de portions">+</button>
    </div>
    <h2>Ingrédients</h2>
    <ul class="liste-simple">${c.ingredients.map((i) => `<li>${i.quantite_base === null
      ? `<strong>${esc(i.nom)}</strong> <span class="meta">au goût</span>`
      : `<strong>${esc(formaterQuantite(mettreALEchelle(i.quantite_base, ver.portions_ref, v.portions), i.dimension))}</strong> ${esc(i.nom)}`}${i.preparation ? `, ${esc(i.preparation)}` : ''}${i.facultatif ? ' <span class="meta">(facultatif)</span>' : ''}</li>`).join('') || '<li class="meta">Aucun ingrédient pour l\'instant.</li>'}</ul>
    <h2>Étapes</h2>
    <ol class="etapes">${c.etapes.map((e) => `<li>${esc(e.instruction)}${e.duree_s ? ` <span class="puce">${esc(formaterDuree(e.duree_s))}</span>` : ''}${e.temperature_c != null ? ` <span class="puce">${e.temperature_c} °C</span>` : ''}</li>`).join('') || '<li class="meta">Aucune étape pour l\'instant.</li>'}</ol>
    <div class="actions-bas">
      ${figee ? `<button class="btn primaire" data-act="rec-cuisiner" data-vid="${esc(ver.id)}">Cuisiner</button>
        <button class="btn" data-act="rec-variante" data-vid="${esc(ver.id)}">Créer une variante</button>
        <button class="btn" data-act="rec-verifier" data-vid="${esc(ver.id)}">Vérifier l'intégrité</button>`
        : `<button class="btn primaire" data-act="rec-editer" data-vid="${esc(ver.id)}">Modifier le brouillon</button>
        <button class="btn" data-act="rec-figer" data-vid="${esc(ver.id)}">Figer cette version</button>`}
    </div>
  </section>`;
}

ACTIONS['rec-ouvrir'] = (el) => { R().vue = { nom: 'recette', id: el.dataset.id }; render(); };
ACTIONS['rec-retour'] = () => { R().vue = null; render(); };
ACTIONS['rec-version'] = (el) => { R().vue.vid = el.dataset.vid; R().vue.portions = 0; render(); };
ACTIONS['rec-portions'] = (el) => { const v = R().vue; v.portions = Math.max(1, Math.min(99, v.portions + Number(el.dataset.d))); render(); };

ACTIONS['rec-nouvelle'] = () => {
  dialogue({
    titre: 'Nouvelle recette',
    corps: `<label>Titre<input name="titre" required maxlength="120"></label>
      <div class="duo"><label>Portions<input name="portions" type="number" min="1" max="99" value="4" required></label>
      <label>Nature<select name="nature"><option value="personnelle">Ma recette</option><option value="originale">Originale (création)</option><option value="importee">Importée d'une source</option></select></label></div>
      <label>Description (facultatif)<textarea name="description" rows="2"></textarea></label>
      <fieldset><legend>Source (facultatif)</legend>
      <div class="duo"><label>Type<select name="stype"><option value="livre">Livre</option><option value="site">Site</option><option value="video">Vidéo</option><option value="personne">Personne</option><option value="autre">Autre</option></select></label>
      <label>Référence<input name="sref" placeholder="titre, nom, page…"></label></div>
      <label>Adresse web<input name="surl" type="url"></label></fieldset>`,
    bouton: 'Créer le brouillon',
    onSubmit(fd) {
      const r = D.creerRecette({
        titre: fd.get('titre').trim(), nature: fd.get('nature'), portions: Number(fd.get('portions')), description: fd.get('description').trim(),
        source: { type: fd.get('stype'), reference: fd.get('sref').trim(), url: fd.get('surl').trim() },
      });
      R().vue = { nom: 'recette', id: r.recetteId, vid: r.versionId };
      ouvrirEditeur(r.versionId);
    },
  });
};

ACTIONS['rec-variante'] = (el) => {
  const vid = D.creerVariante(el.dataset.vid);
  toast('Variante créée en brouillon : l\'original reste intact.');
  R().vue.vid = vid;
  ouvrirEditeur(vid);
};
ACTIONS['rec-verifier'] = async (el) => {
  const r = await D.verifierVersion(el.dataset.vid);
  toast(r.ok ? 'Contenu intègre : l\'empreinte correspond.' : 'Alerte : l\'empreinte ne correspond plus. Restaurez une sauvegarde.', r.ok ? 'info' : 'erreur');
};
ACTIONS['rec-figer'] = (el) => {
  dialogue({
    titre: 'Figer cette version ?', bouton: 'Figer',
    corps: '<p>Une version figée ne peut plus être modifiée (ni ses ingrédients, ni ses étapes). Pour l\'adapter, vous créerez une variante. Elle devient utilisable en cuisine.</p>',
    async onSubmit() { await D.figerVersion(el.dataset.vid); toast('Version figée.'); render(); },
  });
};
ACTIONS['rec-cuisiner'] = (el) => {
  const c = D.chargerVersion(el.dataset.vid);
  demarrerDialogue({ vid: c.version.id, ref: c.version.portions_ref, titre: c.recette.titre });
};
ACTIONS['rec-editer'] = (el) => ouvrirEditeur(el.dataset.vid);

/* ----------------------------------- éditeur ----------------------------------- */

function ouvrirEditeur(vid) {
  const c = D.chargerVersion(vid);
  const unites = D.unites();
  R().vue = {
    ...R().vue, nom: 'editeur', vid, retour: c.version.recette_id,
    titre: c.recette.titre, numero: c.version.numero, portions: c.version.portions_ref, description: c.version.description ?? '',
    ings: c.ingredients.map((i) => ({
      ingredient_id: i.ingredient_id,
      q: i.quantite_base === null ? '' : formaterNombre(depuisBase(i.quantite_base, unites.find((u) => u.id === i.unite_saisie_id))).replace(/\s/g, '').replace(',', '.'),
      unite_id: i.unite_saisie_id, preparation: i.preparation ?? '', facultatif: !!i.facultatif,
    })),
    etapes: c.etapes.map((e) => ({ instruction: e.instruction, min: e.duree_s ? String(e.duree_s / 60) : '', temp: e.temperature_c ?? '' })),
  };
  render();
}

function vueEditeur(ed) {
  const ings = D.ingredients();
  const unites = D.unites();
  const dim = (id) => ings.find((i) => i.id === id)?.dimension_base;
  return `<section class="ecran">
    <h1>${esc(ed.titre)} <span class="meta">v${ed.numero} · brouillon</span></h1>
    <div class="duo"><label>Portions de référence<input type="number" min="1" max="99" value="${esc(ed.portions)}" data-bind="ed.portions"></label></div>
    <label>Description (facultatif)<textarea rows="2" data-bind="ed.description">${esc(ed.description)}</textarea></label>
    <h2>Ingrédients</h2>
    ${ed.ings.map((l, i) => `<div class="ligne-edit">
      <label>Ingrédient<select data-bind="ed.ings.${i}.ingredient_id" data-rerender>${options(ings, 'id', (x) => x.nom_normalise, l.ingredient_id)}</select></label>
      <div class="duo"><label>Quantité<input inputmode="decimal" placeholder="vide = au goût" value="${esc(l.q)}" data-bind="ed.ings.${i}.q"></label>
      <label>Unité<select data-bind="ed.ings.${i}.unite_id">${options(unites.filter((u) => u.dimension === dim(l.ingredient_id)), 'id', (u) => u.symbole, l.unite_id)}</select></label></div>
      <label>Préparation<input value="${esc(l.preparation)}" placeholder="émincé, tamisée…" data-bind="ed.ings.${i}.preparation"></label>
      <div class="rang"><label class="case"><input type="checkbox" ${l.facultatif ? 'checked' : ''} data-bind="ed.ings.${i}.facultatif"> Facultatif</label>
      <button class="btn petit danger" data-act="ed-suppr-ing" data-i="${i}">Retirer</button></div></div>`).join('')}
    <div class="actions-bas"><button class="btn" data-act="ed-ajout-ing">Ajouter un ingrédient</button>
      <button class="btn" data-act="ed-nouvel-ing">Ingrédient absent de la liste ?</button></div>
    <h2>Étapes</h2>
    ${ed.etapes.map((e, i) => `<div class="ligne-edit"><label>Étape ${i + 1}<textarea rows="2" data-bind="ed.etapes.${i}.instruction">${esc(e.instruction)}</textarea></label>
      <div class="duo"><label>Durée (min)<input inputmode="decimal" value="${esc(e.min)}" data-bind="ed.etapes.${i}.min"></label>
      <label>Température (°C)<input inputmode="numeric" value="${esc(e.temp)}" data-bind="ed.etapes.${i}.temp"></label></div>
      <div class="rang"><span>
        <button class="btn petit" data-act="ed-monter" data-i="${i}" aria-label="Monter l'étape" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn petit" data-act="ed-descendre" data-i="${i}" aria-label="Descendre l'étape" ${i === ed.etapes.length - 1 ? 'disabled' : ''}>↓</button></span>
      <button class="btn petit danger" data-act="ed-suppr-etape" data-i="${i}">Retirer</button></div></div>`).join('')}
    <div class="actions-bas"><button class="btn" data-act="ed-ajout-etape">Ajouter une étape</button></div>
    <div class="barre-fixe">
      <button class="btn" data-act="ed-quitter">Quitter</button>
      <button class="btn primaire" data-act="ed-enregistrer">Enregistrer</button>
      <button class="btn primaire" data-act="ed-figer">Enregistrer et figer</button>
    </div>
  </section>`;
}

BIND.ed = (el, chemin) => {
  const ed = R().vue;
  const parts = chemin.split('.');
  const cle = parts.pop();
  const cible = parts.reduce((o, k) => o[k], ed);
  cible[cle] = el.type === 'checkbox' ? el.checked : el.value;
  if (cle === 'ingredient_id') {
    const ing = D.ingredients().find((i) => i.id === el.value);
    cible.unite_id = UNITE_DEFAUT[ing.dimension_base];
    render();
  }
};

ACTIONS['ed-ajout-ing'] = () => {
  const ed = R().vue;
  const premier = D.ingredients()[0];
  ed.ings.push({ ingredient_id: premier.id, q: '', unite_id: UNITE_DEFAUT[premier.dimension_base], preparation: '', facultatif: false });
  render();
};
ACTIONS['ed-suppr-ing'] = (el) => { R().vue.ings.splice(Number(el.dataset.i), 1); render(); };
ACTIONS['ed-ajout-etape'] = () => { R().vue.etapes.push({ instruction: '', min: '', temp: '' }); render(); };
ACTIONS['ed-suppr-etape'] = (el) => { R().vue.etapes.splice(Number(el.dataset.i), 1); render(); };
ACTIONS['ed-monter'] = (el) => { const e = R().vue.etapes, i = Number(el.dataset.i); [e[i - 1], e[i]] = [e[i], e[i - 1]]; render(); };
ACTIONS['ed-descendre'] = (el) => { const e = R().vue.etapes, i = Number(el.dataset.i); [e[i + 1], e[i]] = [e[i], e[i + 1]]; render(); };
ACTIONS['ed-nouvel-ing'] = () => {
  dialogue({
    titre: 'Nouvel ingrédient',
    corps: `<label>Nom<input name="nom" required></label>
      <label>Catégorie<input name="cat" placeholder="légumes, épicerie…"></label>
      <label>Se mesure en<select name="dim"><option value="masse">Poids (g, kg)</option><option value="volume">Volume (ml, cl, l, cuillères)</option><option value="compte">Pièces</option></select></label>
      <p class="aide">Les allergènes d'un ingrédient créé ici sont « inconnus » tant qu'ils ne sont pas vérifiés.</p>`,
    onSubmit(fd) {
      const id = D.creerIngredient({ nom: fd.get('nom'), categorie: fd.get('cat'), dimension: fd.get('dim') });
      const ing = D.ingredients().find((i) => i.id === id);
      R().vue.ings.push({ ingredient_id: id, q: '', unite_id: UNITE_DEFAUT[ing.dimension_base], preparation: '', facultatif: false });
      render();
    },
  });
};

function lireEditeur() {
  const ed = R().vue;
  const unites = D.unites();
  const portions = Math.round(Number(ed.portions));
  if (!(portions >= 1)) throw new Error('Indiquez un nombre de portions d\'au moins 1.');
  const ingredients = ed.ings.map((l, i) => {
    const txt = String(l.q).trim();
    if (!txt) return { ingredient_id: l.ingredient_id, preparation: l.preparation, facultatif: l.facultatif };
    const q = parseQuantite(txt);
    if (!q) throw new Error(`Ingrédient ${i + 1} : quantité invalide (« ${txt} »).`);
    const base = versBase(q, unites.find((u) => u.id === l.unite_id));
    if (base < 1) throw new Error(`Ingrédient ${i + 1} : quantité trop petite pour cette unité.`);
    return { ingredient_id: l.ingredient_id, quantite_base: base, unite_id: l.unite_id, preparation: l.preparation.trim(), facultatif: l.facultatif };
  });
  const etapes = ed.etapes.map((e, i) => {
    if (!e.instruction.trim()) throw new Error(`Étape ${i + 1} : texte vide.`);
    const min = String(e.min).trim() ? parseQuantite(e.min) : null;
    if (String(e.min).trim() && !min) throw new Error(`Étape ${i + 1} : durée invalide.`);
    const t = String(e.temp).trim() === '' ? null : Number(e.temp);
    if (t !== null && !Number.isFinite(t)) throw new Error(`Étape ${i + 1} : température invalide.`);
    return { instruction: e.instruction.trim(), duree_s: min ? Math.round(min * 60) : null, temperature_c: t };
  });
  return { portions, description: ed.description.trim(), ingredients, etapes };
}
function sauverEditeur() { D.sauverBrouillon(R().vue.vid, lireEditeur()); }
const versDetail = () => { const ed = R().vue; R().vue = { nom: 'recette', id: ed.retour, vid: ed.vid, portions: 0 }; render(); };

ACTIONS['ed-enregistrer'] = () => { try { sauverEditeur(); toast('Brouillon enregistré.'); versDetail(); } catch (e) { toast(messageErreur(e), 'erreur'); } };
ACTIONS['ed-figer'] = async () => {
  try { sauverEditeur(); await D.figerVersion(R().vue.vid); toast('Version enregistrée et figée.'); versDetail(); }
  catch (e) { toast(messageErreur(e), 'erreur'); }
};
ACTIONS['ed-quitter'] = () => {
  dialogue({ titre: 'Quitter sans enregistrer ?', bouton: 'Quitter', danger: true, corps: '<p>Les modifications non enregistrées seront perdues.</p>', onSubmit() { versDetail(); } });
};
