-- 004 Cuisine guidée : réalisations, consommation proposée puis validée, notes
-- Une réalisation référence toujours une version FIGÉE (RG-12 / P03).
CREATE TABLE realisation (
 id TEXT PRIMARY KEY,
 foyer_id TEXT NOT NULL REFERENCES foyer(id) ON DELETE RESTRICT,
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 version_id TEXT NOT NULL REFERENCES version_recette(id) ON DELETE RESTRICT,
 portions INTEGER NOT NULL CHECK (portions > 0),
 statut TEXT NOT NULL DEFAULT 'en_cours'
 CHECK (statut IN ('en_cours','terminee','abandonnee')),
 etape_courante INTEGER NULL CHECK (etape_courante IS NULL OR etape_courante >= 1),
 debut_le TEXT NOT NULL,
 fin_le TEXT NULL,
 CHECK ((statut = 'en_cours' AND fin_le IS NULL)
 OR (statut <> 'en_cours' AND fin_le IS NOT NULL))
);
CREATE TABLE consommation_realisation (
 id TEXT PRIMARY KEY,
 realisation_id TEXT NOT NULL REFERENCES realisation(id) ON DELETE RESTRICT,
 ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 quantite_proposee_base INTEGER NOT NULL CHECK (quantite_proposee_base > 0),
 statut TEXT NOT NULL DEFAULT 'proposee'
 CHECK (statut IN ('proposee','validee','refusee')),
 lot_id TEXT NULL REFERENCES lot_alimentaire(id) ON DELETE RESTRICT,
 quantite_validee_base INTEGER NULL CHECK (quantite_validee_base IS NULL OR quantite_validee_base > 0),
 mouvement_id TEXT NULL UNIQUE REFERENCES mouvement_stock(id) ON DELETE RESTRICT,
 CHECK ((statut = 'validee' AND lot_id IS NOT NULL AND quantite_validee_base IS NOT NULL
 AND mouvement_id IS NOT NULL)
 OR (statut <> 'validee' AND lot_id IS NULL AND quantite_validee_base IS NULL
 AND mouvement_id IS NULL))
);
CREATE TABLE note_realisation (
 id TEXT PRIMARY KEY,
 realisation_id TEXT NOT NULL REFERENCES realisation(id) ON DELETE RESTRICT,
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 note INTEGER NULL CHECK (note IS NULL OR note BETWEEN 1 AND 5),
 difficulte INTEGER NULL CHECK (difficulte IS NULL OR difficulte BETWEEN 1 AND 5),
 commentaire TEXT NULL,
 cree_le TEXT NOT NULL
);
-- ---------- Triggers : réalisation ----------
CREATE TRIGGER trg_realisation_version_figee
BEFORE INSERT ON realisation
BEGIN
 SELECT RAISE(ABORT, 'realisation : version non figee')
 WHERE (SELECT statut FROM version_recette WHERE id = NEW.version_id) IS NOT 'figee';
END;
CREATE TRIGGER trg_realisation_version_immuable
BEFORE UPDATE OF version_id, foyer_id, utilisateur_id, debut_le ON realisation
BEGIN SELECT RAISE(ABORT, 'champ de realisation immuable'); END;
CREATE TRIGGER trg_realisation_statut_final
BEFORE UPDATE ON realisation
WHEN OLD.statut <> 'en_cours'
BEGIN SELECT RAISE(ABORT, 'realisation terminee : immuable'); END;
-- ---------- Triggers : consommation ----------
CREATE TRIGGER trg_conso_creation
BEFORE INSERT ON consommation_realisation
BEGIN
 SELECT RAISE(ABORT, 'consommation creee uniquement en proposee')
 WHERE NEW.statut <> 'proposee';
END;
CREATE TRIGGER trg_conso_validation
BEFORE UPDATE ON consommation_realisation
BEGIN
 SELECT RAISE(ABORT, 'consommation validee ou refusee : immuable')
 WHERE OLD.statut <> 'proposee';
 SELECT RAISE(ABORT, 'champ de consommation immuable')
 WHERE NEW.realisation_id <> OLD.realisation_id
 OR NEW.ingredient_id <> OLD.ingredient_id
 OR NEW.quantite_proposee_base <> OLD.quantite_proposee_base;
 SELECT RAISE(ABORT, 'mouvement de consommation incoherent')
 WHERE NEW.statut = 'validee'
 AND NOT EXISTS (SELECT 1 FROM mouvement_stock m
 WHERE m.id = NEW.mouvement_id AND m.lot_id = NEW.lot_id
 AND m.type = 'consommation'
 AND m.delta_base = -NEW.quantite_validee_base);
 SELECT RAISE(ABORT, 'lot incoherent avec l''ingredient ou le foyer')
 WHERE NEW.statut = 'validee'
 AND NOT EXISTS (SELECT 1 FROM lot_alimentaire l
 JOIN realisation r ON r.id = NEW.realisation_id
 WHERE l.id = NEW.lot_id
 AND l.ingredient_id = NEW.ingredient_id
 AND l.foyer_id = r.foyer_id);
END;
CREATE TRIGGER trg_conso_no_delete
BEFORE DELETE ON consommation_realisation
WHEN OLD.statut <> 'proposee'
BEGIN SELECT RAISE(ABORT, 'consommation validee ou refusee : non supprimable'); END;
INSERT INTO schema_migration(version, nom, applique_le)
VALUES (4, 'cuisine', strftime('%Y-%m-%dT%H:%M:%fZ','now'));
