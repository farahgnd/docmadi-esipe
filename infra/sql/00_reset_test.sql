-- =====================================================================
-- Docmadi — remise à zéro de la base de TEST uniquement.
-- Supprime toutes les tables de docmadi_test pour repartir de zéro.
-- Refuse de s'exécuter sur toute autre base (en particulier docmadi).
-- =====================================================================
DO $$
BEGIN
    IF current_database() <> 'docmadi_test' THEN
        RAISE EXCEPTION 'Refusé : ce script ne s''exécute que sur docmadi_test (base actuelle : %).', current_database();
    END IF;
END $$;

BEGIN;
DROP TABLE IF EXISTS
    notification, prise_medicament, jeton_usage_unique, code_connexion, journal_acces, invitation, message, diffuser, contenu_educatif, alerte,
    contenir, medicament, prescription, rendez_vous, creneau, resultat_biologique,
    symptome, mesure, consultation, dialyse, greffe, suivre,
    administrateur, medecin, dossier_medical, patient, utilisateur, schema_migrations
CASCADE;
COMMIT;
