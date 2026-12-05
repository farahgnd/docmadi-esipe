# NOTES — mémoire du projet Docmadi

## Décisions
- 2026-12-04 — Dépôt de référence : `Raiyzox/Docmadi` (privé). Il regroupe `farahgnd/docmadi-esipe` (remote `farah`) et `mohamedbadawi-ms/farge-backend` (remote `backend`, dans `backend/`), avec leur historique.
- 2026-12-04 — Plan à 3 pistes A/B/C : `docs/plan-equipe.md`. Contrat d'API (77 routes, 7 questions ouvertes en section 12) : `docs/api-contrat.md`.
- 2026-12-04 — Base locale Docker (`docker-compose.yml`, port 127.0.0.1:5433, auth `trust`, sans mot de passe dans le dépôt). Préparation complète : `node infra/seed-local.js`, qui refuse toute autre adresse que la locale.
- 2026-12-04 — Migrations : `infra/sql/NN_*.sql` (NN ≥ 02), appliquées une seule fois par `infra/appliquer-schema.js` et notées dans `schema_migrations`. Plages : A 10-19, B 20-29, C 30-39. Le compte applicatif reçoit les droits sur les nouvelles tables ; `data_lecture`, aucun par défaut.
- 2026-12-04 — SMS abandonné pour le MVP (numéro ACS payant) : e-mail seulement pour les liens et la MFA.
- 2026-12-04 — Accents remis dans les CSV fictifs par `data/corriger-accents.py`. Les codes techniques (`nom_symptome`, `type_analyse`…) restent inchangés.
- 2026-12-04 — Mot de passe oublié (A2) : `api/src/motdepasse.js` + migration `10_jeton_usage_unique.sql`. Lien 30 min à usage unique, puis code à 6 chiffres par e-mail (HMAC avec JWT_SECRET, 5 essais). Validation commune extraite dans `api/src/validation.js`. En local sans ACS : `MAIL_DEBUG=1` affiche lien et code dans la console.
- 2026-12-04 — Saisie patient (B2) : `api/src/saisies.js` (référentiel aux codes du moteur, une saisie par jour qui remplace, jour en Europe/Paris). `analyse` vaut `null` tant que le moteur (C3) n'est pas branché.
- 2026-12-04 — Accueil et courbes patient (B3) : `api/src/suivi.js` + `Dashboard.jsx` et `Results.jsx` (recharts). L'état du jour vient des alertes ouvertes du jour tant que le moteur n'est pas branché ; `prisesDuJour` vaut `null` jusqu'à B4. Courbes en bleu `#257de0` et orange `#f47230` (palette validée daltonisme), car la charte est trop terne pour des lignes.
- 2026-12-04 — MFA (A3) : branche `etape5/double-authentification` d'Abdel-Aziz intégrée telle quelle (code à 5 chiffres, routes `verifier-code` / `renvoyer-code`, table `code_connexion` dans `01_schema.sql`). Tests automatisés : `api/test/mfa.test.js`. Le contrat suit ce choix.
- 2026-12-04 — Gestion des comptes admin (A4) : routes AD4 à AD9 dans `api/src/admin.js`, écran `front/src/pages/admin/UserEdit.jsx`. `exigerConnexion` (`api/src/auth.js`) relit `statut_compte` à chaque requête : une suspension coupe la session tout de suite. Pas de suppression de compte (données de santé à conserver).
- 2026-12-04 — Traitement et prises (B4) : migration `20_prise_medicament.sql` (colonne `contenir.horaires` + table `prise_medicament`), `api/src/traitements.js`, `Treatment.jsx`. Horaires du jeu fictif déduits de la molécule (2 prises/jour pour tacrolimus, MMF, ciclosporine, évérolimus ; 1 le matin pour prednisone et azathioprine ; aucune pour le bélatacept, perfusion). Colonne `horaires` ajoutée à `data/csv/15_contenir.csv`.
- 2026-12-04 — Journaux d'accès, export CSV et statistiques admin (A5/A6) : `api/src/journaux.js` (monté dans `admin.js`), migration `11_index_journal.sql`. Export CSV : BOM + `;`, cellules commençant par `= + - @` neutralisées (injection de formule Excel), téléchargement par `fetch` avec en-tête (`apiDownload` dans `front/src/api/client.js`), jamais le jeton dans l'URL. « Saisies par jour » = patients ayant une mesure ou un symptôme ce jour-là.
- 2026-12-04 — Reste à faire et répartition à 2 : `docs/plan.md`.
- 2026-12-04 — Messagerie (B5) : `api/src/messages.js` (un routeur par côté, monté dans `patient.js` et `soignant.js`), composant commun `front/src/components/Messagerie.jsx`, rafraîchi toutes les 20 s. Cloisonnement par `suivre` (404 sinon). Ouvrir un fil marque les messages reçus comme lus.
- 2026-12-04 — Observance côté soignant : `observanceApp` dans `GET /api/soignant/patients/:id` (`observance()` dans `api/src/traitements.js`), calculée depuis le premier jour où le patient ouvre sa page Traitement (14 jours au plus), pour ne pas compter les jours d'avant l'application.
- 2026-12-04 — Profil patient (B7) : `api/src/profil.js`, migration `21_contact_confiance.sql`. Le patient ne modifie que téléphone et personne de confiance.
- 2026-12-04 — Notifications (B6) : `api/src/notifications.js`, migration `22_notification.sql` (table ajoutée à `TABLES_SENSIBLES`). Rappels créés à la demande (clé unique, jamais de doublon) tant que le job de nuit C4 n'existe pas. Notifications aussi créées par la messagerie et par la décision du médecin sur un rendez-vous.
- 2026-12-04 — Historique fictif récent de `patient.demo` : `infra/simuler-historique.js` (relançable, une transaction, comptes de démo seulement), ajouté à `seed-local.js`.

- 2026-12-04 : l'admin choisit les patients suivis d'un médecin (création et fiche, `api/src/admin.js` appliquerPatients, `front/src/components/PatientPicker.jsx`). Un patient garde 1 à 5 médecins.

- 2026-12-05 : mise en ligne API 0.5.0 + front 0.4.0 (api/front-docmadi-v2) ; migrations 10-22 appliquées sur `docmadi` avec farah_admin ; historique de démo ajouté. Raiyan est Propriétaire permanent de rg-docmadi-infra ; `az` exige un login MFA (`--use-device-code`). Diagnostic lecture seule : `infra/etat-base.js`.

- 2026-12-05 : la MFA s'applique à tous les comptes ; les comptes de démo @exemple.test ne reçoivent pas le code en ligne. `infra/emails-demo.js --boite …` les redirige vers des alias « + » d'une vraie boîte (adresse passée en argument, jamais dans le code) ; `--restaurer` avant de relancer creer-comptes-demo/simuler-historique/importer-csv.

- 2026-12-05 : moteur de risque branché en local (C2/C3). `charger_brut_pg` (`backend/backend_anomalies/chargement.py`) lit les 5 tables santé avec `data_lecture` ; `backend/service.py` (FastAPI, en-tête `X-Cle-Interne` = `MOTEUR_CLE`) ; l'API l'appelle après la saisie (`api/src/risque.js`, 5 s max, saisie jamais bloquée) et écrit l'alerte (migration `30_alerte_moteur.sql`, clé `AL-<patient>-<AAAAMMJJ>`, une alerte traitée n'est pas rouverte). Niveaux : modere/eleve -> attention, critique -> critique. Une journée avec seulement des symptômes est aussi analysée.
- 2026-12-05 : contenus éducatifs (C6). Migration `31_contenus.sql` (statut brouillon/publié, `deja_publie`, FAQ = type de contenu, `quiz_question`, `quiz_resultat` sensible). Contenus de départ dans `data/contenus.json` (8 fiches, 3 quiz, 12 FAQ, à faire valider par l'équipe médicale), importés par `infra/importer-contenus.js` (relançable, ne réécrit pas). API `api/src/education.js` (E1-E7 : bonne réponse jamais envoyée avant correction, lecture notée dans `diffuser`) et `api/src/contenus.js` (AD17-AD23). Texte en Markdown simple rendu sans HTML (`front/src/components/Markdown.jsx`).

## Bugs résolus
- 2026-12-05 — `apiFetch` sérialise déjà `body` : passer un objet, jamais `JSON.stringify(...)` (sinon « Serveur injoignable »). Mobile : la page débordait à cause des tableaux et des titres longs ; corrigé par `.content { min-width: 0 }` et la coupure des titres (`front/src/styles.css`, fin de fichier).
- 2026-12-04 — Sur Azure, `infra/setup-environnements.js:85` donne par défaut la lecture de toute nouvelle table à `data_lecture` : `jeton_usage_unique` était lisible par l'équipe Data sur `docmadi_test`. `infra/appliquer-schema.js` retire maintenant ce droit à chaque exécution (liste `TABLES_SENSIBLES`, à compléter pour toute nouvelle table sensible).
- 2026-12-04 — `front/src/components/OtpInput.jsx` : une saisie rapide ou le remplissage automatique du code ne gardait que le 1er chiffre (état périmé + `maxLength=1`). Les chiffres sont maintenant répartis dans les cases.

## À faire
- Lancer `infra/simuler-historique.js` sur `docmadi_test` puis sur la prod (après les migrations).
- La base de prod contient des adresses e-mail réelles (comptes de test de l'équipe) : à remplacer par `@exemple.test`, en accord avec Farah.
- Révoquer les 2 jetons GitHub exposés dans la conversation du 04/12.
- Migrations Azure : `docmadi_test` à jour (04/12, par Raiyan avec `farah_admin`). `docmadi` (prod) : à faire avec l'accord de Farah, avant de déployer la nouvelle API.
- Les libellés patients des 16 symptômes (`api/src/saisies.js`) sont à faire valider par l'équipe médicale (piste C).
- Pousser sur `farahgnd/docmadi-esipe` : le compte Raiyzox n'a pas le droit d'écriture (403). Demander à Farah un accès « Write », ou passer par un fork + PR.
- Mise en ligne de la MFA : créer la table `code_connexion` en prod AVANT de déployer l'API, sinon plus personne ne peut se connecter.
- Azure : appliquer la migration 20 (`node infra/appliquer-schema.js docmadi_test`, compte `farah_admin`) AVANT toute réimportation des CSV (nouvelle colonne `horaires`) et avant de déployer l'API.
- Observance : remonter le taux de prises confirmées dans le dossier soignant (B4, côté soignant).
- Azure : migrations 11, 21 et 22 à appliquer sur `docmadi_test` (et prod au déploiement), même procédure que la 20.
- Moteur en ligne : Container App `moteur-docmadi` à ingress interne, min 0 réplique (accord de Farah), mot de passe `data_lecture` et `MOTEUR_CLE` en secrets, puis `RISK_ENGINE_URL` + `MOTEUR_CLE` sur `api-docmadi-v2`. Migration 30 avant la nouvelle API.
- Prod (accord de Farah) : migration 31 puis `node infra/importer-contenus.js docmadi --confirmer-prod`, avant de déployer l'API et le front des contenus éducatifs.
