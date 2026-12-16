// Aides d'interface : échappement HTML, notifications, dialogues, messages d'erreur lisibles.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MESSAGES = [
  ['stock negatif', 'Stock insuffisant : la quantité demandée dépasse ce qui reste dans ce lot.'],
  ['gel refuse : aucun ingredient', 'Ajoutez au moins un ingrédient avant de figer la recette.'],
  ['gel refuse : aucune etape', 'Ajoutez au moins une étape avant de figer la recette.'],
  ['version figee', 'Cette version est figée et ne peut plus changer. Créez une variante pour la modifier.'],
  ['version non figee', 'Seule une version figée peut être cuisinée. Figez d\'abord la recette.'],
  ['version parente non figee', 'Une variante part toujours d\'une version figée.'],
  ['dimension de l\'unite', 'Cette unité ne correspond pas à l\'ingrédient (poids, volume ou pièces).'],
  ['incoherent', 'Ce lot ne correspond pas à l\'ingrédient demandé.'],
  ['UNIQUE', 'Cet élément existe déjà.'],
  ['FOREIGN KEY', 'Cet élément est encore utilisé ailleurs : rien n\'est supprimé, tout s\'archive.'],
];
export function messageErreur(e) {
  const m = String(e?.message ?? e);
  for (const [fragment, texte] of MESSAGES) if (m.includes(fragment)) return texte;
  return m;
}

let minuteurToast;
export function toast(texte, type = 'info') {
  const el = document.getElementById('toast');
  el.textContent = texte;
  el.dataset.type = type;
  el.hidden = false;
  clearTimeout(minuteurToast);
  minuteurToast = setTimeout(() => { el.hidden = true; }, type === 'erreur' ? 6000 : 3000);
}

export function dialogue({ titre, corps, bouton = 'Enregistrer', onOpen, onSubmit, danger = false }) {
  const dlg = document.getElementById('dlg');
  dlg.innerHTML = `<form method="dialog" class="dlg-form">
    <h2>${esc(titre)}</h2>
    <div class="dlg-corps">${corps}</div>
    <p class="erreur" role="alert" hidden></p>
    <div class="dlg-actions">
      <button type="button" class="btn" data-fermer>${onSubmit ? 'Annuler' : 'Fermer'}</button>
      ${onSubmit ? `<button type="submit" class="btn ${danger ? 'danger' : 'primaire'}">${esc(bouton)}</button>` : ''}
    </div></form>`;
  const form = dlg.querySelector('form');
  const err = dlg.querySelector('.erreur');
  dlg.querySelector('[data-fermer]').onclick = () => dlg.close();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!onSubmit) return;
    try { await onSubmit(new FormData(form), form); dlg.close(); }
    catch (e) { err.textContent = messageErreur(e); err.hidden = false; }
  });
  dlg.showModal();
  onOpen?.(form);
}
export const fermerDialogue = () => document.getElementById('dlg').close();

export const options = (liste, valeur, libelle, choisi) =>
  liste.map((x) => `<option value="${esc(x[valeur])}" ${x[valeur] === choisi ? 'selected' : ''}>${esc(libelle(x))}</option>`).join('');

export const UNITE_DEFAUT = { masse: 'unite-g', volume: 'unite-ml', compte: 'unite-piece' };
export const NATURES = { originale: 'Originale', importee: 'Importée', personnelle: 'Personnelle', variante: 'Variante' };

export function formaterDuree(s) {
  if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return [h ? h + ' h' : '', m ? m + ' min' : '', r ? r + ' s' : ''].filter(Boolean).join(' ');
}
export function horloge(s) {
  const m = Math.floor(s / 60), r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
export const aujourdhui = () => new Date().toISOString().slice(0, 10);
export function joursAvant(dateIso) {
  if (!dateIso) return null;
  return Math.round((Date.parse(dateIso) - Date.parse(aujourdhui())) / 86400000);
}
export function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < 3; i++) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.25, ac.currentTime + i * 0.4);
      g.gain.setValueAtTime(0, ac.currentTime + i * 0.4 + 0.25);
      o.start(ac.currentTime + i * 0.4); o.stop(ac.currentTime + i * 0.4 + 0.3);
    }
  } catch { /* son indisponible */ }
  navigator.vibrate?.([300, 150, 300]);
}
