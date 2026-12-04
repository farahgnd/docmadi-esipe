# Plan — ce qu'il reste à faire (mis à jour le 04/12/2026)

> Document de travail pour 2 personnes : **Raiyan** (infra, sécurité, admin, mises en ligne) et
> **le collaborateur** (parcours patient et soignant). Le plan complet à 3 pistes reste dans
> `docs/plan-equipe.md`, et le détail de chaque route dans `docs/api-contrat.md`.

Jalons : **tests communs le 10/12** · présentation fin décembre · **fin du projet le 11/01**.

---

## 1. Où on en est

**Branche de travail : `sprint1`** (PR ouverte vers `main` sur `Raiyzox/Docmadi`, CI verte).

| Espace | Fait (dans `sprint1`) | En ligne aujourd'hui ? |
|---|---|---|
| Connexion | Connexion + code à 5 chiffres par e-mail, activation, mot de passe oublié, suspension immédiate | Connexion et activation seulement |
| Admin | Liste, création, fiche, modification, suspension, réactivation, renvoi du lien, réinitialisation du mot de passe | Liste et création seulement |
| Admin | Journaux d'accès + export CSV (A5), statistiques du tableau de bord (A6) | Non |
| Soignant | Patients, dossier, alertes, agenda, invitation d'un patient | Oui |
| Patient | Accueil, rendez-vous, saisie du jour, courbes, traitement et prises, messagerie (B5), profil (B7) | Non (espace presque vide en ligne) |
| Soignant (nouveau) | Messagerie avec les patients (B5), observance déclarée dans le dossier | Non |

Tests : 48 tests API (`cd api; npm test`), build du front OK.

---

## 2. Comment travailler à deux sans se marcher dessus

1. **Une branche par tâche**, partie de `sprint1` : `git switch sprint1; git pull; git switch -c B5-messagerie`.
2. **Chacun ses fichiers** (voir les tableaux plus bas). Fichiers partagés : `api/src/index.js`, `api/src/patient.js`
   et `api/src/soignant.js`. On y ajoute seulement sa ligne `router.use(...)` ou `app.use(...)`.
3. **Migrations SQL** : une nouvelle migration par changement, jamais modifier une migration déjà appliquée.
   Numéros réservés : Raiyan **12 à 19**, collaborateur **22 à 29**, moteur et contenus **30 à 39**.
4. **Le contrat d'abord** : avant de coder une route, vérifier ou compléter sa fiche dans `docs/api-contrat.md`.
5. **Tester en local** (base Docker, données fictives) avant chaque PR : `npm test` dans `api`,
   `npm run build` dans `front`, puis un essai dans le navigateur.
6. **PR petite, relue par l'autre**, CI verte avant de fusionner. Messages de commit : `feat: …`, `fix: …`.
7. **Jamais** : le fichier `.env` sur GitHub, une vraie adresse e-mail ou une vraie donnée de santé dans la base,
   une modification de la prod sans l'accord de Farah.

---

## 3. Urgent : avant les tests communs du 10/12

| # | Tâche | Qui | Détail |
|---|---|---|---|
| U1 | Pousser `sprint1` (A5, A6, B5, B7 commités en local) | Raiyan | Puis appliquer les migrations 11, 21 et 22 sur `docmadi_test`. |
| U2 | Faire relire et fusionner `sprint1` dans `main` | Les deux | Relecture de la PR par le collaborateur. |
| U3 | Accord de Farah pour la mise en ligne | Raiyan | Expliquer : schéma à appliquer sur la prod, nouvelle API et nouveau front. |
| U4 | Mettre à jour la base de prod | Raiyan | `node infra/appliquer-schema.js docmadi --confirmer-prod` avec `farah_admin`, **avant** de déployer l'API (sinon plus personne ne peut se connecter, la table du code de connexion manquant). |
| U5 | Déployer l'API et le front | Raiyan | Build → ACR → `containerapp update`. Vérifier `/api/test`, `/api/health`, puis un parcours complet. |
| U6 | Nettoyer les comptes de la prod | Raiyan + Farah | Remplacer les vraies adresses gmail ou icloud par des `@exemple.test`. Corriger le compte de la prof (adresse en `.fn` au lieu de `.fr`), supprimer ou suspendre les doublons. |
| U7 | Historique fictif pour `patient.demo` | Collaborateur | Quelques jours de saisies, une ordonnance avec horaires, 1 ou 2 rendez-vous, pour que l'espace patient ait du contenu en démo. |
| U8 | Quelques rendez-vous fictifs dans l'agenda du soignant de démo | Collaborateur | L'agenda est vide en ligne. |
| U9 | Révoquer les 2 jetons GitHub exposés | Raiyan | GitHub → Settings → Developer settings → Tokens. |

---

## 4. Collaborateur : parcours patient et soignant

**Fichiers** : `api/src/messages.js`, `api/src/notifications.js`, `api/src/profil.js`, `front/src/pages/patient/*`
(sauf Library, Quiz, Faq), `front/src/pages/caregiver/*`.

| # | Tâche | Pour le | Détail technique |
|---|---|---|---|
| ~~B5~~ fait | **Messagerie** patient ↔ soignant (UC18, UC37) | 11/12 | Nouveau `api/src/messages.js`, monté sur `/api/patient/messages` et `/api/soignant/messages`, sur la table `message` existante. Un patient n'écrit qu'à ses médecins (table `suivre`). Marquer comme lu (`date_lecture`), compteur de non-lus, rafraîchissement toutes les 20 s. Journaliser `envoi_message`. Écrans : `patient/Messages.jsx`, `caregiver/Messagerie.jsx`. Routes : contrat P15 à P17 et S13 à S15, limite de 30 messages par 15 min. |
| ~~B4b~~ fait | Observance dans le dossier soignant | 11/12 | Taux de prises confirmées sur 14 jours, calculé à partir de `prise_medicament`. L'ajouter à `GET /api/soignant/patients/:id`. |
| ~~B6~~ fait | **Notifications** et rappels (UC15-16) | fin déc | Migration `22_notification.sql` (`id_user`, type `rappel`/`alerte`/`rdv`, titre, contenu, `cree_le`, `lu_le`). `GET /api/patient/notifications`, `POST /:id/lu`. Bouton urgence : numéro affiché et action journalisée. |
| ~~B7~~ fait | Profil du patient (UC04) | fin déc | `GET/PUT /api/patient/profil` (téléphone, contact d'urgence, préférences). Le bouton « Enregistrer » de `Profile.jsx` ne fait rien aujourd'hui. |
| B8 | Dossier soignant en 8 onglets | 11/01 | Découper `PatientFile.jsx` : profil, greffe, biologie, mesures, symptômes, traitement, rendez-vous, alertes. Mêmes données qu'aujourd'hui. |

## 5. Raiyan : admin, sécurité, mises en ligne

**Fichiers** : `infra/`, `.github/`, `api/src/auth.js`, `api/src/mfa.js`, `api/src/admin.js`, `api/src/journaux.js`,
`front/src/pages/auth/*`, `front/src/pages/admin/*` (sauf Contents).

| # | Tâche | Pour le | Détail technique |
|---|---|---|---|
| ~~A5/A6~~ fait | Journaux et tableau de bord | 10/12 | Voir U1. |
| A9 | Mises en ligne | à chaque jalon | Voir U3 à U5. Écrire `scripts/deploy.ps1` pour ne plus le faire à la main. |
| A7 | RGPD : consentement et export des données | fin déc | Migration `12_consentement.sql`. Écran au premier login, retrait dans le profil, export JSON des données du patient. |
| A8 | Sécurité Azure | 11/01 | Sauvegardes vérifiées (test de restauration sur une copie), alertes de coûts, page Sécurité de l'admin (AD13 à AD15). |
| — | E-mails en spam | fin déc | Vérifier le domaine d'envoi d'Azure Communication Services (SPF/DKIM) ou utiliser un domaine personnalisé. |

## 6. À attribuer : moteur de risque et contenus (piste C)

À confier à Mohamed ou Shunporina, ou à reprendre à deux après le 10/12.

| # | Tâche | Pour le | Détail |
|---|---|---|---|
| C2 | Le moteur lit PostgreSQL | 11/12 | `backend/backend_anomalies/chargement.py` : `charger_brut_pg(dsn)`. |
| C3 | Service d'analyse | fin déc | FastAPI, `POST /analyse`. Côté Node, `api/src/risque.js` l'appelle après chaque saisie et écrit l'alerte. Aujourd'hui la saisie renvoie `analyse: null`. |
| C4 | Calcul de nuit + rappels | fin déc | Job Azure planifié (accord de Farah, c'est son crédit). |
| C6 | Contenus éducatifs | fin déc | Fiches, 4 quiz, FAQ : écrans `Library`, `Quiz`, `Faq`, `Contents`. Les libellés des 16 symptômes sont aussi à faire valider. |
| C7 | Valider le moteur | 11/01 | Comparer les alertes calculées aux alertes importées. |

---

## 7. Questions à régler avec Farah

- Accord pour mettre à jour la prod et déployer avant le 10/12 (U3 à U5).
- Accès en écriture pour `Raiyzox` sur `farahgnd/docmadi-esipe` (aujourd'hui refusé), ou passage par un fork + PR.
- Quel compte la prof doit utiliser (doublons « MEDCIN PROF » / « PROF PROF »).
- Qui prend la piste C (moteur et contenus).
