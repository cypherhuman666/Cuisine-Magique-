// État partagé et registre d'actions (délégation d'événements : data-act="nom").
export const S = {
  onglet: 'inventaire',
  recherche: '',
  ouverts: new Set(),
  recettes: { vue: null },
  cuisine: { segment: 'etapes', realisation: null },
  installation: null,
};
export const ACTIONS = {};
export const BIND = {}; // gestionnaires d'événements input : data-bind="ns.chemin"
let rafraichir = () => {};
export const definirRafraichir = (fn) => { rafraichir = fn; };
export const render = () => rafraichir();
