-- 002 Recettes, versions, provenance, droits
-- Une version figée est strictement immuable, enfants compris (RG-06, RG-12).
CREATE TABLE auteur (
 id TEXT PRIMARY KEY,
 nom_public TEXT NOT NULL,
 role TEXT NULL,
 site_url TEXT NULL,
 cree_le TEXT NOT NULL
);
-- RG-01 : propriétaire explicite. RG-02 : auteur facultatif.
CREATE TABLE recette (
 id TEXT PRIMARY KEY,
 proprietaire_type TEXT NOT NULL CHECK (proprietaire_type IN ('utilisateur','catalogue')),
 proprietaire_utilisateur_id TEXT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 auteur_id TEXT NULL REFERENCES auteur(id) ON DELETE RESTRICT,
 titre TEXT NOT NULL,
 statut TEXT NOT NULL DEFAULT 'active' CHECK (statut IN ('active','archivee')),
 cree_le TEXT NOT NULL,
 CHECK ((proprietaire_type = 'utilisateur' AND proprietaire_utilisateur_id IS NOT NULL)
 OR (proprietaire_type = 'catalogue' AND proprietaire_utilisateur_id IS NULL))
);
CREATE TABLE version_recette (
 id TEXT PRIMARY KEY,
 recette_id TEXT NOT NULL REFERENCES recette(id) ON DELETE RESTRICT,
 numero INTEGER NOT NULL CHECK (numero >= 1),
 nature TEXT NOT NULL CHECK (nature IN ('originale','importee','personnelle','variante')),
 version_parente_id TEXT NULL REFERENCES version_recette(id) ON DELETE RESTRICT,
 portions_ref INTEGER NOT NULL CHECK (portions_ref > 0),
 description TEXT NULL,
 statut TEXT NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon','figee')),
 figee_le TEXT NULL,
 checksum_contenu TEXT NULL,
 cree_le TEXT NOT NULL,
 UNIQUE (recette_id, numero),
 CHECK (nature <> 'variante' OR version_parente_id IS NOT NULL),
 CHECK (version_parente_id IS NULL OR version_parente_id <> id),
 CHECK ((statut = 'brouillon' AND figee_le IS NULL AND checksum_contenu IS NULL)
 OR (statut = 'figee' AND figee_le IS NOT NULL AND checksum_contenu IS NOT NULL))
);
-- quantite_base NULL = « au goût » (non mis à l'échelle).
CREATE TABLE ingredient_recette (
 id TEXT PRIMARY KEY,
 version_id TEXT NOT NULL REFERENCES version_recette(id) ON DELETE RESTRICT,
 rang INTEGER NOT NULL CHECK (rang >= 1),
 ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 quantite_base INTEGER NULL CHECK (quantite_base IS NULL OR quantite_base > 0),
 unite_saisie_id TEXT NULL REFERENCES unite(id) ON DELETE RESTRICT,
 preparation TEXT NULL,
 facultatif INTEGER NOT NULL DEFAULT 0 CHECK (facultatif IN (0,1)),
 UNIQUE (version_id, rang),
 CHECK ((quantite_base IS NULL) = (unite_saisie_id IS NULL))
);
CREATE TABLE etape_recette (
 id TEXT PRIMARY KEY,
 version_id TEXT NOT NULL REFERENCES version_recette(id) ON DELETE RESTRICT,
 rang INTEGER NOT NULL CHECK (rang >= 1),
 instruction TEXT NOT NULL,
 duree_s INTEGER NULL CHECK (duree_s IS NULL OR duree_s >= 0),
 temperature_c INTEGER NULL,
 UNIQUE (version_id, rang)
);
CREATE TABLE source_recette (
 id TEXT PRIMARY KEY,
 recette_id TEXT NOT NULL REFERENCES recette(id) ON DELETE RESTRICT,
 type TEXT NOT NULL CHECK (type IN ('livre','site','video','personne','autre')),
 reference TEXT NOT NULL,
 url TEXT NULL,
 consulte_le TEXT NULL
);
CREATE TABLE attribution (
 id TEXT PRIMARY KEY,
 source_recette_id TEXT NOT NULL REFERENCES source_recette(id) ON DELETE RESTRICT,
 auteur_id TEXT NULL REFERENCES auteur(id) ON DELETE RESTRICT,
 mention TEXT NOT NULL,
 lien TEXT NULL,
 obligatoire INTEGER NOT NULL DEFAULT 1 CHECK (obligatoire IN (0,1))
);
-- RG-04 : attribution <> autorisation. Droits suivis par type de contenu.
CREATE TABLE droit_contenu (
 id TEXT PRIMARY KEY,
 recette_id TEXT NOT NULL REFERENCES recette(id) ON DELETE RESTRICT,
 type_contenu TEXT NOT NULL CHECK (type_contenu IN ('texte','photo','video','marque','adaptation')),
 statut TEXT NOT NULL CHECK (statut IN ('propre','autorise','licence','inconnu','non_autorise')),
 licence TEXT NULL,
 preuve_ref TEXT NULL,
 UNIQUE (recette_id, type_contenu),
 CHECK (statut <> 'licence' OR licence IS NOT NULL)
);
CREATE TABLE favori_recette (
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 recette_id TEXT NOT NULL REFERENCES recette(id) ON DELETE RESTRICT,
 cree_le TEXT NOT NULL,
 PRIMARY KEY (utilisateur_id, recette_id)
);
-- ---------- Triggers : version ----------
CREATE TRIGGER trg_version_creation_brouillon
BEFORE INSERT ON version_recette
BEGIN
 SELECT RAISE(ABORT, 'une version se cree en brouillon')
 WHERE NEW.statut <> 'brouillon';
 SELECT RAISE(ABORT, 'version parente non figee')
 WHERE NEW.version_parente_id IS NOT NULL
 AND (SELECT statut FROM version_recette WHERE id = NEW.version_parente_id) IS NOT 'figee';
END;
CREATE TRIGGER trg_version_gel
BEFORE UPDATE OF statut ON version_recette
WHEN OLD.statut = 'brouillon' AND NEW.statut = 'figee'
BEGIN
 SELECT RAISE(ABORT, 'gel refuse : aucun ingredient')
 WHERE NOT EXISTS (SELECT 1 FROM ingredient_recette WHERE version_id = OLD.id);
 SELECT RAISE(ABORT, 'gel refuse : aucune etape')
 WHERE NOT EXISTS (SELECT 1 FROM etape_recette WHERE version_id = OLD.id);
END;
CREATE TRIGGER trg_version_immuable_upd
BEFORE UPDATE ON version_recette
WHEN OLD.statut = 'figee'
BEGIN
 SELECT RAISE(ABORT, 'version figee : immuable');
END;
CREATE TRIGGER trg_version_immuable_del
BEFORE DELETE ON version_recette
WHEN OLD.statut = 'figee'
BEGIN
 SELECT RAISE(ABORT, 'version figee : suppression interdite');
END;
-- ---------- Triggers : enfants d'une version figée ----------
CREATE TRIGGER trg_ingr_rec_gel_ins
BEFORE INSERT ON ingredient_recette
WHEN (SELECT statut FROM version_recette WHERE id = NEW.version_id) = 'figee'
BEGIN SELECT RAISE(ABORT, 'version figee : ingredient_recette immuable'); END;
CREATE TRIGGER trg_ingr_rec_gel_upd
BEFORE UPDATE ON ingredient_recette
WHEN (SELECT statut FROM version_recette WHERE id = OLD.version_id) = 'figee'
 OR (SELECT statut FROM version_recette WHERE id = NEW.version_id) = 'figee'
BEGIN SELECT RAISE(ABORT, 'version figee : ingredient_recette immuable'); END;
CREATE TRIGGER trg_ingr_rec_gel_del
BEFORE DELETE ON ingredient_recette
WHEN (SELECT statut FROM version_recette WHERE id = OLD.version_id) = 'figee'
BEGIN SELECT RAISE(ABORT, 'version figee : ingredient_recette immuable'); END;
CREATE TRIGGER trg_etape_gel_ins
BEFORE INSERT ON etape_recette
WHEN (SELECT statut FROM version_recette WHERE id = NEW.version_id) = 'figee'
BEGIN SELECT RAISE(ABORT, 'version figee : etape_recette immuable'); END;
CREATE TRIGGER trg_etape_gel_upd
BEFORE UPDATE ON etape_recette
WHEN (SELECT statut FROM version_recette WHERE id = OLD.version_id) = 'figee'
 OR (SELECT statut FROM version_recette WHERE id = NEW.version_id) = 'figee'
BEGIN SELECT RAISE(ABORT, 'version figee : etape_recette immuable'); END;
CREATE TRIGGER trg_etape_gel_del
BEFORE DELETE ON etape_recette
WHEN (SELECT statut FROM version_recette WHERE id = OLD.version_id) = 'figee'
BEGIN SELECT RAISE(ABORT, 'version figee : etape_recette immuable'); END;
-- L'unité saisie doit appartenir à la dimension de l'ingrédient.
CREATE TRIGGER trg_ingr_rec_dimension_ins
BEFORE INSERT ON ingredient_recette
WHEN NEW.unite_saisie_id IS NOT NULL
BEGIN
 SELECT RAISE(ABORT, 'dimension de l''unite incompatible avec l''ingredient')
 WHERE (SELECT dimension FROM unite WHERE id = NEW.unite_saisie_id)
 IS NOT (SELECT dimension_base FROM ingredient WHERE id = NEW.ingredient_id);
END;
CREATE TRIGGER trg_ingr_rec_dimension_upd
BEFORE UPDATE ON ingredient_recette
WHEN NEW.unite_saisie_id IS NOT NULL
BEGIN
 SELECT RAISE(ABORT, 'dimension de l''unite incompatible avec l''ingredient')
 WHERE (SELECT dimension FROM unite WHERE id = NEW.unite_saisie_id)
 IS NOT (SELECT dimension_base FROM ingredient WHERE id = NEW.ingredient_id);
END;
INSERT INTO schema_migration(version, nom, applique_le)
VALUES (2, 'recettes', strftime('%Y-%m-%dT%H:%M:%fZ','now'));
