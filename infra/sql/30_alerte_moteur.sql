-- Migration 30 (piste C) : alertes calculées par le moteur de risque après chaque saisie (C3, contrat P3 et M1).
-- Les alertes déjà présentes viennent de l'import du jeu fictif : source = 'import'.

ALTER TABLE alerte ADD COLUMN IF NOT EXISTS source VARCHAR(10) NOT NULL DEFAULT 'import'
    CHECK (source IN ('import', 'moteur'));
-- Score et motifs bruts du moteur, pour les soignants (le patient ne voit qu'une phrase simple).
ALTER TABLE alerte ADD COLUMN IF NOT EXISTS score_risque NUMERIC(6, 2);
ALTER TABLE alerte ADD COLUMN IF NOT EXISTS motifs JSONB;
-- Une seule alerte moteur par patient et par jour (AL-<id_patient>-<AAAAMMJJ>) : une seconde saisie
-- le même jour met à jour l'alerte au lieu d'en créer une autre.
ALTER TABLE alerte ADD COLUMN IF NOT EXISTS cle VARCHAR(40) UNIQUE;

COMMENT ON COLUMN alerte.source IS 'import (jeu fictif) ou moteur (calculée après une saisie du patient).';
COMMENT ON COLUMN alerte.cle IS 'Clé du moteur AL-<id_patient>-<AAAAMMJJ> ; NULL pour les alertes importées.';
