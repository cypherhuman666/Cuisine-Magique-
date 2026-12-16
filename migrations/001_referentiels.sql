-- 001 Référentiels, identité locale, foyer, allergènes, produits
-- Convention : UUID v7 en TEXT, dates UTC ISO 8601 en TEXT,
-- quantités métier en INTEGER dans l'unité de base de la dimension
-- (masse = mg, volume = microlitre, compte = milli-pièce).
CREATE TABLE schema_migration (
 version INTEGER PRIMARY KEY,
 nom TEXT NOT NULL,
 applique_le TEXT NOT NULL
);
CREATE TABLE appareil (
 id TEXT PRIMARY KEY,
 libelle TEXT NOT NULL,
 cree_le TEXT NOT NULL
);
-- Pas d'email ici : le mode local ne demande aucun compte.
-- L'effacement (RG-15) = anonymisation de la ligne, jamais DELETE.
CREATE TABLE utilisateur (
 id TEXT PRIMARY KEY,
 pseudonyme TEXT NOT NULL,
 statut TEXT NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif','anonymise')),
 locale TEXT NOT NULL DEFAULT 'fr',
 fuseau TEXT NOT NULL DEFAULT 'Europe/Paris',
 cree_le TEXT NOT NULL
);
CREATE TABLE foyer (
 id TEXT PRIMARY KEY,
 nom TEXT NOT NULL,
 cree_le TEXT NOT NULL
);
CREATE TABLE foyer_membre (
 id TEXT PRIMARY KEY,
 foyer_id TEXT NOT NULL REFERENCES foyer(id) ON DELETE RESTRICT,
 utilisateur_id TEXT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 nom_affiche TEXT NOT NULL,
 portions_defaut INTEGER NOT NULL DEFAULT 1 CHECK (portions_defaut > 0),
 cree_le TEXT NOT NULL
);
CREATE TABLE allergene (
 id TEXT PRIMARY KEY,
 code TEXT NOT NULL UNIQUE,
 libelle TEXT NOT NULL
);
-- RG-13 : une préférence n'est jamais une allergie.
CREATE TABLE membre_restriction (
 membre_id TEXT NOT NULL REFERENCES foyer_membre(id) ON DELETE RESTRICT,
 allergene_id TEXT NOT NULL REFERENCES allergene(id) ON DELETE RESTRICT,
 gravite TEXT NOT NULL CHECK (gravite IN ('allergie','intolerance','preference')),
 declare_le TEXT NOT NULL,
 PRIMARY KEY (membre_id, allergene_id)
);
CREATE TABLE unite (
 id TEXT PRIMARY KEY,
 code TEXT NOT NULL UNIQUE,
 dimension TEXT NOT NULL CHECK (dimension IN ('masse','volume','compte')),
 symbole TEXT NOT NULL,
 facteur_base_num INTEGER NOT NULL CHECK (facteur_base_num > 0),
 facteur_base_den INTEGER NOT NULL CHECK (facteur_base_den > 0)
);
-- densite_mg_par_ml : seule passerelle masse <-> volume, optionnelle.
CREATE TABLE ingredient (
 id TEXT PRIMARY KEY,
 nom_normalise TEXT NOT NULL UNIQUE,
 categorie TEXT NOT NULL,
 dimension_base TEXT NOT NULL CHECK (dimension_base IN ('masse','volume','compte')),
 densite_mg_par_ml INTEGER NULL CHECK (densite_mg_par_ml IS NULL OR densite_mg_par_ml > 0),
 est_generique INTEGER NOT NULL DEFAULT 0 CHECK (est_generique IN (0,1))
);
-- RG-16 : l'absence de ligne signifie « inconnu », jamais « absent ».
CREATE TABLE ingredient_allergene (
 ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 allergene_id TEXT NOT NULL REFERENCES allergene(id) ON DELETE RESTRICT,
 statut TEXT NOT NULL CHECK (statut IN
 ('present_confirme','present_possible','absent_verifie',
 'contradictoire','incomplet','inconnu')),
 source_ref TEXT NULL,
 perimetre TEXT NULL,
 verifie_le TEXT NULL,
 PRIMARY KEY (ingredient_id, allergene_id),
 CHECK (statut <> 'absent_verifie'
 OR (source_ref IS NOT NULL AND perimetre IS NOT NULL AND verifie_le IS NOT NULL))
);
CREATE TABLE produit (
 id TEXT PRIMARY KEY,
 ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 code_barres TEXT NULL,
 marque TEXT NULL,
 libelle TEXT NOT NULL,
 completude_composition TEXT NOT NULL DEFAULT 'inconnue' CHECK (completude_composition IN
 ('complete_quantitative','complete_qualitative','partielle','incoherente','inconnue'))
);
CREATE UNIQUE INDEX uq_produit_code_barres ON produit(code_barres) WHERE code_barres IS NOT NULL;
CREATE TABLE produit_composition (
 produit_id TEXT NOT NULL REFERENCES produit(id) ON DELETE RESTRICT,
 ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 rang INTEGER NOT NULL CHECK (rang >= 1),
 part_ppm INTEGER NULL CHECK (part_ppm IS NULL OR (part_ppm BETWEEN 1 AND 1000000)),
 PRIMARY KEY (produit_id, ingredient_id),
 UNIQUE (produit_id, rang)
);
-- Une dimension d'ingrédient ne change pas une fois utilisée.
CREATE TRIGGER trg_ingredient_dimension_stable
BEFORE UPDATE OF dimension_base ON ingredient
WHEN NEW.dimension_base <> OLD.dimension_base
BEGIN
 SELECT RAISE(ABORT, 'dimension_base immuable : ingredient deja reference')
 WHERE EXISTS (SELECT 1 FROM produit WHERE ingredient_id = OLD.id)
 OR EXISTS (SELECT 1 FROM produit_composition WHERE ingredient_id = OLD.id);
END;
-- Données de référence.
INSERT INTO unite(id, code, dimension, symbole, facteur_base_num, facteur_base_den) VALUES
 ('unite-mg','mg','masse','mg',1,1),
 ('unite-g','g','masse','g',1000,1),
 ('unite-kg','kg','masse','kg',1000000,1),
 ('unite-ul','ul','volume','µl',1,1),
 ('unite-ml','ml','volume','ml',1000,1),
 ('unite-cl','cl','volume','cl',10000,1),
 ('unite-l','l','volume','l',1000000,1),
 ('unite-cac','cac','volume','c. à café',5000,1),
 ('unite-cas','cas','volume','c. à soupe',15000,1),
 ('unite-piece','piece','compte','pièce',1000,1);
INSERT INTO allergene(id, code, libelle) VALUES
 ('alg-gluten','gluten','Céréales contenant du gluten'),
 ('alg-crustaces','crustaces','Crustacés'),
 ('alg-oeufs','oeufs','Œufs'),
 ('alg-poisson','poisson','Poissons'),
 ('alg-arachide','arachide','Arachides'),
 ('alg-soja','soja','Soja'),
 ('alg-lait','lait','Lait'),
 ('alg-fruits-coque','fruits_a_coque','Fruits à coque'),
 ('alg-celeri','celeri','Céleri'),
 ('alg-moutarde','moutarde','Moutarde'),
 ('alg-sesame','sesame','Graines de sésame'),
 ('alg-sulfites','sulfites','Anhydride sulfureux et sulfites'),
 ('alg-lupin','lupin','Lupin'),
 ('alg-mollusques','mollusques','Mollusques');
INSERT INTO schema_migration(version, nom, applique_le)
VALUES (1, 'referentiels', strftime('%Y-%m-%dT%H:%M:%fZ','now'));
