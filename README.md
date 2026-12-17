# Cuisine Magique

Première version (**tranche 1, version web**) du [dossier de conception v2.1](#référence) : une application web installable, **locale, hors ligne et sans compte**, pour gérer son stock, ses recettes et cuisiner pas à pas.

## Ce que fait cette version

| Module | Contenu |
|---|---|
| **Inventaire** (M03, M04) | **Photographier mon placard** : une ou plusieurs photos sont analysées par une IA en ligne (Claude, avec votre clé personnelle) ; l'app affiche la liste de ce qui est vu avec un niveau de confiance, vous corrigez, précisez les quantités et confirmez : rien n'entre en stock sans votre validation (RG-20). Les photos ne sont pas conservées. **Scanner un code-barres** : code-barres lu par la caméra, par photo ou saisi ; l'app propose un ingrédient avec un niveau de confiance et **rien n'entre en stock sans votre confirmation** (RG-20). Produits mémorisés après confirmation. Recherche en ligne facultative (Open Food Facts), uniquement sur clic explicite, avec le seul numéro envoyé. Lots avec quantités et dates limites, mouvements append-only (utiliser, ajouter, perte), comptage physique, jeter un lot. Le solde est toujours calculé, jamais stocké. Stock jamais négatif. |
| **Recettes** (M05) | Brouillons, **versions figées** (immuables, avec empreinte SHA-256), **variantes**, sources, mise à l'échelle des portions, alertes d'allergènes selon les restrictions du foyer. |
| **Cuisiner** (M06) | Pas-à-pas en gros caractères, minuteurs multiples avec alarme, écran maintenu allumé, reprise de session. La consommation du stock est **proposée puis validée** par vous, lot par lot (premier périmé, premier sorti). |
| **Profil / foyer** (M01, M17) | Foyer, membres, restrictions (une préférence n'est jamais une allergie), sauvegarde et restauration par fichier, état du stockage, anonymisation, thème sombre/clair, taille de texte. |

Règles du dossier appliquées : l'IA n'intervient jamais (aucune IA dans cette version) ; absence d'information sur un allergène = « inconnu », jamais « absent » ; l'historique n'est jamais supprimé (compensation, archivage, anonymisation).

## Lancer en local

Prérequis : Node.js 22.5 ou plus.

```bash
npm install
npm run vendor     # copie SQLite WebAssembly dans vendor/ (fonctionnement 100 % hors ligne)
npm start          # http://localhost:8080
```

Sans `npm run vendor`, l'application charge SQLite WebAssembly depuis un CDN épinglé (une connexion est alors nécessaire au premier lancement).

## Tests

```bash
npm test           # 28 tests : règles de calcul + parcours complet sur une vraie base SQLite
npm run test:e2e   # parcours de l'interface dans Chromium (nécessite : npx playwright install chromium)
```

- `tests/rules.test.mjs` : conversions d'unités, mise à l'échelle (1, 2, 4, 6, 10 portions), arrondis, checksum canonique avec vecteur de référence (confirmé par une implémentation Python indépendante), tri premier périmé / premier sorti, alertes d'allergènes.
- `tests/flow.test.mjs` : les migrations 001 à 004 du dossier, la vraie couche `js/data.js` et le parcours lot → recette → gel → variante → cuisine → consommation → solde, y compris les refus attendus (stock négatif, version figée, mauvais lot, `INSERT OR REPLACE`…).
- **Les 36 tests SQL du dossier** (annexe B, `run_tests.py`) ne sont pas recopiés ici, car le PDF les tronque à l'impression. Déposez le fichier joint au PDF dans `tests/run_tests.py` : il attend le dossier `migrations/` à la racine, comme ici, et la CI le lance automatiquement s'il est présent.

## Publier sur GitHub Pages

1. Créez un dépôt GitHub vide, puis :
   ```bash
   git init -b main
   git add .
   git commit -m "Cuisine Magique : tranche 1, version web"
   git remote add origin https://github.com/<votre-compte>/cuisine-magique.git
   git push -u origin main
   ```
2. Dans **Settings → Pages**, choisissez **Source : GitHub Actions**.
3. Chaque `push` sur `main` lance `.github/workflows/pages.yml` : tests, copie de SQLite WebAssembly, assemblage de `dist/`, publication. L'application est alors servie en HTTPS (obligatoire pour l'installation, le stockage persistant et le calcul d'empreintes).
4. Sur le téléphone : ouvrir l'adresse, puis « Ajouter à l'écran d'accueil » (iPhone : Partager → Sur l'écran d'accueil).

Tous les chemins sont relatifs : l'application fonctionne sous `https://<compte>.github.io/<dépôt>/`.

## Architecture

```
index.html, css/, manifest.webmanifest, sw.js   coque installable, service worker (hors ligne)
migrations/001…004.sql                           MPD du dossier, inchangé, exécuté tel quel (source de vérité)
js/db.js            accès base indépendant du moteur : pragmas vérifiés, migrations, transactions BEGIN IMMEDIATE
js/moteur-sqljs.js  adaptateur navigateur (SQLite WebAssembly) — futur adaptateur natif SQLCipher à côté
js/persistance.js   sérialisation IndexedDB après chaque transaction, stockage persistant
js/rules.js         règles déterministes (unités, portions, checksum) sans dépendance
js/data.js          transactions T-01 à T-11 du dossier et requêtes
js/ia-photo.js      adaptateur IA externe (photos de placard), consentement et validation stricte des réponses
js/vue-*.js         écrans ; js/app.js routage et événements
data/ingredients-base.json   ingrédients courants (insérés au premier lancement, pas une migration)
```

Le moteur est une interface `{exec, run, all, export}` : les tests Node utilisent `node:sqlite`, le navigateur utilise `sql.js`, la coque native utilisera SQLCipher sans toucher au reste (dossier §1.9).

## Limites connues de cette version (à lire)

Ce qui est **vérifié** : la logique SQL et la couche domaine sur SQLite standard (Node), et l'interface complète dans Chromium de bureau.

Ce qui **ne l'est pas encore** :

- SQLite WebAssembly (`sql.js`) sur **Android et iOS réels** : l'interface a été testée avec une vraie base SQLite relayée par Node, pas avec le binaire WebAssembly. À mesurer (tranche 0).
- **Persistance du stockage web, surtout sur iPhone** : un site non installé peut voir ses données purgées par le système. La base est enregistrée dans IndexedDB après chaque transaction, mais **la sauvegarde par fichier (Profil) est le vrai filet de sécurité** ; un bandeau la rappelle au bout de 14 jours.
- **Chiffrement au repos : aucun** en version web. SQLCipher arrive avec la coque native (tranche 1b).
- **Voix mains libres** : non implémentée dans cette version (dépend des navigateurs, à valider appareil par appareil).
- Tests de coupure brutale (arrêt forcé pendant T-01, T-05, T-09), performances sur gros historiques, accessibilité complète (WCAG AA à auditer).
- **Scan de code-barres** : la lecture par la caméra (API `BarcodeDetector`, Chrome Android) n'a pas pu être testée sur un vrai téléphone par mes soins ; la saisie du numéro, la proposition, la confirmation et le refus sont testés. La recherche Open Food Facts est testée avec une réponse simulée, pas avec le vrai service. Les allergènes d'un produit scanné restent « inconnus » (rien n'est repris d'une base externe).
- **Photo de placard** : testée avec une réponse d'IA simulée (format de la requête, consentement, revue, confirmation, atomicité), **pas avec le vrai service Anthropic** : la qualité réelle de la reconnaissance sur vos étagères reste à constater. Les quantités estimées par l'IA sont des propositions à vérifier. Appel direct depuis le navigateur avec une clé personnelle stockée sur l'appareil (jamais dans le dépôt ni dans les sauvegardes) : fixez une limite de dépense sur votre compte Anthropic.
- **IA sur le téléphone** (sans envoyer les photos) : pas encore ; faisabilité à mesurer (tranche 2, étape 2).
- Pas d'IA locale, de laboratoire d'amélioration, de studio, de synchronisation ni de communauté : suite de la tranche 2 et tranches 3 à 5.

Les écarts entre le visuel et le dossier suivent le chapitre 8 : onglets des tranches non livrées masqués, bandeau des restrictions, indicateur hors ligne/sauvegarde, thème clair.

## Licence

Aucune licence n'est déclarée : par défaut, tous droits réservés. Ajoutez un fichier `LICENSE` si vous souhaitez en choisir une.

## Référence

Dossier de conception v2.1 (15 décembre 2026) : en cas de contradiction, le dossier et ses migrations SQL priment.
