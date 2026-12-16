import * as D from './data.js';
import { versBase, parseQuantite, formaterQuantite } from './rules.js';
import { S, ACTIONS, render } from './etat.js';
import { esc, dialogue, fermerDialogue, options, toast, UNITE_DEFAUT, aujourdhui, joursAvant } from './ui.js';

const etiquetteDate = (d) => {
  const j = joursAvant(d);
  if (j === null) return '';
  if (j < 0) return `<span class="puce alerte">périmé depuis ${-j} j</span>`;
  if (j <= 3) return `<span class="puce attention">à consommer sous ${j} j</span>`;
  return `<span class="puce">jusqu'au ${esc(d.split('-').reverse().join('/'))}</span>`;
};

export function vueInventaire() {
  const lots = D.lotsActifs();
  const q = S.recherche.trim().toLowerCase();
  const groupes = new Map();
  for (const l of lots) {
    if (q && !l.nom.includes(q)) continue;
    if (!groupes.has(l.ingredient_id)) groupes.set(l.ingredient_id, { nom: l.nom, dimension: l.dimension, total: 0, lots: [], proche: null });
    const g = groupes.get(l.ingredient_id);
    g.total += l.restant;
    g.lots.push(l);
    if (l.date_limite && (!g.proche || l.date_limite < g.proche)) g.proche = l.date_limite;
  }
  const liste = [...groupes.entries()].sort((a, b) => a[1].nom.localeCompare(b[1].nom, 'fr'));
  const cartes = liste.map(([id, g]) => {
    const ouvert = S.ouverts.has(id);
    return `<article class="carte">
      <button class="ligne-stock" data-act="inv-ouvrir" data-id="${esc(id)}" aria-expanded="${ouvert}">
        <span class="nom">${esc(g.nom)}</span>
        <span class="qte">${esc(formaterQuantite(g.total, g.dimension))}</span>
        <span class="meta">${g.lots.length} lot${g.lots.length > 1 ? 's' : ''} ${etiquetteDate(g.proche)}</span>
      </button>
      ${ouvert ? `<div class="lots">${g.lots.map((l) => `
        <div class="lot">
          <div><strong>${esc(formaterQuantite(l.restant, l.dimension))}</strong> · ${esc(l.emplacement)} ${etiquetteDate(l.date_limite)}</div>
          <div class="actions-lot">
            <button class="btn petit" data-act="inv-mvt" data-lot="${esc(l.id)}" data-type="sortie">Utiliser</button>
            <button class="btn petit" data-act="inv-mvt" data-lot="${esc(l.id)}" data-type="entree">Ajouter</button>
            <button class="btn petit" data-act="inv-mvt" data-lot="${esc(l.id)}" data-type="perte">Perte</button>
            <button class="btn petit" data-act="inv-compter" data-lot="${esc(l.id)}">Compter</button>
            <button class="btn petit danger" data-act="inv-jeter" data-lot="${esc(l.id)}">Jeter</button>
          </div>
        </div>`).join('')}</div>` : ''}
    </article>`;
  }).join('');
  return `<section class="ecran">
    <div class="barre"><h1>Inventaire</h1><button class="btn primaire" data-act="inv-nouveau">Ajouter un lot</button></div>
    ${lots.length ? `<input type="search" class="recherche" placeholder="Rechercher un ingrédient" value="${esc(S.recherche)}" data-bind="inv.recherche" aria-label="Rechercher un ingrédient">` : ''}
    ${liste.length ? `<p class="resume">${liste.length} ingrédient${liste.length > 1 ? 's' : ''} en stock</p><div class="liste">${cartes}</div>`
      : `<div class="vide"><p><strong>${lots.length ? 'Aucun résultat.' : 'Votre stock est vide.'}</strong></p>
         <p>${lots.length ? 'Essayez un autre mot.' : 'Ajoutez un premier lot : farine, lait, œufs… Chaque lot garde ses quantités et sa date limite.'}</p></div>`}
  </section>`;
}

function champQuantite(ingredient, uniteChoisie) {
  const us = D.unites().filter((u) => u.dimension === ingredient.dimension_base);
  return `<div class="duo"><label>Quantité<input name="qte" inputmode="decimal" required placeholder="ex. 1,5"></label>
    <label>Unité<select name="unite">${options(us, 'id', (u) => u.symbole, uniteChoisie ?? UNITE_DEFAUT[ingredient.dimension_base])}</select></label></div>`;
}

ACTIONS['inv-ouvrir'] = (el) => { const id = el.dataset.id; S.ouverts.has(id) ? S.ouverts.delete(id) : S.ouverts.add(id); render(); };

ACTIONS['inv-nouveau'] = () => {
  const ings = D.ingredients();
  const emps = D.emplacements();
  const corps = () => `
    <label>Ingrédient<select name="ing" required>${options(ings, 'id', (i) => i.nom_normalise, ings[0]?.id)}</select></label>
    <div id="zone-qte"></div>
    <label>Emplacement<select name="emp">${options(emps, 'id', (e) => e.nom)}</select></label>
    <div class="duo"><label>Date limite<input type="date" name="dlc"></label><label>Date d'achat<input type="date" name="achat" value="${aujourdhui()}"></label></div>`;
  dialogue({
    titre: 'Nouveau lot', corps: corps(), bouton: 'Ajouter au stock',
    onOpen(form) {
      const maj = () => { form.querySelector('#zone-qte').innerHTML = champQuantite(ings.find((i) => i.id === form.ing.value)); };
      form.ing.addEventListener('change', maj); maj();
    },
    onSubmit(fd) {
      const ing = ings.find((i) => i.id === fd.get('ing'));
      const unite = D.unites().find((u) => u.id === fd.get('unite'));
      const q = parseQuantite(fd.get('qte'));
      if (!q) throw new Error('Saisissez une quantité supérieure à zéro (ex. 250 ou 1,5).');
      const base = versBase(q, unite);
      if (base < 1) throw new Error('Quantité trop petite pour cette unité.');
      D.creerLot({ ingredientId: ing.id, quantiteBase: base, uniteId: unite.id, emplacementId: fd.get('emp'), dateLimite: fd.get('dlc'), dateAchat: fd.get('achat') });
      S.ouverts.add(ing.id);
      toast('Lot ajouté au stock.');
      render();
    },
  });
};

const lotParId = (id) => D.lotsActifs().find((l) => l.id === id);
const TITRES = { sortie: 'Utiliser', entree: 'Ajouter au lot', perte: 'Déclarer une perte' };

ACTIONS['inv-mvt'] = (el) => {
  const lot = lotParId(el.dataset.lot);
  const type = el.dataset.type;
  const ing = { dimension_base: lot.dimension };
  dialogue({
    titre: `${TITRES[type]} · ${lot.nom}`,
    corps: `<p class="aide">Il reste ${esc(formaterQuantite(lot.restant, lot.dimension))} dans ce lot.</p>${champQuantite(ing)}
      <label>Motif (facultatif)<input name="motif"></label>`,
    onSubmit(fd) {
      const unite = D.unites().find((u) => u.id === fd.get('unite'));
      const q = parseQuantite(fd.get('qte'));
      if (!q) throw new Error('Saisissez une quantité supérieure à zéro.');
      D.enregistrerMouvement(lot.id, type, versBase(q, unite), fd.get('motif'));
      toast('Mouvement enregistré.');
      render();
    },
  });
};

ACTIONS['inv-compter'] = (el) => {
  const lot = lotParId(el.dataset.lot);
  dialogue({
    titre: `Compter · ${lot.nom}`,
    corps: `<p class="aide">Stock théorique : ${esc(formaterQuantite(lot.restant, lot.dimension))}. Indiquez ce que vous avez réellement ; l'écart est enregistré comme ajustement.</p>
      ${champQuantite({ dimension_base: lot.dimension })}`,
    bouton: 'Enregistrer le comptage',
    onSubmit(fd) {
      const unite = D.unites().find((u) => u.id === fd.get('unite'));
      const texte = String(fd.get('qte')).trim();
      const q = texte === '0' ? 0 : parseQuantite(texte);
      if (q === null) throw new Error('Saisissez la quantité comptée (0 si le lot est vide).');
      const r = D.comptage(lot.id, versBase(q, unite));
      toast(r.ecart === 0 ? 'Aucun écart : le stock est exact.' : `Écart de ${formaterQuantite(Math.abs(r.ecart), lot.dimension)} enregistré.`);
      render();
    },
  });
};

ACTIONS['inv-jeter'] = (el) => {
  const lot = lotParId(el.dataset.lot);
  dialogue({
    titre: `Jeter ${lot.nom} ?`, danger: true, bouton: 'Jeter le lot',
    corps: `<p>Le reste (${esc(formaterQuantite(lot.restant, lot.dimension))}) est enregistré comme perte. L'historique du lot est conservé.</p>`,
    onSubmit() { D.jeterLot(lot.id); toast('Lot jeté.'); render(); },
  });
};

export { fermerDialogue };
