# Plan Docmadi / Néfralia — 3 personnes, du 4/12 au 11/01

## Contexte
Le code est regroupé dans `Raiyzox/Docmadi` (front React, API Node 0.4.0, infra PostgreSQL Azure, backend Python d'anomalies dans `backend/`).
Aujourd'hui, **8 écrans sur 31 sont branchés** : connexion, activation, les 4 écrans soignant, la liste et la création d'utilisateurs admin.
Sur les 33 fonctionnalités prévues (`docs/Fonctionnalites_Docmadi_1.pptx`), l'essentiel reste à faire : espace patient, messagerie, contenus éducatifs, notifications et rappels, MFA, mot de passe oublié, journaux et statistiques admin, moteur d'alertes réel.

Jalons : **tests communs 10/12**, séance 11/12, présentation fin décembre, fin du projet **11/01**.

But du plan : 3 pistes parallèles qui **ne touchent pas aux mêmes fichiers**, un contrat d'API commun fixé dès le jour 1, et une version en ligne testable à chaque jalon.

### Ce qui existe déjà et qu'on réutilise (ne pas réécrire)
- **Middlewares d'authentification** : `exigerConnexion`, `exigerRole`, `journaliser` dans `api/src/auth.js:44-142`. Toute nouvelle route les utilise, et toute action sensible appelle `journaliser`, qui alimente `journal_acces`.
- **Modèle de routeur par rôle** : `api/src/soignant.js:1-25`, avec un middleware qui retrouve `req.idMedecin`. On copie ce modèle pour `req.idPatient`.
- **Fonctions de validation et jetons à usage unique** : `texte`, `emailValide`, `mdpValide`, `empreinteJeton` (SHA-256) dans `api/src/invitations.js:20-35`. On les sort dans `api/src/validation.js` et on les réutilise pour le mot de passe oublié et la MFA.
- **Envoi d'e-mails** : `envoyerEmail()` dans `api/src/mail.js`, via Azure Communication Services.
- **Appels API côté front** : `apiFetch()` dans `front/src/api/client.js:22`, qui ajoute le jeton et gère le 401. Les formats d'affichage sont dans `front/src/api/format.js`.
- **Contrat attendu par chaque écran** : en tête de chaque page de `front/src/pages/**`, un commentaire `DONNÉES : GET /api/...`. C'est la base du contrat d'API.
- **Moteur de risque** : `backend/backend_anomalies/*` (seuils, tendances, Isolation Forest, score, alertes). Ses colonnes correspondent déjà aux tables de la base.
- **PR #10 ouverte chez Farah** (`etape4/rendez-vous`, ericabarreto11pe-gif) : rendez-vous **déjà codés** (table `creneau`, statuts `demande`/`refuse`, `api/src/patient.js`, les deux agendas). **À intégrer, pas à refaire.**

---

## Sprint 0 — le socle (4 → 6/12, les 3 ensemble, environ 1 jour)
1. **Rapatrier le travail en cours.** `git fetch farah`, puis fusionner `farah/etape4/rendez-vous` (PR #10) dans `main`. Récupérer aussi la branche front de Sofi et `mfa.js` dès qu'elles sont poussées (tâches 1 et 2 du guide).
2. **Remplir le `CLAUDE.md`** à la racine (section « Le projet ») et créer `NOTES.md` avec les rubriques Décisions / Bugs résolus / À faire.
3. **Base PostgreSQL locale avec Docker.** Créer `docker-compose.yml` (postgres:16 + script d'initialisation) et `infra/seed-local.js` (schéma, import des CSV, comptes de démo), avec `PGSSL=off`, déjà prévu dans `api/src/db.js:14`.
   → Chacun développe et teste **sans Azure, sans pare-feu, sans risquer la prod**.
4. **Système de migrations.** `infra/appliquer-schema.js` exécute `01_schema.sql` puis tous les `infra/sql/NN_*.sql` dans l'ordre, et note ceux déjà appliqués dans une table `schema_migrations`.
   - Numéros réservés pour éviter les collisions : **A = 10-19, B = 20-29, C = 30-39**.
   - ⚠️ Sur Azure, les migrations demandent le compte `farah_admin` (`equipe_test` ne peut pas créer de table). Il faut obtenir son mot de passe, ou que Farah les lance.
5. **CI GitHub Actions** (`.github/workflows/ci.yml`) sur chaque PR :
   - `api` : `npm ci` + `node --test`, avec un service postgres ;
   - `front` : `npm ci && npm run build` ;
   - `backend` : `pip install pandas scikit-learn && python -m unittest`.
6. **Contrat d'API** `docs/api-contrat.md` : toutes les routes, le corps envoyé, la réponse et les codes d'erreur, déduits des commentaires `DONNÉES` des pages. Validé par les 3 personnes **avant** de coder. C'est ce qui permet au front et à l'API d'avancer en parallèle.
7. **Hygiène.**
   - Protection de `main` : PR obligatoire et CI verte.
   - Révoquer les 2 jetons GitHub exposés.
   - Ajouter `api/test/`, avec `supertest` en dépendance de développement.

---

## Les 3 pistes (chaque personne possède ses fichiers)

### Personne A — Infra, sécurité, authentification, admin (Raiyan, propriétaire Azure)
**Fichiers possédés** : `infra/`, `.github/`, `docker-compose.yml`, `api/src/auth.js`, `api/src/mfa.js`, `api/src/admin.js`, `front/src/pages/auth/*`, `front/src/pages/admin/*` (sauf `Contents.jsx`).

| # | Tâche | Détail technique | Pour le |
|---|---|---|---|
| A1 | Socle du sprint 0 | Docker, migrations, CI, protection de `main` | 6/12 |
| A2 | Mot de passe oublié + renvoi du lien | Migration 10 : table `jeton_usage_unique` (`id_user`, `token_hash`, `usage` = `reset` ou `activation`, `expire_le`, `utilise_le`). Routes `POST /api/auth/forgot-password` (réponse toujours 200, pour ne pas révéler les comptes existants) et `POST /api/auth/reset-password`. Réutilise `empreinteJeton` et `envoyerEmail`. Branche `ForgotPassword.jsx` et `ResetPassword.jsx`. **Le SMS est abandonné** : ACS demande un numéro payant ; on garde l'e-mail seul. | 10/12 |
| A3 | MFA par e-mail | Migration 11 : `code_mfa` (code à 6 chiffres haché, 5 min, 5 essais). Le login renvoie `{mfaRequis, jetonTemporaire}`, puis `POST /api/auth/verify-code` délivre le vrai JWT. Option par rôle (obligatoire pour soignant et admin). Branche `OtpInput.jsx`. Relire `mfa.js` de Farah s'il arrive. | 11/12 |
| A4 | Admin : gestion des comptes | `GET/PUT /api/admin/utilisateurs/:id`, puis `/suspendre` et `/renvoyer-invitation`. Le statut va dans `utilisateur.statut_compte`. | 11/12 |
| A5 | Admin : journaux et export | `GET /api/admin/journaux?du&au&type&q` (paginé), `GET /api/admin/journaux/export.csv` en flux. Branche `AuditLogs.jsx`. | fin déc |
| A6 | Admin : tableau de bord | `GET /api/admin/stats` (agrégats SQL : comptes, actifs sur 7 jours, saisies sur 7 jours, alertes ouvertes, invitations), avec des séries par jour pour les graphiques. | fin déc |
| A7 | RGPD et consentement | Migration 12 : `consentement` (`id_user`, type, version, accord_le, retrait_le). Écran au premier login, retrait dans le profil, export des données du patient en JSON. | fin déc |
| A8 | Sécurité Azure | Sauvegardes PostgreSQL vérifiées (rétention, test de restauration sur une copie), alertes de coûts, mise en ligne scriptée dans `scripts/deploy.ps1` (build → ACR → `containerapp update`). En option : déploiement automatique par GitHub Actions avec connexion OIDC, si le tenant UPEC autorise l'enregistrement d'une application. | 11/01 |
| A9 | Mises en ligne | Publier chaque jalon (10/12, fin déc, 11/01) et appliquer les migrations sur `docmadi`, avec l'accord de Farah. | jalons |

### Personne B — Parcours de soin (API + écrans patient et soignant)
**Fichiers possédés** : `api/src/patient.js` (créé par la PR #10), `api/src/soignant.js`, `api/src/messages.js`, `front/src/pages/patient/*` (sauf Library, Quiz, Faq), `front/src/pages/caregiver/*`.

| # | Tâche | Détail technique | Pour le |
|---|---|---|---|
| B1 | Intégrer la PR #10 (rendez-vous) | Relire, tester en local, corriger, fusionner. Lier le statut `prevu` à une notification (voir B6). | 6/12 |
| B2 | Saisie patient (UC08-09) | `POST /api/patient/saisies {date, mesures{}, symptomes[]}`, en une transaction qui insère dans `mesure` et `symptome`. Validation des bornes (température 34-43, etc.). Codes des symptômes : ceux de `backend/backend_anomalies/config.py` (`SYMPTOMES_POIDS`), servis par `GET /api/patient/referentiel`. Appelle le moteur de risque (C3) **sans bloquer** la saisie. Branche `Entry.jsx`. | 10/12 |
| B3 | Accueil + évolution (UC07, UC11) | `GET /api/patient/tableau-de-bord` (prénom, statut du jour, prochains rendez-vous, alertes actives). `GET /api/patient/mesures?type=&du=&au=`. Graphiques avec **recharts** dans `Results.jsx` (poids, tension, température, créatinine, DFG). | 10/12 |
| B4 | Traitement + prises (UC12-13) | Migration 20 : `prise_medicament` (`id_patient`, `id_prescription`, `id_medicament`, `prevue_le`, `prise_le`, statut). `GET /api/patient/traitements` (jointure `prescription`, `contenir`, `medicament`), `POST /api/patient/prises/:id`. L'observance calculée remonte dans le dossier soignant. | 11/12 |
| B5 | Messagerie (UC18, UC37) | `api/src/messages.js`, monté sur `/api/patient/messages` et `/api/soignant/messages`, sur la table `message` existante. Un patient ne parle qu'à ses soignants (vérification par `suivre`). Marquer comme lu (`date_lecture`), badge des non-lus, rafraîchissement toutes les 20 s (pas de WebSocket pour le MVP). | fin déc |
| B6 | Notifications et rappels (UC15-16) | Migration 21 : `notification` (`id_user`, type `rappel`/`alerte`/`posologie`/`rdv`, titre, contenu, `cree_le`, `lu_le`). `GET /api/patient/notifications`, `POST /:id/lu`. Les rappels quotidiens (saisie, prise, rendez-vous à J-1) sont créés par le job de C4. Plus le bouton urgence (numéro affiché, journalisé). | fin déc |
| B7 | Profil + réglages (UC04) | `GET/PUT /api/patient/profil` (téléphone, contacts, préférences). | fin déc |
| B8 | Dossier soignant en 8 onglets | Découper `PatientFile.jsx` en onglets (profil, greffe, biologie, mesures, symptômes, traitement, rendez-vous, alertes), en réutilisant les données de `GET /api/soignant/patients/:id`. | 11/01 |

### Personne C — Données, moteur de risque, contenus éducatifs (Mohamed ou Shunporina)
**Fichiers possédés** : `backend/`, `data/`, `api/src/risque.js`, `api/src/education.js`, `front/src/pages/patient/{Library,Quiz,Faq}.jsx`, `front/src/pages/admin/Contents.jsx`.

| # | Tâche | Détail technique | Pour le |
|---|---|---|---|
| C1 | Nettoyer les données | Remettre les accents dans les CSV (`Hôpital`, `Néphrite`, `Baisse diurèse`, `µmol/L`) avec un script de correspondance. Réimport avec `infra/importer-csv.js --remplacer` sur `docmadi_test`. | 6/12 |
| C2 | Le moteur lit PostgreSQL | Dans `backend/backend_anomalies/chargement.py`, ajouter `charger_brut_pg(dsn)`. Il lit les 5 tables avec `pandas.read_sql` et `psycopg`, en renommant les colonnes comme les CSV (elles sont identiques). Le mode CSV reste disponible pour les tests. Choix par `--source csv\|pg`. | 10/12 |
| C3 | Service HTTP d'analyse | Remplacer `http.server` par **FastAPI** (validation, `/docs` automatique). Route `POST /analyse {id_patient, date}`, qui lit la base et renvoie `{score, niveau, anomalies, alerte}`. Côté Node, `api/src/risque.js` l'appelle (`RISK_ENGINE_URL`, délai max 5 s) puis **écrit l'alerte dans `alerte`**. Migration 30 : `alerte` reçoit `score_risque`, `motifs JSONB`, `source` (`import`/`moteur`) et `cle` unique (`AL-<id>-<date>`, pour ne jamais créer de doublon). Correspondance des niveaux : `modere` → `info`, `eleve` → `attention`, `critique` → `critique`. | 11/12 |
| C4 | Calcul en lot + rappels | `python main.py --source pg --ecrire-alertes` recalcule tous les patients chaque nuit, puis crée les notifications de rappel (table de B6). Mis en ligne comme **Azure Container Apps Job** planifié (coût quasi nul). Le service C3 en Container App à **ingress interne**. Avec l'accord de Farah, c'est son crédit. | fin déc |
| C5 | Suivi personnalisé (7 réglages) | Migration 31 : `reglage_suivi` (`id_patient`, fréquence de saisie, seuils personnalisés de créatinine et de poids, cible de tacrolémie selon l'ancienneté de la greffe, statut diabétique pour la glycémie…). Le moteur les lit à la place des valeurs par défaut de `config.py`. Écran dans le dossier soignant (avec B). | fin déc |
| C6 | Contenus éducatifs | Migration 32 : `quiz`, `quiz_question`, `quiz_resultat`, `faq`, en réutilisant `contenu_educatif` et `diffuser` pour les 12 fiches. Fichier de données initiales `data/contenus.json` (12 fiches, 4 quiz de 5 questions, 20 questions de FAQ, à faire valider). Routes `GET /api/education/articles\|quiz\|faq`, `POST /api/education/quiz/:id/reponses`, back-office `GET/POST /api/admin/contenus`. Branche `Library`, `Quiz`, `Faq` et `Contents`. | fin déc |
| C7 | Valider le moteur | Comparer les 663 alertes calculées aux 136 importées. Documenter les écarts dans `backend/README.md`. Tests unitaires sur `charger_brut_pg` (avec la base Docker). | 11/01 |

---

## Calendrier

| Dates | A | B | C | Ce qui est en ligne |
|---|---|---|---|---|
| 4-6/12 | Sprint 0 (Docker, migrations, CI, contrat) | Intégrer la PR #10 | Nettoyer les données | — |
| 7-10/12 | Mot de passe oublié | Saisie, accueil, graphiques | Moteur sur PostgreSQL | **10/12 : tests communs v0.5** |
| 11/12 | MFA, gestion des comptes | Traitement et prises | Service d'analyse + alertes réelles | v0.6 |
| 12-31/12 | Journaux, statistiques, RGPD | Messagerie, notifications, profil | Calcul en lot, réglages, contenus | **Présentation fin déc : v0.8** |
| 1-11/01 | Sécurité, sauvegardes, mise en ligne scriptée | Dossier en 8 onglets, finitions | Validation du moteur | **11/01 : v1.0** |

## Règles de travail en parallèle
- **Une branche par tâche** (`A2-mot-de-passe-oublie`). PR petite : 1 tâche = 1 PR. Relue par une autre personne. CI verte obligatoire.
- **Le contrat d'API d'abord.** Le front code contre le contrat, avec des données fictives si la route n'est pas prête. On ne change pas une route sans mettre le contrat à jour.
- **Fichier partagé `api/src/index.js`** : chacun ajoute seulement sa ligne `app.use(...)`. Les conflits restent triviaux.
- **Migrations** : uniquement dans sa plage de numéros, jamais modifiées une fois appliquées.
- **On teste sur la base Docker locale**, puis sur `docmadi_test`. La prod change seulement aux jalons.

## Vérification (à chaque PR et à chaque jalon)
1. `docker compose up -d`, puis `node infra/seed-local.js`, puis `npm test` dans `api` (tests supertest : 401 sans jeton, 403 avec le mauvais rôle, 404 si c'est le patient d'un autre, cas nominal, entrée invalide → 400).
2. `python -m unittest` dans `backend`, et `npm run build` dans `front`.
3. Test de bout en bout avec **Playwright** : un patient saisit une température de 39 °C et de la fièvre → le soignant voit une nouvelle alerte → il la traite → le patient reçoit une notification.
4. Après la mise en ligne : `/api/test` (version), `/api/health`, puis un parcours manuel avec les comptes de démo de prod.
5. `/security-review` et `/code-review` sur chaque PR qui touche à l'authentification, à l'admin ou aux données de santé.

---

## Skills et plugins utiles

**Déjà disponibles (à lancer dans Claude Code)**

| Skill | Quand | Qui |
|---|---|---|
| `/init` | Remplir le `CLAUDE.md` du dépôt (sprint 0) | A |
| `/code-review` | Avant chaque fusion de PR | tous |
| `/security-review` | PR sur l'authentification, la MFA, les jetons, l'admin, l'export RGPD | A |
| `/simplify` | Nettoyer une PR avant relecture | tous |
| `/run` | Lancer l'appli et vérifier une fonctionnalité dans le vrai navigateur | tous |
| `frontend-design` | Écrans patient (accueil, graphiques), cohérence de la charte Néfralia | B |
| `dataviz` | Graphiques recharts de `Results.jsx` et du tableau de bord admin | B, A |
| `/ship`, `/steward` | Pousser, ouvrir la PR et suivre CI et commentaires jusqu'à la fusion | tous |
| `/fewer-permission-prompts` | Réduire les demandes d'autorisation répétitives | tous |
| `anthropic-skills:pptx` | Support de la présentation de fin décembre | tous |
| `anthropic-skills:docs` | Guide utilisateur et documentation finale | C |
| `education-agent-skills:retrieval-practice-generator` | Rédiger les 4 quiz de 5 questions | C |
| `arn-spark:arn-spark-ui-interactor` | Parcours automatisés avec captures d'écran | B |

**Plugins à installer (catalogue Anthropic)**
- **github** (serveur MCP officiel) : PR, issues, relectures depuis Claude. Utile pour un tableau des tâches A1…C7 en issues.
- **playwright** (Microsoft) : tests de bout en bout du parcours saisie → alerte → traitement.
- **Data** (Anthropic) : écriture et vérification des requêtes SQL, contrôle des données importées (C1, C7).
- **Spec Security Review** (communautaire) : en complément de `/security-review` avant la mise en ligne. En lecture seule.
- À éviter : *Azure DevKit*. Il est communautaire, ajoute des hooks à accès élevé, et vise AKS, App Service et Bicep, que le projet n'utilise pas.

**Sous-agents (déjà installés chez toi, voir le CLAUDE.md)** : `collecteur` et `Explore` pour lire le code et les logs, `analyste` pour relire une PR ou diagnostiquer un bug.

## Points bloquants à régler tout de suite
1. **Compte `farah_admin`** (ou Farah elle-même) pour appliquer les migrations sur Azure.
2. **Accord de Farah** pour 2 nouvelles ressources (Container App interne du moteur + Job de nuit) et pour les mises en ligne aux jalons.
3. **Qui est B et qui est C** (Mohamed ou Shunporina sur le moteur ; ericabarreto11pe-gif, l'auteure de la PR #10, est une bonne candidate pour B).
4. Révoquer les 2 jetons GitHub exposés.
