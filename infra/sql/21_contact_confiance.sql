-- B7 : personne de confiance du patient (profil, contrat P18/P19).
-- La table patient est déjà interdite à l'équipe Data (appliquer-schema.js, TABLES_SENSIBLES).
ALTER TABLE patient ADD COLUMN IF NOT EXISTS contact_confiance_nom VARCHAR(150);
ALTER TABLE patient ADD COLUMN IF NOT EXISTS contact_confiance_telephone VARCHAR(20);
