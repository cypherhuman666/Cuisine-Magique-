-- 003 Inventaire : emplacements, captures, lots, mouvements append-only
-- Le solde n'est jamais stocké : il se calcule (vue_solde_lot).
CREATE TABLE emplacement_stock (
 id TEXT PRIMARY KEY,
 foyer_id TEXT NOT NULL REFERENCES foyer(id) ON DELETE RESTRICT,
 parent_id TEXT NULL REFERENCES emplacement_stock(id) ON DELETE RESTRICT,
 nom TEXT NOT NULL,
 type TEXT NOT NULL CHECK (type IN ('frigo','congelateur','placard','autre'))
);
CREATE TABLE capture (
 id TEXT PRIMARY KEY,
 foyer_id TEXT NOT NULL REFERENCES foyer(id) ON DELETE RESTRICT,
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 media_ref TEXT NULL,
 horodatage TEXT NOT NULL
);
-- confiance_pm : confiance en pour-mille (0..1000), pas de flottant.
CREATE TABLE proposition_reconnaissance (
 id TEXT PRIMARY KEY,
 capture_id TEXT NOT NULL REFERENCES capture(id) ON DELETE RESTRICT,
 ingredient_id TEXT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 produit_id TEXT NULL REFERENCES produit(id) ON DELETE RESTRICT,
 libelle_brut TEXT NOT NULL,
 confiance_pm INTEGER NOT NULL CHECK (confiance_pm BETWEEN 0 AND 1000),
 statut TEXT NOT NULL DEFAULT 'proposee'
 CHECK (statut IN ('proposee','confirmee','corrigee','refusee')),
 cree_le TEXT NOT NULL,
 CHECK (statut NOT IN ('confirmee','corrigee')
 OR ingredient_id IS NOT NULL OR produit_id IS NOT NULL)
);
CREATE TABLE lot_alimentaire (
 id TEXT PRIMARY KEY,
 foyer_id TEXT NOT NULL REFERENCES foyer(id) ON DELETE RESTRICT,
 emplacement_id TEXT NOT NULL REFERENCES emplacement_stock(id) ON DELETE RESTRICT,
 ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE RESTRICT,
 produit_id TEXT NULL REFERENCES produit(id) ON DELETE RESTRICT,
 quantite_initiale_base INTEGER NOT NULL CHECK (quantite_initiale_base > 0),
 unite_saisie_id TEXT NOT NULL REFERENCES unite(id) ON DELETE RESTRICT,
 date_achat TEXT NULL,
 date_limite TEXT NULL,
 etat TEXT NOT NULL DEFAULT 'actif' CHECK (etat IN ('actif','perime','jete')),
 proposition_id TEXT NULL REFERENCES proposition_reconnaissance(id) ON DELETE RESTRICT,
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 appareil_id TEXT NOT NULL REFERENCES appareil(id) ON DELETE RESTRICT,
 cree_le TEXT NOT NULL
);
CREATE INDEX ix_lot_foyer_ingredient ON lot_alimentaire(foyer_id, ingredient_id);
-- sequence_appareil : NULL uniquement pour le mouvement initial créé par trigger.
CREATE TABLE mouvement_stock (
 id TEXT PRIMARY KEY,
 lot_id TEXT NOT NULL REFERENCES lot_alimentaire(id) ON DELETE RESTRICT,
 type TEXT NOT NULL CHECK (type IN
 ('initial','entree','sortie','consommation','perte','ajustement')),
 delta_base INTEGER NOT NULL,
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 appareil_id TEXT NOT NULL REFERENCES appareil(id) ON DELETE RESTRICT,
 sequence_appareil INTEGER NULL CHECK (sequence_appareil IS NULL OR sequence_appareil >= 1),
 motif TEXT NULL,
 horodatage_client TEXT NOT NULL,
 cree_le TEXT NOT NULL,
 CHECK ((type = 'initial' AND delta_base > 0)
 OR (type = 'entree' AND delta_base > 0)
 OR (type = 'sortie' AND delta_base < 0)
 OR (type = 'consommation' AND delta_base < 0)
 OR (type = 'perte' AND delta_base < 0)
 OR (type = 'ajustement' AND delta_base <> 0)),
 CHECK ((type = 'initial' AND sequence_appareil IS NULL)
 OR (type <> 'initial' AND sequence_appareil IS NOT NULL)),
 CHECK (type <> 'ajustement' OR motif IS NOT NULL)
);
CREATE INDEX ix_mouvement_lot ON mouvement_stock(lot_id);
CREATE UNIQUE INDEX uq_mouvement_initial_par_lot ON mouvement_stock(lot_id) WHERE type = 'initial';
CREATE UNIQUE INDEX uq_mouvement_appareil_seq
 ON mouvement_stock(appareil_id, sequence_appareil) WHERE sequence_appareil IS NOT NULL;
-- Comptage physique. Le mouvement d'ajustement est inséré d'abord, puis le comptage.
-- quantite_theorique_base est un instantané de diagnostic, pas une source d'intégrité.
CREATE TABLE comptage_stock (
 id TEXT PRIMARY KEY,
 lot_id TEXT NOT NULL REFERENCES lot_alimentaire(id) ON DELETE RESTRICT,
 mouvement_id TEXT NOT NULL UNIQUE REFERENCES mouvement_stock(id) ON DELETE RESTRICT,
 quantite_comptee_base INTEGER NOT NULL CHECK (quantite_comptee_base >= 0),
 quantite_theorique_base INTEGER NOT NULL,
 utilisateur_id TEXT NOT NULL REFERENCES utilisateur(id) ON DELETE RESTRICT,
 compte_le TEXT NOT NULL
);
-- ---------- Vues ----------
CREATE VIEW vue_solde_lot AS
SELECT l.id AS lot_id, l.foyer_id, l.ingredient_id, l.etat,
 COALESCE(SUM(m.delta_base), 0) AS quantite_restante_base
FROM lot_alimentaire l
LEFT JOIN mouvement_stock m ON m.lot_id = l.id
GROUP BY l.id;
CREATE VIEW vue_stock_ingredient AS
SELECT foyer_id, ingredient_id, SUM(quantite_restante_base) AS quantite_totale_base
FROM vue_solde_lot
WHERE etat = 'actif' AND quantite_restante_base > 0
GROUP BY foyer_id, ingredient_id;
-- ---------- Triggers : lot ----------
CREATE TRIGGER trg_lot_coherence
BEFORE INSERT ON lot_alimentaire
BEGIN
 SELECT RAISE(ABORT, 'emplacement d''un autre foyer')
 WHERE (SELECT foyer_id FROM emplacement_stock WHERE id = NEW.emplacement_id) IS NOT NEW.foyer_id;
 SELECT RAISE(ABORT, 'produit incoherent avec l''ingredient')
 WHERE NEW.produit_id IS NOT NULL
 AND (SELECT ingredient_id FROM produit WHERE id = NEW.produit_id) IS NOT NEW.ingredient_id;
 SELECT RAISE(ABORT, 'dimension de l''unite incompatible avec l''ingredient')
 WHERE (SELECT dimension FROM unite WHERE id = NEW.unite_saisie_id)
 IS NOT (SELECT dimension_base FROM ingredient WHERE id = NEW.ingredient_id);
 SELECT RAISE(ABORT, 'proposition non confirmee')
 WHERE NEW.proposition_id IS NOT NULL
 AND (SELECT statut FROM proposition_reconnaissance WHERE id = NEW.proposition_id)
 NOT IN ('confirmee','corrigee');
END;
CREATE TRIGGER trg_lot_mouvement_initial
AFTER INSERT ON lot_alimentaire
BEGIN
 INSERT INTO mouvement_stock(id, lot_id, type, delta_base, utilisateur_id, appareil_id,
 sequence_appareil, horodatage_client, cree_le)
 VALUES ('init-' || NEW.id, NEW.id, 'initial', NEW.quantite_initiale_base,
 NEW.utilisateur_id, NEW.appareil_id, NULL, NEW.cree_le, NEW.cree_le);
END;
CREATE TRIGGER trg_lot_champs_immuables
BEFORE UPDATE OF foyer_id, ingredient_id, produit_id, quantite_initiale_base,
 unite_saisie_id, proposition_id, utilisateur_id, appareil_id, cree_le
ON lot_alimentaire
BEGIN
 SELECT RAISE(ABORT, 'champ de lot immuable');
END;
CREATE TRIGGER trg_lot_deplacement_meme_foyer
BEFORE UPDATE OF emplacement_id ON lot_alimentaire
BEGIN
 SELECT RAISE(ABORT, 'emplacement d''un autre foyer')
 WHERE (SELECT foyer_id FROM emplacement_stock WHERE id = NEW.emplacement_id) IS NOT OLD.foyer_id;
END;
CREATE TRIGGER trg_lot_no_delete
BEFORE DELETE ON lot_alimentaire
BEGIN
 SELECT RAISE(ABORT, 'lot non supprimable : utiliser etat jete');
END;
-- ---------- Triggers : mouvement ----------
CREATE TRIGGER trg_mouvement_stock_non_negatif
BEFORE INSERT ON mouvement_stock
WHEN NEW.type <> 'initial'
BEGIN
 SELECT RAISE(ABORT, 'stock negatif interdit')
 WHERE (SELECT COALESCE(SUM(delta_base), 0) FROM mouvement_stock WHERE lot_id = NEW.lot_id)
 + NEW.delta_base < 0;
END;
-- INSERT OR REPLACE ne doit jamais remplacer une ligne existante.
CREATE TRIGGER trg_mouvement_no_replace
BEFORE INSERT ON mouvement_stock
WHEN EXISTS (SELECT 1 FROM mouvement_stock WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'mouvement_stock ne peut pas etre supprime (remplacement interdit)'); END;
CREATE TRIGGER trg_lot_no_replace
BEFORE INSERT ON lot_alimentaire
WHEN EXISTS (SELECT 1 FROM lot_alimentaire WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'lot non supprimable (remplacement interdit)'); END;
CREATE TRIGGER trg_mouvement_immuable_upd
BEFORE UPDATE ON mouvement_stock
BEGIN SELECT RAISE(ABORT, 'mouvement_stock est immuable'); END;
CREATE TRIGGER trg_mouvement_immuable_del
BEFORE DELETE ON mouvement_stock
BEGIN SELECT RAISE(ABORT, 'mouvement_stock ne peut pas etre supprime'); END;
-- ---------- Triggers : comptage ----------
CREATE TRIGGER trg_comptage_coherence
BEFORE INSERT ON comptage_stock
BEGIN
 SELECT RAISE(ABORT, 'mouvement de comptage invalide')
 WHERE NOT EXISTS (SELECT 1 FROM mouvement_stock m
 WHERE m.id = NEW.mouvement_id AND m.lot_id = NEW.lot_id
 AND m.type = 'ajustement'
 AND m.delta_base = NEW.quantite_comptee_base - NEW.quantite_theorique_base);
END;
CREATE TRIGGER trg_comptage_immuable_upd
BEFORE UPDATE ON comptage_stock
BEGIN SELECT RAISE(ABORT, 'comptage immuable'); END;
CREATE TRIGGER trg_comptage_immuable_del
BEFORE DELETE ON comptage_stock
BEGIN SELECT RAISE(ABORT, 'comptage immuable'); END;
INSERT INTO schema_migration(version, nom, applique_le)
VALUES (3, 'inventaire', strftime('%Y-%m-%dT%H:%M:%fZ','now'));
