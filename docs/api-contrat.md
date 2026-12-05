# Contrat d'API Docmadi

> Version du contrat : **v1 — 04/12/2026**. Toute modification d'une route listée ici se fait
> **d'abord dans ce fichier** (relu par la personne qui code le front et celle qui code l'API),
> puis dans le code.
>
> Propriétaires : **A** = infra / auth / admin · **B** = parcours patient et soignant
> (rendez-vous, saisie, traitement, messagerie, notifications) · **C** = moteur de risque + contenus éducatifs.
>
> Statuts : **existe** (dans `main`) · **PR #10** (farahgnd/docmadi-esipe#10, pas encore fusionnée) · **à faire**.

---

## 1. Conventions communes

| Sujet | Règle |
| --- | --- |
| Base | `https://<hôte>/api/...` ; JSON UTF-8 partout (`Content-Type: application/json`), corps limité à 100 Kio. Seule exception : `GET /api/admin/journaux/export.csv` (`text/csv`). |
| Authentification | En-tête `Authorization: Bearer <token>`. Le jeton (JWT HS256) vient de `POST /api/auth/login` ; il expire après `expiresIn` secondes (15 min par défaut, UC55). Charge utile : `{ sub: "<id_user>", role }`. |
| Rôles | `patient`, `soignant`, `admin` (la base dit `medecin`, l'API dit toujours `soignant`). Chaque espace est cloisonné : `/api/patient/*` → patient, `/api/soignant/*` → soignant, `/api/admin/*` → admin. Un soignant ne voit **que** les patients de la table `suivre` ; un patient ne voit **que** ses données et les soignants qui le suivent ; un admin ne voit **aucune** donnée médicale. |
| Identifiants | Entiers positifs (`1` à `999999999`). Un identifiant mal formé ou appartenant à quelqu'un d'autre renvoie **404** (jamais 403 : on ne révèle pas qu'il existe). |
| Dates | Jour seul : `AAAA-MM-JJ` (ex. `"2026-12-04"`). |
| Horodatages | ISO 8601 avec fuseau, en UTC dans les réponses (ex. `"2026-12-04T08:30:00.000Z"`). En entrée, tout ISO 8601 avec fuseau est accepté. |
| Nommage | Champs JSON en camelCase français (`dateNaissance`, `derniereSaisie`). Chemins en français, en minuscules avec tirets (`rendez-vous`, `tableau-de-bord`). |
| Texte libre | Les espaces de début et de fin sont retirés ; la longueur maximale est indiquée pour chaque champ (au-delà → 400). |
| Création | `201 Created` + l'objet créé. Suppression ou action sans contenu : `204 No Content`. |
| Journalisation | Chaque connexion, accès à un dossier, création, modification, action admin ou export est tracé dans `journal_acces` (UC50). La colonne « Journal » des tableaux donne le `type_action`. |

### Format d'erreur (unique)

```json
{ "error": "Message lisible par l'utilisateur, en français." }
```

Jamais de détail technique (pile, SQL) dans `error`.

| Code | Quand | Message type (existant) |
| --- | --- | --- |
| 400 | Corps invalide, champ manquant ou hors bornes, JSON illisible | `"JSON invalide."`, `"Nom et prénom obligatoires."` |
| 401 | Jeton absent, invalide, expiré ou compte non actif | `"Connexion requise."`, `"Session expirée, reconnectez-vous."` |
| 403 | Rôle incorrect pour l'espace, ou profil métier absent | `"Accès refusé."`, `"Profil soignant introuvable."` |
| 404 | Route inconnue, ou ressource absente / hors périmètre | `"Route inconnue."`, `"Patient introuvable."` |
| 409 | Conflit d'état (doublon, créneau pris, déjà traité) | `"Un compte existe déjà avec cette adresse e-mail."` |
| 429 | Trop de tentatives (limiteur) | `"Trop de tentatives. Réessayez dans 15 minutes."` |
| 500 | Erreur interne | `"Erreur interne."` |
| 503 | Base injoignable (`/health` seulement) ou moteur de risque indisponible quand il est indispensable | — |

Toutes les routes protégées peuvent renvoyer **401** et **403** ; ces deux codes ne sont rappelés
dans les tableaux ci-dessous que s'ils ont un sens particulier.

### Limiteurs (429)

| Limiteur | Routes | Règle |
| --- | --- | --- |
| `limiteConnexion` (existe) | `POST /api/auth/login` | 5 échecs / 15 min par couple (IP, identifiant). Les succès ne comptent pas. En-têtes `RateLimit-*` (draft-7). |
| `limiteActivation` (existe) | `GET /api/auth/invitation/:token`, `POST /api/auth/activer` | 30 requêtes / h par IP. |
| `limiteMotDePasse` (à faire, A) | `forgot-password`, `reset-password`, `verify-code`, `resend-code` | 5 requêtes / 15 min par (IP, e-mail ou jeton) ; `resend-code` : 1 / 60 s. |
| `limiteEnvoi` (fait, B5) | `POST /api/patient/messages`, `POST /api/soignant/messages` | 30 messages / 15 min par utilisateur. |

---

## 2. Vue d'ensemble des routes

| # | Méthode | Chemin | Rôle | Propr. | Statut |
| --- | --- | --- | --- | --- | --- |
| **Technique** | | | | | |
| T1 | GET | `/health`, `/api/health` | public | A | existe |
| T2 | GET | `/test`, `/api/test` | public | A | existe |
| **Authentification** | | | | | |
| AU1 | POST | `/api/auth/login` | public | A | existe |
| AU2 | GET | `/api/auth/me` | connecté | A | existe |
| AU3 | POST | `/api/auth/logout` | connecté | A | existe |
| AU4 | GET | `/api/auth/invitation/:token` | public | A | existe |
| AU5 | POST | `/api/auth/activer` | public | A | existe |
| AU6 | POST | `/api/auth/forgot-password` | public | A | fait |
| AU7 | POST | `/api/auth/reset-password` | public | A | fait |
| AU8 | POST | `/api/auth/verify-code` | public | A | fait |
| AU9 | POST | `/api/auth/resend-code` | public | A | fait |
| **Patient** | | | | | |
| P1 | GET | `/api/patient/tableau-de-bord` | patient | B | fait |
| P2 | GET | `/api/patient/referentiel` | patient | B (liste fournie par C) | fait |
| P3 | POST | `/api/patient/saisies` | patient | B (appel moteur : C) | fait (moteur branché) |
| P4 | GET | `/api/patient/saisies` | patient | B | fait |
| P5 | GET | `/api/patient/mesures` | patient | B | fait |
| P6 | GET | `/api/patient/traitements` | patient | B | fait |
| P7 | POST | `/api/patient/prises/:id` | patient | B | fait |
| P8 | GET | `/api/patient/creneaux` | patient | B | PR #10 |
| P9 | GET | `/api/patient/rendez-vous` | patient | B | PR #10 |
| P10 | POST | `/api/patient/rendez-vous` | patient | B | PR #10 |
| P11 | POST | `/api/patient/rendez-vous/:id/annuler` | patient | B | PR #10 |
| P12 | GET | `/api/patient/notifications` | patient | B | fait |
| P13 | POST | `/api/patient/notifications/:id/lue` | patient | B | fait |
| P14 | POST | `/api/patient/notifications/tout-lire` | patient | B | fait |
| P15 | GET | `/api/patient/messages` | patient | B | fait |
| P16 | GET | `/api/patient/messages/:soignantId` | patient | B | fait |
| P17 | POST | `/api/patient/messages` | patient | B | fait |
| P18 | GET | `/api/patient/profil` | patient | B | fait |
| P19 | PUT | `/api/patient/profil` | patient | B | fait |
| **Soignant** | | | | | |
| S1 | GET | `/api/soignant/patients` | soignant | B | existe |
| S2 | GET | `/api/soignant/patients/:id` | soignant | B | existe (modifiée par PR #10) |
| S3 | GET | `/api/soignant/alertes` | soignant | B | existe |
| S4 | POST | `/api/soignant/alertes/:id/traiter` | soignant | B | existe |
| S5 | POST | `/api/soignant/invitations` | soignant | A | existe |
| S6 | GET | `/api/soignant/invitations` | soignant | A | existe |
| S7 | GET | `/api/soignant/creneaux` | soignant | B | PR #10 |
| S8 | POST | `/api/soignant/creneaux` | soignant | B | PR #10 |
| S9 | DELETE | `/api/soignant/creneaux/:id` | soignant | B | PR #10 |
| S10 | GET | `/api/soignant/rendez-vous` | soignant | B | PR #10 |
| S11 | POST | `/api/soignant/rendez-vous/:id/accepter` | soignant | B | PR #10 |
| S12 | POST | `/api/soignant/rendez-vous/:id/refuser` | soignant | B | PR #10 |
| S13 | GET | `/api/soignant/messages` | soignant | B | fait |
| S14 | GET | `/api/soignant/messages/:patientId` | soignant | B | fait |
| S15 | POST | `/api/soignant/messages` | soignant | B | fait |
| **Éducation** | | | | | |
| E1 | GET | `/api/education/articles` | patient, soignant | C | fait (local) |
| E2 | GET | `/api/education/articles/:id` | patient, soignant | C | fait (local) |
| E3 | GET | `/api/education/quiz` | patient, soignant | C | fait (local) |
| E4 | GET | `/api/education/quiz/:id` | patient, soignant | C | fait (local) |
| E5 | POST | `/api/education/quiz/:id/reponses` | patient | C | fait (local) |
| E6 | GET | `/api/education/quiz/resultats` | patient | C | fait (local) |
| E7 | GET | `/api/education/faq` | patient, soignant | C | fait (local) |
| **Administration** | | | | | |
| AD1 | GET | `/api/admin/utilisateurs` | admin | A | existe |
| AD2 | POST | `/api/admin/utilisateurs` (soignant : `patientIds[]` optionnel) | admin | A | fait |
| AD3 | GET | `/api/admin/medecins` | admin | A | existe |
| AD4 | GET | `/api/admin/utilisateurs/:id` | admin | A | fait |
| AD5 | PUT | `/api/admin/utilisateurs/:id` (soignant : `patientIds[]`, 1 à 5 médecins par patient) | admin | A | fait |
| AD6 | POST | `/api/admin/utilisateurs/:id/suspendre` | admin | A | fait |
| AD7 | POST | `/api/admin/utilisateurs/:id/reactiver` | admin | A | fait |
| AD8 | POST | `/api/admin/utilisateurs/:id/renvoyer-invitation` | admin | A | fait |
| AD9 | POST | `/api/admin/utilisateurs/:id/reinitialiser-mot-de-passe` | admin | A | fait |
| AD10 | GET | `/api/admin/journaux` | admin | A | fait |
| AD11 | GET | `/api/admin/journaux/export.csv` | admin | A | fait |
| AD12 | GET | `/api/admin/stats` | admin | A | fait |
| AD12b | GET | `/api/admin/patients` → `[{id, nom, prenom, nbMedecins}]` | admin | A | fait |
| AD13 | GET | `/api/admin/securite` | admin | A | à faire |
| AD14 | PUT | `/api/admin/securite` | admin | A | à faire |
| AD15 | GET | `/api/admin/securite/etat` | admin | A | à faire |
| AD16 | GET | `/api/admin/roles` | admin | A | à faire |
| AD17 | GET | `/api/admin/contenus` | admin | C | fait (local) |
| AD18 | GET | `/api/admin/contenus/:id` | admin | C | fait (local) |
| AD19 | POST | `/api/admin/contenus` | admin | C | fait (local) |
| AD20 | PUT | `/api/admin/contenus/:id` | admin | C | fait (local) |
| AD21 | POST | `/api/admin/contenus/:id/publier` | admin | C | fait (local) |
| AD22 | POST | `/api/admin/contenus/:id/depublier` | admin | C | fait (local) |
| AD23 | DELETE | `/api/admin/contenus/:id` | admin | C | fait (local) |
| **Interne (non exposé au front)** | | | | | |
| M1 | POST | `<moteur>/analyse` | service API Node | C | fait (local) |
| M2 | GET | `<moteur>/health` | service API Node | C | fait (local) |

---

## 3. Couverture des pages du front

| Page (`front/src/pages/…`) | URL front | Routes |
| --- | --- | --- |
| `auth/Login.jsx` | `/connexion` | AU1, AU8 (si double authentification), AU2 |
| `auth/Register.jsx` | `/inscription/:token` | AU4, AU5 |
| `auth/ForgotPassword.jsx` | `/mot-de-passe-oublie` | AU6 |
| `auth/ResetPassword.jsx` | `/reinitialiser/:token` | AU7, AU8, AU9 |
| `auth/AuthLayout.jsx` | — | aucune (mise en page) |
| `patient/Dashboard.jsx` | `/patient/accueil` | P1 |
| `patient/Entry.jsx` | `/patient/saisie` | P2, P3, P4 |
| `patient/Results.jsx` | `/patient/resultats` | P5 |
| `patient/Treatment.jsx` | `/patient/traitement` | P6, P7 |
| `patient/Agenda.jsx` | `/patient/rendez-vous` | P8, P9, P10, P11 |
| `patient/Notifications.jsx` | `/patient/notifications` | P12, P13, P14 |
| `patient/Messages.jsx` | `/patient/messagerie` | P15, P16, P17 |
| `patient/Library.jsx` | `/patient/bibliotheque` | E1, E2 |
| `patient/Quiz.jsx` | `/patient/quiz` | E3, E4, E5, E6 |
| `patient/Faq.jsx` | `/patient/faq` | E7 |
| `patient/Profile.jsx` | `/patient/profil` | P18, P19 |
| `caregiver/Patients.jsx` | `/soignant/patients` | S1 |
| `caregiver/PatientFile.jsx` | `/soignant/patients/:id` | S2 |
| `caregiver/Alerts.jsx` | `/soignant/alertes` | S3, S4 |
| `caregiver/Messages.jsx` | `/soignant/messagerie` | S13, S14, S15 |
| `caregiver/Agenda.jsx` | `/soignant/agenda` | S7 à S12 |
| `caregiver/Invite.jsx` | `/soignant/inviter` | S5, S6 |
| `admin/AdminDashboard.jsx` | `/admin/tableau-de-bord` | AD12, AD15 |
| `admin/Users.jsx` | `/admin/utilisateurs` | AD1 |
| `admin/UserForm.jsx` | `/admin/utilisateurs/nouveau`, `/admin/utilisateurs/:id` | AD2, AD3, AD4 à AD9 |
| `admin/Roles.jsx` | `/admin/roles` | AD16 |
| `admin/AuditLogs.jsx` | `/admin/journaux` | AD10, AD11 |
| `admin/Contents.jsx` | `/admin/contenus` | AD17 à AD23 |
| `admin/Security.jsx` | `/admin/securite` | AD13, AD14, AD15 |

### Chemins renommés par rapport aux commentaires du front

Plusieurs commentaires `DONNÉES :` / `API :` des pages utilisent un ancien nom. **Le contrat fait foi** ;
le propriétaire de la page met le commentaire à jour quand il branche l'écran.

| Commentaire actuel | Route du contrat | Page |
| --- | --- | --- |
| `POST /api/patient/symptoms` + `POST /api/patient/measures` | `POST /api/patient/saisies` (une seule saisie par jour, symptômes et mesures ensemble) | `patient/Entry.jsx` |
| `GET /api/patient/measures?type=` | `GET /api/patient/mesures?type=` | `patient/Results.jsx` |
| `GET /api/patient/treatments`, `POST /api/patient/treatments/:id/intake` | `GET /api/patient/traitements`, `POST /api/patient/prises/:id` | `patient/Treatment.jsx` |
| `GET/PUT /api/patient/profile` | `GET/PUT /api/patient/profil` | `patient/Profile.jsx` |
| `GET/POST /api/messages` | `GET/POST /api/patient/messages` | `patient/Messages.jsx` |
| `GET /api/faq` | `GET /api/education/faq` | `patient/Faq.jsx` |
| `POST /api/auth/forgot-password { canal: "email" \| "sms", valeur }` | `{ email }` seulement : pas de SMS | `auth/ForgotPassword.jsx`, `admin/Security.jsx` (« Code par e-mail ou SMS ») |
| `POST /api/soignant/rendez-vous { patientId, date, heure, type, lieu }` | créneaux + demandes (PR #10) : S7 à S12 | `caregiver/Agenda.jsx` |
| `GET /api/education/quiz -> … bonneReponse` | la bonne réponse n'est **jamais** envoyée avant la réponse du patient (E4, E5) | `patient/Quiz.jsx` |
| `PUT /api/admin/roles` | lecture seule pour le MVP (voir AD16) | `admin/Roles.jsx` |

---

## 4. Routes techniques

### T1 — `GET /health` et `GET /api/health` · public · A · existe

Vérifie la base (`SELECT 1`). Sert aux sondes d'Azure Container Apps.

- 200 : `{ "status": "ok", "database": "ok" }`
- 503 : `{ "status": "erreur", "database": "injoignable" }` (exception au format d'erreur, gardée pour les sondes)

### T2 — `GET /test` et `GET /api/test` · public · A · existe

- 200 : `{ "message": "API Docmadi en ligne", "version": "0.4.0" }` (`0.5.0` avec la PR #10)

---

## 5. Authentification (`/api/auth`) — propriétaire A

### AU1 — `POST /api/auth/login` · public · existe

| Champ | Type | Contraintes |
| --- | --- | --- |
| `identifiant` | string | obligatoire ; e-mail **ou** nom d'utilisateur ; insensible à la casse |
| `password` | string | obligatoire ; ≤ 200 caractères |

200 :
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "role": "patient",
  "expiresIn": 900,
  "utilisateur": { "id": 12, "email": "patient.demo@exemple.test", "nom": "Martin", "prenom": "Léa" }
}
```
Pour un admin : `nom = "Administrateur"`, `prenom = ""`.

**Double authentification (A3, fait par l'équipe : branche `etape5/double-authentification`,
voir `GUIDE-ETAPE5-DOUBLE-AUTHENTIFICATION.md`)** — pour **tous** les rôles, le mot de passe correct ne donne
**pas** encore la session ; la réponse 200 est
```json
{ "mfa": true, "mfaToken": "eyJ…(JWT d'étape, 5 min)", "email": "so***@exemple.test" }
```
et un code à **5 chiffres** (5 min, 5 essais) est envoyé par e-mail. Le front enchaîne avec
`POST /api/auth/verifier-code { mfaToken, code }` (réponse 200 = celle ci-dessus avec `token`) et
`POST /api/auth/renvoyer-code { mfaToken }` (1 par minute). Le `mfaToken` est refusé comme session (401).
Erreurs de `verifier-code` : 400 format, 401 code faux (« il vous reste N essai(s) »), expiré ou trop d'essais.

| Code | Cas |
| --- | --- |
| 400 | `"Identifiant et mot de passe obligatoires."` |
| 401 | `"Identifiant ou mot de passe incorrect."` — même message si le compte n'existe pas, est inactif ou suspendu (pas d'énumération, temps de réponse constant) |
| 429 | 5 échecs / 15 min pour ce couple IP + identifiant |

Journal : `connexion` (`succes` / `echec`).

### AU2 — `GET /api/auth/me` · connecté · existe

200 :
```json
{ "role": "soignant", "utilisateur": { "id": 3, "email": "soignant.demo@exemple.test", "nom": "Durand", "prenom": "Paul" } }
```
401 si le jeton est invalide **ou** si le compte n'est plus actif (suspendu entre-temps).

### AU3 — `POST /api/auth/logout` · connecté · existe

Pas de corps. **204**. Le front efface le jeton (pas de liste noire côté serveur). Journal : `deconnexion`.

### AU4 — `GET /api/auth/invitation/:token` · public · existe

`:token` : 20 à 100 caractères `[A-Za-z0-9_-]` (lien reçu par e-mail, valable 7 jours, usage unique).

200 : `{ "prenom": "Léa", "nom": "Martin", "email": "lea.martin@exemple.test", "role": "patient" }` (`role` : `patient` | `soignant`)

| Code | Cas |
| --- | --- |
| 404 | `"Ce lien n'est pas valable : il a expiré ou a déjà été utilisé. Demandez un nouveau lien à l'administrateur."` (inconnu, expiré, déjà utilisé, révoqué) |
| 429 | 30 requêtes / h par IP |

### AU5 — `POST /api/auth/activer` · public · existe

| Champ | Type | Contraintes |
| --- | --- | --- |
| `token` | string | jeton du lien d'invitation |
| `password` | string | ≥ 12 et ≤ 200 caractères, au moins 1 majuscule, 1 chiffre, 1 caractère spécial (règle partagée avec AU7) |

200 : `{ "message": "Compte activé. Vous pouvez vous connecter." }` — le compte passe `actif`, l'invitation `acceptee`.

| Code | Cas |
| --- | --- |
| 400 | `"Mot de passe trop faible : 12 caractères minimum, avec une majuscule, un chiffre et un caractère spécial."` |
| 404 | lien invalide (même message qu'AU4) |
| 429 | 30 requêtes / h par IP |

Journal : `activation_compte`.

### AU6 — `POST /api/auth/forgot-password` · public · fait (A2)

| Champ | Type | Contraintes |
| --- | --- | --- |
| `email` | string | obligatoire, format e-mail, ≤ 255 |

Si un compte **actif** a cet e-mail : création d'un jeton de réinitialisation (32 octets aléatoires,
seule son empreinte SHA-256 est stockée, valable 30 min, usage unique) et envoi du lien
`<FRONT_URL>/reinitialiser/<token>` par e-mail. Les jetons précédents de ce compte sont révoqués.

200 (toujours la même réponse, que le compte existe ou non) :
```json
{ "message": "Si un compte correspond à cette adresse, un lien de réinitialisation vient d'être envoyé." }
```

| Code | Cas |
| --- | --- |
| 400 | `"Adresse e-mail invalide."` |
| 429 | limiteur `limiteMotDePasse` |

Journal : `demande_reinitialisation` (avec `id_user` seulement si le compte existe).

### AU7 — `POST /api/auth/reset-password` · public · fait (A2)

Étape 1 de `/reinitialiser/:token` : on choisit le nouveau mot de passe, il n'est **pas encore** appliqué.

| Champ | Type | Contraintes |
| --- | --- | --- |
| `token` | string | jeton du lien (AU6 ou AD9) |
| `password` | string | même règle qu'AU5 |

Effet : le mot de passe haché est mis en attente avec le jeton ; un code à 6 chiffres
(haché en base, valable 10 min, 5 essais) est envoyé par **e-mail** (pas de SMS).

200 :
```json
{ "message": "Un code de vérification vous a été envoyé par e-mail.", "email": "l***@exemple.test", "expiresIn": 600 }
```

| Code | Cas |
| --- | --- |
| 400 | mot de passe trop faible (message d'AU5) |
| 404 | `"Ce lien n'est pas valable : il a expiré ou a déjà été utilisé."` |
| 429 | limiteur `limiteMotDePasse` |

### AU8 — `POST /api/auth/verify-code` · public · fait (A2)

Dernière étape du mot de passe oublié :

| Champ | Type | Contraintes |
| --- | --- | --- |
| `token` | string | jeton de réinitialisation (AU7). La MFA de connexion a ses propres routes (voir AU1). |
| `code` | string | exactement 6 chiffres (`^\d{6}$`) |

200, réinitialisation : le mot de passe en attente est appliqué, le jeton est consommé.
```json
{ "message": "Mot de passe modifié. Vous pouvez vous connecter." }
```

| Code | Cas |
| --- | --- |
| 400 | `"Code incorrect."` (code faux, il reste des essais) ; `"Le code doit contenir 6 chiffres."` |
| 404 | jeton inconnu, expiré, consommé, ou 5 essais ratés (le jeton est alors invalidé) |
| 429 | limiteur `limiteMotDePasse` |

Journal : `reinitialisation_mdp` (`succes` / `echec`).

### AU9 — `POST /api/auth/resend-code` · public · fait (A2)

Bouton « Renvoyer le code » de `ResetPassword.jsx` (et de l'écran de double authentification).

| Champ | Type | Contraintes |
| --- | --- | --- |
| `token` | string | même jeton qu'AU8 |

Nouveau code, l'ancien est invalidé, compteur d'essais remis à zéro. 200 :
`{ "message": "Nouveau code envoyé.", "expiresIn": 600 }`

| Code | Cas |
| --- | --- |
| 404 | jeton invalide |
| 429 | moins de 60 s depuis le dernier envoi, ou 5 renvois atteints |

---

## 6. Espace patient (`/api/patient`) — rôle `patient`

Toutes ces routes trouvent `id_patient` à partir du jeton (`patient.id_user`). 403 `"Profil patient introuvable."`
si le compte n'a pas de fiche patient. Le patient n'envoie **jamais** son propre identifiant.

### P1 — `GET /api/patient/tableau-de-bord` · B · fait (B3)

Page d'accueil (UC07). Une seule requête pour tout l'écran.

200 :
```json
{
  "prenom": "Léa",
  "etatDuJour": {
    "niveau": "a_surveiller",
    "date": "2026-12-04",
    "message": "Certaines valeurs sont à surveiller. Votre équipe a été prévenue."
  },
  "saisieDuJour": false,
  "prochainsRdv": [
    { "id": 41, "date": "2026-12-09T09:00:00.000Z", "lieu": "CHU Montclair, bât. B", "medecin": "Dr Paul Durand", "statut": "prevu" }
  ],
  "alertes": [
    { "id": 7, "date": "2026-12-04T07:12:00.000Z", "niveau": "attention", "message": "Température élevée signalée." }
  ],
  "prisesDuJour": { "prevues": 4, "prises": 2 },
  "messagesNonLus": 1
}
```
- `etatDuJour.niveau` : `ok` | `a_surveiller` | `alerte` | `inconnu` (pas de saisie analysée).
  Correspondance avec le moteur : `faible` → `ok`, `modere` → `a_surveiller`, `eleve` / `critique` → `alerte`,
  `non_calculable` → `inconnu`. Le **score** n'est jamais montré au patient.
- `prochainsRdv` : 3 au plus, statuts `demande` ou `prevu`, à venir.
- `alertes` : alertes non traitées du patient, message reformulé pour le patient (pas de jargon).

Erreurs : seulement 401 / 403.

### P2 — `GET /api/patient/referentiel` · B (contenu fourni par C) · fait (B2, sans moteur)

Listes de la page de saisie : remplace la liste de symptômes codée en dur dans `Entry.jsx`.
Les codes sont ceux du moteur de risque (`backend/backend_anomalies/config.py`, `SYMPTOMES_POIDS`).

200 :
```json
{
  "symptomes": [
    { "code": "fievre", "libelle": "Fièvre" },
    { "code": "fatigue", "libelle": "Fatigue" },
    { "code": "douleur_site_greffon", "libelle": "Douleur au niveau du greffon" },
    { "code": "baisse_diurese", "libelle": "Moins d'urine que d'habitude" }
  ],
  "mesures": [
    { "code": "poids", "libelle": "Poids", "unite": "kg", "min": 20, "max": 300, "pas": 0.1 },
    { "code": "temperature", "libelle": "Température", "unite": "°C", "min": 34, "max": 43, "pas": 0.1 },
    { "code": "pression_systolique", "libelle": "Tension – systolique", "unite": "mmHg", "min": 60, "max": 260, "pas": 1 },
    { "code": "pression_diastolique", "libelle": "Tension – diastolique", "unite": "mmHg", "min": 30, "max": 160, "pas": 1 },
    { "code": "diurese", "libelle": "Diurèse", "unite": "mL/24 h", "min": 0, "max": 10000, "pas": 10 }
  ]
}
```
Codes de symptômes du moteur : `douleur_site_greffon`, `baisse_diurese`, `fievre`, `dyspnee_effort`,
`oedemes_membres_inferieurs`, `brulures_mictionnelles`, `vomissements`, `malaise`, `dialysat_trouble`,
`douleur_site_catheter`, `tremblements`, `diarrhee`, `toux`, `nausees`, `fatigue`, `cephalees`.
Les libellés patients sont à valider par l'équipe médicale (C).

### P3 — `POST /api/patient/saisies` · B (appel au moteur : C) · fait (B2 + C3)

Saisie du jour (UC08 symptômes + UC09 mesures). **Une saisie par patient et par jour** : un second envoi
le même jour **complète ou remplace** les valeurs envoyées (même logique que `analyser_saisie` du moteur).

| Champ | Type | Contraintes |
| --- | --- | --- |
| `date` | string `AAAA-MM-JJ` | facultatif (défaut : aujourd'hui, fuseau Europe/Paris) ; pas dans le futur, pas plus de 7 jours en arrière |
| `symptomes` | objet | facultatif |
| `symptomes.codes` | string[] | codes de P2, sans doublon, 0 à 16 éléments (`[]` = « aucun symptôme ») |
| `symptomes.intensite` | entier | 0 à 10 (curseur « intensité globale ») ; obligatoire si `codes` non vide |
| `symptomes.precisions` | string | ≤ 1000 caractères |
| `mesures` | objet | facultatif ; clés = codes de mesure de P2, valeurs = nombres finis dans `[min, max]` |

Au moins `symptomes` ou une mesure. Si les deux tensions sont données : `pression_systolique > pression_diastolique`.

Exemple :
```json
{
  "date": "2026-12-04",
  "symptomes": { "codes": ["fievre", "fatigue"], "intensite": 6, "precisions": "Depuis hier soir." },
  "mesures": { "poids": 72.4, "temperature": 38.6, "pression_systolique": 135, "pression_diastolique": 85, "diurese": 1400 }
}
```

Effet : écrit dans `symptome` (une ligne par code, même `intensite`, `description` = `precisions`) et `mesure`
(une ligne par mesure, `date_mesure` = maintenant, ou midi du jour si `date` est passée), puis appelle **M1**
avec `{ id_patient, date }`. Si le moteur renvoie une alerte, l'API crée la ligne `alerte`
(`niveau` : `critique` → `critique`, `eleve` / `modere` → `attention`) et la notification correspondante.
Si le moteur ne répond pas en 5 s, la saisie est **quand même enregistrée** et `analyse` vaut `null`
(le moteur sera rejoué plus tard).

201 :
```json
{
  "date": "2026-12-04",
  "enregistre": { "symptomes": 2, "mesures": 5 },
  "analyse": {
    "niveau": "alerte",
    "message": "Certaines valeurs sont inhabituelles. Votre équipe soignante a été prévenue.",
    "conseil": "En cas de symptôme grave, appelez le 15."
  }
}
```

| Code | Cas |
| --- | --- |
| 400 | `"Renseignez au moins un symptôme ou une mesure."`, `"Symptôme inconnu : <code>."`, `"Poids : valeur entre 20 et 300 kg."`, `"Date invalide."`, `"La tension systolique doit être supérieure à la diastolique."` |

Journal : `saisie_patient`.

### P4 — `GET /api/patient/saisies` · B · fait (B2, sans moteur)

Pré-remplit le formulaire si le patient a déjà saisi aujourd'hui, et donne l'historique court.

Paramètres : `du`, `au` (`AAAA-MM-JJ`, facultatifs ; défaut : 14 derniers jours ; écart ≤ 366 jours).

200 :
```json
[
  {
    "date": "2026-12-04",
    "symptomes": { "codes": ["fievre", "fatigue"], "intensite": 6, "precisions": "Depuis hier soir." },
    "mesures": { "poids": 72.4, "temperature": 38.6 },
    "niveau": "alerte"
  }
]
```
Ordre : date décroissante. 400 si `du`/`au` invalides ou `du > au`.

### P5 — `GET /api/patient/mesures` · B · fait (B3)

Graphiques de `Results.jsx` (UC11).

| Paramètre | Contraintes |
| --- | --- |
| `type` | obligatoire : `poids` \| `tension` \| `temperature` \| `diurese` |
| `du`, `au` | `AAAA-MM-JJ`, facultatifs ; défaut : 90 derniers jours ; écart ≤ 366 jours |

200 (`tension` regroupe `pression_systolique` et `pression_diastolique` dans le même point) :
```json
{
  "type": "tension",
  "unite": "mmHg",
  "points": [
    { "date": "2026-12-03T08:10:00.000Z", "systolique": 128, "diastolique": 82 },
    { "date": "2026-12-04T08:05:00.000Z", "systolique": 135, "diastolique": 85 }
  ]
}
```
Pour les autres types : `"points": [{ "date": "…", "valeur": 72.4 }]`. Ordre chronologique, 500 points au plus.

| Code | Cas |
| --- | --- |
| 400 | `"Type de mesure invalide."`, dates invalides |

### P6 — `GET /api/patient/traitements` · B · fait (B4)

Traitement en cours (UC12) et prises du jour (UC13). Source : `prescription` + `contenir` + `medicament` ;
les prises du jour (`prise_medicament`, voir § 10) sont créées à la première lecture de la journée à partir
de `contenir.horaires`.

200 :
```json
[
  {
    "medicamentId": 5,
    "nom": "Tacrolimus 1 mg",
    "substanceActive": "tacrolimus",
    "posologie": "2 gélules",
    "frequence": "matin et soir",
    "prescripteur": "Dr Paul Durand",
    "datePrescription": "2026-11-20",
    "prisesDuJour": [
      { "id": 901, "heurePrevue": "2026-12-04T07:00:00.000Z", "prise": true, "priseLe": "2026-12-04T07:12:00.000Z" },
      { "id": 902, "heurePrevue": "2026-12-04T19:00:00.000Z", "prise": false, "priseLe": null }
    ]
  }
]
```
Erreurs : seulement 401 / 403.

### P7 — `POST /api/patient/prises/:id` · B · fait (B4)

Bouton « J'ai pris ». `:id` = identifiant d'une prise de P6.

| Champ | Type | Contraintes |
| --- | --- | --- |
| `prise` | boolean | facultatif, défaut `true` ; `false` annule une confirmation faite par erreur le même jour |

200 : `{ "id": 902, "prise": true, "priseLe": "2026-12-04T19:03:00.000Z" }`

| Code | Cas |
| --- | --- |
| 400 | `"La prise ne peut pas être confirmée plus de 2 h avant l'heure prévue."` |
| 404 | `"Prise introuvable."` (autre patient, autre jour que J ou J-1) |

Journal : `prise_medicament`.

### P8 — `GET /api/patient/creneaux` · B · PR #10

Créneaux **libres** et à venir des soignants qui suivent ce patient (300 au plus, ordre chronologique).

200 :
```json
[
  { "id": 18, "debut": "2026-12-09T09:00:00.000Z", "dureeMin": 30, "lieu": "CHU Montclair, bât. B",
    "medecinId": 2, "medecin": "Dr Paul Durand", "specialite": "Néphrologie" }
]
```

### P9 — `GET /api/patient/rendez-vous` · B · PR #10

Tous les rendez-vous du patient : à venir (ordre chronologique) puis passés (du plus récent). 300 au plus.

200 :
```json
[
  { "id": 41, "date": "2026-12-09T09:00:00.000Z", "dureeMin": 30, "lieu": "CHU Montclair, bât. B",
    "motif": "Bilan mensuel", "statut": "demande", "medecin": "Dr Paul Durand" }
]
```
`statut` : `demande` | `prevu` | `refuse` | `honore` | `annule` | `manque`. `dureeMin` et `lieu` peuvent être `null`
(anciens rendez-vous sans créneau).

### P10 — `POST /api/patient/rendez-vous` · B · PR #10

| Champ | Type | Contraintes |
| --- | --- | --- |
| `creneauId` | entier | obligatoire ; créneau libre, futur, d'un soignant qui suit ce patient |
| `motif` | string | facultatif, ≤ 255 |

201 : `{ "id": 41, "statut": "demande" }`

| Code | Cas |
| --- | --- |
| 400 | `"Choisissez un créneau."` |
| 409 | `"Ce créneau n'est plus disponible."` (pris, passé, ou soignant qui ne suit pas ce patient ; index unique en cas de clic simultané) |

Journal : `demande_rdv`.

### P11 — `POST /api/patient/rendez-vous/:id/annuler` · B · PR #10

Pas de corps. Annule une demande ou un rendez-vous prévu **à venir**. Le créneau redevient libre.

200 : `{ "id": 41, "statut": "annule" }`

| Code | Cas |
| --- | --- |
| 404 | `"Rendez-vous introuvable ou déjà passé."` |

Journal : `annulation_rdv`.

### P12 — `GET /api/patient/notifications` · B · fait (B6)

Rappels (UC15 : prises, rendez-vous, prises de sang) et alertes (UC16 : valeur anormale). Table `notification` (§ 10).

Paramètres : `nonLues=true` (facultatif).

200 (ordre : date décroissante, 100 au plus) :
```json
[
  { "id": 77, "type": "alerte", "titre": "Température élevée", "texte": "Votre équipe soignante a été prévenue.",
    "date": "2026-12-04T07:12:00.000Z", "lu": false, "lien": "/patient/accueil" },
  { "id": 76, "type": "rappel", "titre": "Rendez-vous demain à 10 h", "texte": "CHU Montclair, bât. B",
    "date": "2026-12-03T18:00:00.000Z", "lu": true, "lien": "/patient/rendez-vous" }
]
```
`type` : `rappel` | `alerte`. `lien` : chemin du front, facultatif.

En attendant le calcul de nuit (C4), les rappels sont créés à l'ouverture de l'accueil ou des notifications, une seule fois chacun (colonne `cle` unique) : alertes ouvertes des 7 derniers jours, rendez-vous confirmé dans les 36 h, prise non confirmée 1 h après l'heure prévue, saisie du jour manquante après 18 h. `POST /api/patient/urgence` (204) journalise l'appui sur « Appeler le 15 » (`appel_urgence`).

### P13 — `POST /api/patient/notifications/:id/lue` · B · fait (B6)

Pas de corps. 200 : `{ "id": 77, "lu": true }`. 404 `"Notification introuvable."`.

### P14 — `POST /api/patient/notifications/tout-lire` · B · fait (B6)

Pas de corps. 200 : `{ "marquees": 3 }`.

### P15 — `GET /api/patient/messages` · B · fait (B5)

Liste des conversations (UC18) : une par soignant qui suit le patient, même sans message.

200 :
```json
[
  { "soignantId": 2, "soignant": "Dr Paul Durand", "specialite": "Néphrologie",
    "dernierMessage": { "extrait": "Merci, je regarde vos résultats.", "date": "2026-12-03T16:40:00.000Z", "deMoi": false },
    "nonLus": 1 }
]
```
Ordre : conversations avec non lus d'abord, puis par date du dernier message décroissante.

### P16 — `GET /api/patient/messages/:soignantId` · B · fait (B5)

Fil avec un soignant. **Marque comme lus** les messages reçus de ce soignant (`date_lecture = now()`).

Paramètres : `avant` (horodatage ISO, facultatif) pour charger les plus anciens ; 50 messages par page.

200 :
```json
{
  "soignant": { "id": 2, "nom": "Dr Paul Durand" },
  "messages": [
    { "id": 301, "deMoi": true, "contenu": "Bonjour, j'ai de la fièvre depuis hier.", "date": "2026-12-03T15:02:00.000Z", "lu": true },
    { "id": 305, "deMoi": false, "contenu": "Merci, je regarde vos résultats.", "date": "2026-12-03T16:40:00.000Z", "lu": true }
  ],
  "plusAnciens": false
}
```
`messages` en ordre chronologique. 404 `"Conversation introuvable."` si ce soignant ne suit pas le patient.

### P17 — `POST /api/patient/messages` · B · fait (B5)

| Champ | Type | Contraintes |
| --- | --- | --- |
| `soignantId` | entier | obligatoire ; `id_medecin` d'un soignant qui suit ce patient |
| `contenu` | string | obligatoire, 1 à 2000 caractères |

201 : `{ "id": 306, "deMoi": true, "contenu": "…", "date": "2026-12-04T08:15:00.000Z", "lu": false }`

| Code | Cas |
| --- | --- |
| 400 | `"Message vide."`, `"Message trop long (2000 caractères maximum)."` |
| 404 | `"Conversation introuvable."` |
| 429 | limiteur `limiteEnvoi` |

La messagerie n'est **pas** un canal d'urgence : le front rappelle le 15 au-dessus du champ.

### P18 — `GET /api/patient/profil` · B · fait (B7)

Page « Mon profil » (UC04).

200 :
```json
{
  "identite": { "nom": "Martin", "prenom": "Léa", "dateNaissance": "1988-04-12", "email": "lea.martin@exemple.test", "telephone": "0600000000" },
  "greffe": { "organe": "rein", "dateGreffe": "2025-06-02", "centre": "CHU Montclair" },
  "statutParcours": "greffe",
  "contactConfiance": { "nom": "Marc Martin", "telephone": "0611111111" },
  "soignants": [ { "id": 2, "nom": "Dr Paul Durand", "specialite": "Néphrologie" } ]
}
```
`greffe` vaut `null` pour un patient en liste d'attente. `organe` vaut toujours `"rein"` (Docmadi = greffe rénale).

### P19 — `PUT /api/patient/profil` · B · fait (B7)

Le patient ne modifie que ses **coordonnées**. Nom, prénom, date de naissance et e-mail sont modifiés par
l'admin (AD5) ; les données de greffe par l'équipe soignante. Le front affiche ces champs en lecture seule.

| Champ | Type | Contraintes |
| --- | --- | --- |
| `telephone` | string \| null | ≤ 20, chiffres, espaces, `+` |
| `contactConfiance` | objet \| null | `null` = supprimer |
| `contactConfiance.nom` | string | 1 à 150 |
| `contactConfiance.telephone` | string | ≤ 20, même format |

Champs absents = inchangés. 200 : le profil complet (même forme que P18).

| Code | Cas |
| --- | --- |
| 400 | `"Numéro de téléphone invalide."`, `"Champ non modifiable : <champ>."` |

Journal : `modification_profil`.

---

## 7. Espace soignant (`/api/soignant`) — rôle `soignant`

Toutes ces routes trouvent `id_medecin` à partir du jeton. 403 `"Profil soignant introuvable."` sinon.

### S1 — `GET /api/soignant/patients` · B · existe

Patients suivis, triés par priorité (`haute` → `basse`), puis nom, prénom.

200 :
```json
[
  { "id": 1094, "nom": "Martin", "prenom": "Léa", "statut": "greffe", "priorite": "haute", "alertes": 2, "derniereSaisie": "2026-12-04" }
]
```
`priorite` : `haute` (au moins une alerte critique ouverte) | `moyenne` (alerte ouverte) | `basse`.
`statut` : `liste_attente` | `greffe` | `null`. `derniereSaisie` : date la plus récente parmi consultation,
symptôme, mesure, ou `null`.

### S2 — `GET /api/soignant/patients/:id` · B · existe (modifiée par PR #10)

Dossier complet. Avec la PR #10, `prochainRdv` ne compte que les rendez-vous `prevu`.

200 :
```json
{
  "profil": { "id": 1094, "nom": "Martin", "prenom": "Léa", "dateNaissance": "1988-04-12", "age": 38,
              "groupeSanguin": "A+", "sexe": "F", "tailleCm": 168, "statut": "greffe", "centre": "CHU Montclair",
              "cause": "Polykystose", "antecedents": "…", "allergies": null },
  "greffe": { "date_greffe": "2025-06-02", "type_donneur": "decede", "compatibilite_abo": "identique", "mismatches_hla": 2 },
  "dialyse": { "type_dialyse": "hemodialyse", "date_debut": "2022-01-10", "frequence_par_semaine": 3 },
  "derniereConsultation": { "date_consultation": "2026-11-20", "phase_parcours": "post_greffe_intermediaire",
                            "etat_general": "bon", "observance_pct": 92, "nb_oublis_14j": 1,
                            "hospitalisation_recente": false, "infection_signalee": null,
                            "episode_rejet": "aucun", "complication": null },
  "biologie": [ { "type_analyse": "creatinine", "valeur": 132, "unite": "umol/L", "date_prelevement": "2026-11-20" } ],
  "evolutionCreatinine": [ { "date": "2026-10-20", "valeur": 128 }, { "date": "2026-11-20", "valeur": 132 } ],
  "mesures": [ { "type_mesure": "poids", "valeur": 72.4, "unite": "kg", "date_mesure": "2026-12-04T08:05:00.000Z" } ],
  "symptomes": [ { "nom_symptome": "fievre", "intensite": 6, "date_apparition": "2026-12-04" } ],
  "traitement": [ { "nom": "Tacrolimus 1 mg", "substance_active": "tacrolimus", "posologie": "2 gélules",
                    "frequence": "matin et soir", "duree": "au long cours", "date_prescription": "2026-11-20" } ],
  "alertesOuvertes": 2,
  "prochainRdv": { "date_heure": "2026-12-09T09:00:00.000Z", "motif": "Bilan mensuel", "statut": "prevu" }
}
```
Note : les sous-objets `greffe`, `dialyse`, `derniereConsultation`, `biologie`, `mesures`, `symptomes`,
`traitement`, `prochainRdv` gardent pour l'instant les noms de colonnes SQL (snake_case). Ne pas les renommer
sans mettre à jour `PatientFile.jsx` dans la même PR.

| Code | Cas |
| --- | --- |
| 404 | `"Patient introuvable."` (id invalide ou patient non suivi : même réponse) |

Journal : `consultation_dossier`.

### S3 — `GET /api/soignant/alertes` · B · existe

Alertes des patients suivis : non traitées d'abord, puis `critique` → `attention` → `info`, puis date décroissante. 300 au plus.

200 :
```json
[
  { "id": 7, "patientId": 1094, "patient": "Léa Martin", "type": "temperature",
    "valeur": "Température 38,6 °C inhabituelle", "date": "2026-12-04T07:12:00.000Z",
    "priorite": "critique", "traitee": false }
]
```
`priorite` : `info` | `attention` | `critique`. Les alertes créées après P3 apparaissent ici.

### S4 — `POST /api/soignant/alertes/:id/traiter` · B · existe

Pas de corps. 200 : `{ "id": 7, "traitee": true }`. 404 `"Alerte introuvable ou déjà traitée."`.
Journal : `traitement_alerte`.

### S5 — `POST /api/soignant/invitations` · A · existe

Invite un patient (UC31) : compte inactif, rattaché à ce soignant, lien d'activation par e-mail.

| Champ | Type | Contraintes |
| --- | --- | --- |
| `prenom`, `nom` | string | obligatoires, 1 à 100 |
| `email` | string | obligatoire, format e-mail, ≤ 255, unique |
| `dateNaissance` | string `AAAA-MM-JJ` | facultatif, entre 1900-01-02 et aujourd'hui |
| `telephone` | string | facultatif, ≤ 20 |

201 :
```json
{ "id": 58, "email": "lea.martin@exemple.test", "emailEnvoye": true, "lien": "https://<front>/inscription/<token>" }
```
`lien` est renvoyé en secours (e-mail en spam) ; le front l'affiche avec un bouton « Copier ».

| Code | Cas |
| --- | --- |
| 400 | `"Nom et prénom obligatoires."`, `"Adresse e-mail invalide."`, `"Date de naissance invalide."` |
| 409 | `"Un compte existe déjà avec cette adresse e-mail."` |

Journal : `creation_compte_patient`.

### S6 — `GET /api/soignant/invitations` · A · existe

Les 20 dernières invitations envoyées par ce soignant.

200 :
```json
[ { "id": 12, "email": "lea.martin@exemple.test", "patient": "Léa Martin", "envoi": "2026-12-01T10:00:00.000Z", "statut": "envoyee" } ]
```
`statut` : `envoyee` | `acceptee` | `expiree` | `revoquee`.

### S7 — `GET /api/soignant/creneaux` · B · PR #10

Créneaux à venir de ce soignant, avec le rendez-vous actif qui les occupe (300 au plus).

200 :
```json
[
  { "id": 18, "debut": "2026-12-09T09:00:00.000Z", "dureeMin": 30, "lieu": "CHU Montclair, bât. B",
    "rdv": { "id": 41, "statut": "demande", "motif": "Bilan mensuel", "patientId": 1094, "patient": "Léa Martin" } },
  { "id": 19, "debut": "2026-12-09T09:30:00.000Z", "dureeMin": 30, "lieu": null, "rdv": null }
]
```

### S8 — `POST /api/soignant/creneaux` · B · PR #10

| Champ | Type | Contraintes |
| --- | --- | --- |
| `debut` | string ISO 8601 | obligatoire, dans le futur |
| `dureeMin` | entier | facultatif (défaut 30), 5 à 240 |
| `lieu` | string | facultatif, ≤ 150 |

201 : `{ "id": 19, "debut": "2026-12-09T09:30:00.000Z", "dureeMin": 30, "lieu": null, "rdv": null }`

| Code | Cas |
| --- | --- |
| 400 | `"Date et heure obligatoires."`, `"Le créneau doit être dans le futur."`, `"Durée invalide (entre 5 et 240 minutes)."` |
| 409 | `"Ce créneau chevauche un créneau existant."` |

### S9 — `DELETE /api/soignant/creneaux/:id` · B · PR #10

**204**. 409 `"Créneau introuvable, ou déjà demandé par un patient."` (la PR renvoie aussi 409 pour un id
inconnu ; 404 pour un id mal formé).

### S10 — `GET /api/soignant/rendez-vous` · B · PR #10

Demandes en attente et rendez-vous prévus, à venir (300 au plus, ordre chronologique).

200 :
```json
[
  { "id": 41, "date": "2026-12-09T09:00:00.000Z", "dureeMin": 30, "lieu": "CHU Montclair, bât. B",
    "motif": "Bilan mensuel", "statut": "demande", "patientId": 1094, "patient": "Léa Martin" }
]
```

### S11 / S12 — `POST /api/soignant/rendez-vous/:id/accepter` et `/refuser` · B · PR #10

Pas de corps. Seulement sur une demande (`statut = demande`) adressée à ce soignant.

200 : `{ "id": 41, "statut": "prevu" }` (accepter) ou `{ "id": 41, "statut": "refuse" }` (refuser : le créneau redevient libre).

| Code | Cas |
| --- | --- |
| 404 | `"Demande introuvable ou déjà traitée."` ; `"Rendez-vous introuvable."` (id ou décision invalide) |

Journal : `acceptation_rdv` / `refus_rdv`. Une notification patient (P12) est créée à chaque décision (fait, B6).

### S13 — `GET /api/soignant/messages` · B · fait (B5)

Conversations avec les patients suivis **qui ont au moins un message** (UC37). Non lues d'abord, puis date du dernier message décroissante.

Paramètres : `q` (facultatif, ≤ 100) : filtre sur le nom ou le prénom du patient.

200 :
```json
[
  { "patientId": 1094, "patient": "Léa Martin",
    "dernierMessage": { "extrait": "Bonjour, j'ai de la fièvre depuis hier.", "date": "2026-12-03T15:02:00.000Z", "deMoi": false },
    "nonLus": 1 }
]
```

### S14 — `GET /api/soignant/messages/:patientId` · B · fait (B5)

Même forme que P16 (`"patient": { "id": 1094, "nom": "Léa Martin" }` à la place de `soignant`), même pagination
(`avant`). Marque comme lus les messages reçus de ce patient.
404 `"Conversation introuvable."` si le patient n'est pas suivi.

### S15 — `POST /api/soignant/messages` · B · fait (B5)

| Champ | Type | Contraintes |
| --- | --- | --- |
| `patientId` | entier | obligatoire, patient suivi |
| `contenu` | string | 1 à 2000 caractères |

201 : même forme que P17. Erreurs : 400 (vide, trop long), 404 (patient non suivi), 429 (`limiteEnvoi`).
**Effet de bord** : crée une notification `rappel` « Nouveau message de Dr … » pour le patient (fait, B6 : une seule notification non lue par médecin).

---

## 8. Contenus éducatifs (`/api/education`) — propriétaire C

Lecture seule, rôles `patient` et `soignant`. Seuls les contenus **publiés** sont visibles.

### E1 — `GET /api/education/articles`

Paramètres : `q` (recherche dans titre et résumé, ≤ 100), `categorie` (facultatif).

200 :
```json
[
  { "id": 3, "titre": "Comprendre les immunosuppresseurs", "categorie": "traitement",
    "resume": "Pourquoi ces médicaments sont indispensables après la greffe.", "publieLe": "2026-11-15" }
]
```
`categorie` : `traitement` | `alimentation` | `activite` | `symptomes` | `vie_quotidienne` (liste à valider par C).

### E2 — `GET /api/education/articles/:id`

200 : l'objet E1 + `"contenu": "…"` (Markdown simple : titres, listes, gras ; pas de HTML). 404 `"Article introuvable."`.
Pour un patient, enregistre la lecture dans `diffuser` (`date_consultation`).

### E3 — `GET /api/education/quiz`

200 :
```json
[ { "id": 9, "titre": "Mon traitement au quotidien", "nbQuestions": 5, "dernierScore": { "score": 4, "sur": 5, "date": "2026-11-30T18:00:00.000Z" } } ]
```
`dernierScore` vaut `null` si jamais fait (toujours `null` pour un soignant).

### E4 — `GET /api/education/quiz/:id`

200 (**sans** la bonne réponse) :
```json
{ "id": 9, "titre": "Mon traitement au quotidien",
  "questions": [ { "id": 1, "enonce": "Que faire si j'oublie une prise ?", "choix": ["La doubler", "Appeler mon équipe", "Rien"] } ] }
```
404 `"Quiz introuvable."`.

### E5 — `POST /api/education/quiz/:id/reponses` · patient

| Champ | Type | Contraintes |
| --- | --- | --- |
| `reponses` | objet[] | une entrée par question du quiz |
| `reponses[].questionId` | entier | question du quiz |
| `reponses[].choix` | entier | index (à partir de 0) dans `choix` |

201 :
```json
{ "score": 4, "sur": 5,
  "correction": [ { "questionId": 1, "bonneReponse": 1, "correct": true, "explication": "Ne doublez jamais une dose." } ] }
```
400 `"Répondez à toutes les questions."` ; 404 quiz introuvable.

### E6 — `GET /api/education/quiz/resultats` · patient

200 : `[ { "quizId": 9, "titre": "Mon traitement au quotidien", "score": 4, "sur": 5, "date": "2026-11-30T18:00:00.000Z" } ]`
(date décroissante, 50 au plus).

### E7 — `GET /api/education/faq`

200 : `[ { "id": 1, "question": "Que faire si j'oublie une prise de médicament ?", "reponse": "…", "ordre": 1 } ]` (trié par `ordre`).

---

## 9. Administration (`/api/admin`) — rôle `admin`

Toutes ces routes trouvent `id_admin` à partir du jeton ; 403 `"Profil administrateur introuvable."` sinon.
**Moindre privilège** : aucune route admin ne renvoie de donnée médicale (dossier, mesures, symptômes, messages).

### AD1 — `GET /api/admin/utilisateurs` · A · existe

200 (création décroissante) :
```json
[
  { "id": 58, "nom": "Martin", "prenom": "Léa", "email": "lea.martin@exemple.test", "role": "patient",
    "service": null, "statut": "invite", "creation": "2026-12-01T10:00:00.000Z", "derniereConnexion": null }
]
```
`statut` : `actif` | `invite` (inactif avec invitation envoyée) | `suspendu` | `inactif`.
`service` = spécialité du soignant, `null` sinon. Filtres et recherche faits côté front.

### AD2 — `POST /api/admin/utilisateurs` · A · existe

| Champ | Type | Contraintes |
| --- | --- | --- |
| `role` | string | `soignant` (ou `medecin`) \| `patient` ; la création d'admin n'est pas prévue |
| `prenom`, `nom` | string | 1 à 100 |
| `email` | string | format e-mail, ≤ 255, unique |
| `telephone` | string | facultatif, ≤ 20 |
| `rpps` | string | soignant, facultatif : exactement 11 chiffres, unique |
| `specialite` | string | soignant, facultatif, ≤ 100 |
| `dateNaissance` | string `AAAA-MM-JJ` | patient, facultatif |
| `idMedecin` | entier | patient, **obligatoire** (AD3) |

201 : `{ "id": 58, "email": "…", "emailEnvoye": true, "lien": "https://<front>/inscription/<token>" }`

| Code | Cas |
| --- | --- |
| 400 | `"Rôle invalide : soignant ou patient."`, `"Le numéro RPPS doit contenir 11 chiffres."`, `"Choisissez le médecin qui suivra ce patient."` … |
| 409 | `"Un compte existe déjà avec cette adresse e-mail."`, `"Un compte existe déjà avec ces informations (e-mail ou RPPS)."` |

Journal : `creation_compte_medecin` / `creation_compte_patient`.

### AD3 — `GET /api/admin/medecins` · A · existe

200 : `[ { "id": 2, "nom": "Durand", "prenom": "Paul", "specialite": "Néphrologie" } ]` (comptes actifs ou invités, triés par nom).

### AD4 — `GET /api/admin/utilisateurs/:id` · A · fait (A4)

200 :
```json
{
  "id": 58, "role": "patient", "nom": "Martin", "prenom": "Léa", "email": "lea.martin@exemple.test",
  "telephone": "0600000000", "statut": "invite", "creation": "2026-12-01T10:00:00.000Z", "derniereConnexion": null,
  "invitation": { "statut": "envoyee", "envoi": "2026-12-01T10:00:00.000Z", "expiration": "2026-12-08T10:00:00.000Z" },
  "patient": { "dateNaissance": "1988-04-12", "medecins": [ { "id": 2, "nom": "Durand", "prenom": "Paul" } ] },
  "soignant": null
}
```
Soignant : `"soignant": { "rpps": "10000000001", "specialite": "Néphrologie", "nbPatients": 14 }`, `"patient": null`.
Admin : les deux à `null`. 404 `"Utilisateur introuvable."`.

### AD5 — `PUT /api/admin/utilisateurs/:id` · A · fait (A4)

Champs absents = inchangés. Le **rôle** ne se modifie pas (créer un autre compte).

| Champ | Type | Contraintes |
| --- | --- | --- |
| `prenom`, `nom` | string | 1 à 100 |
| `email` | string | format e-mail, unique ; seulement si le compte est `invite` ou `inactif` (sinon 409) |
| `telephone` | string \| null | ≤ 20 |
| `rpps`, `specialite` | string \| null | soignant ; mêmes règles qu'AD2 |
| `dateNaissance` | string \| null | patient |
| `medecinIds` | entier[] | patient ; 1 à 5 soignants existants (remplace les lignes de `suivre`) |

200 : l'objet complet (forme d'AD4).

| Code | Cas |
| --- | --- |
| 400 | mêmes messages qu'AD2 ; `"Champ non modifiable pour ce rôle : <champ>."` |
| 404 | utilisateur introuvable |
| 409 | e-mail ou RPPS déjà utilisé ; `"L'e-mail d'un compte activé ne peut pas être modifié."` |

Journal : `modification_compte`.

### AD6 — `POST /api/admin/utilisateurs/:id/suspendre` · A · fait (A4)

| Champ | Type | Contraintes |
| --- | --- | --- |
| `motif` | string | facultatif, ≤ 255 (enregistré dans le journal) |

`statut_compte = suspendu`, invitations en cours révoquées. Le compte ne peut plus se connecter (AU1) ;
ses jetons en cours sont refusés (voir § 11, `exigerConnexion`).
200 : `{ "id": 58, "statut": "suspendu" }`

| Code | Cas |
| --- | --- |
| 404 | utilisateur introuvable |
| 409 | `"Ce compte est déjà suspendu."`, `"Vous ne pouvez pas suspendre votre propre compte."` |

Journal : `suspension_compte`.

### AD7 — `POST /api/admin/utilisateurs/:id/reactiver` · A · fait (A4)

Pas de corps. `suspendu` → `actif` (ou `inactif` si le compte n'a jamais été activé).
200 : `{ "id": 58, "statut": "actif" }`. 404 ; 409 `"Ce compte n'est pas suspendu."`. Journal : `reactivation_compte`.

### AD8 — `POST /api/admin/utilisateurs/:id/renvoyer-invitation` · A · fait (A4)

Pas de corps. Remplace le jeton de l'invitation (une seule par compte : `id_user_active` est UNIQUE) : l'ancien lien ne marche plus, le nouveau vaut 7 jours, nouvel e-mail.

201 : `{ "id": 58, "email": "lea.martin@exemple.test", "emailEnvoye": true, "lien": "https://<front>/inscription/<token>" }`

| Code | Cas |
| --- | --- |
| 404 | utilisateur introuvable |
| 409 | `"Ce compte est déjà activé."`, `"Ce compte est suspendu."` |

Journal : `renvoi_invitation`.

### AD9 — `POST /api/admin/utilisateurs/:id/reinitialiser-mot-de-passe` · A · fait (A4)

Bouton « Réinitialiser le mot de passe » de `UserForm.jsx`. Pas de corps. L'admin ne voit ni ne choisit
le mot de passe : un lien de réinitialisation (même mécanisme qu'AU6, puis AU7 / AU8) est envoyé à l'utilisateur.

200 : `{ "id": 12, "emailEnvoye": true }`

| Code | Cas |
| --- | --- |
| 404 | utilisateur introuvable |
| 409 | `"Ce compte n'est pas actif."` (utiliser AD8 pour un compte invité) |

Journal : `reinitialisation_mdp_admin`.

### AD10 — `GET /api/admin/journaux` · A · fait (A5/A6)

Journal des accès (UC50).

| Paramètre | Contraintes |
| --- | --- |
| `du`, `au` | `AAAA-MM-JJ`, facultatifs (défaut : 7 derniers jours ; écart ≤ 366 jours) |
| `type` | facultatif : `connexion` \| `echec_connexion` \| `consultation_dossier` \| `modification` \| `export` |
| `q` | facultatif, ≤ 100 : nom, e-mail ou adresse IP |
| `page` | entier ≥ 1 (défaut 1) |
| `parPage` | entier 10 à 200 (défaut 50) |

Correspondance de `type` : `connexion` = `type_action = connexion` et `statut = succes` ; `echec_connexion` =
`connexion` + `echec` ; `consultation_dossier` ; `export` = `export_journaux` ; `modification` = tout autre `type_action`.

200 :
```json
{
  "total": 1284, "page": 1, "parPage": 50,
  "elements": [
    { "id": 99812, "date": "2026-12-04T08:05:12.000Z", "utilisateur": "Paul Durand", "email": "soignant.demo@exemple.test",
      "role": "soignant", "action": "consultation_dossier", "statut": "succes", "cible": "/api/soignant/patients/1094", "ip": "203.0.113.7" }
  ]
}
```
`utilisateur`, `email` et `role` valent `null` pour un échec de connexion sur un identifiant inconnu.
400 si un paramètre est invalide.

### AD11 — `GET /api/admin/journaux/export.csv` · A · fait (A5/A6)

Mêmes filtres qu'AD10 (sans `page` / `parPage`), 50 000 lignes au plus.

200 : `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="journaux-2026-12-04.csv"`.
Séparateur `;`, BOM UTF-8 (ouverture correcte dans Excel), colonnes :
`date;utilisateur;email;role;action;statut;cible;ip`.
Les erreurs restent en JSON (400 paramètres, 401, 403). Le front appelle cette route avec `fetch` + en-tête
`Authorization` puis crée le fichier (pas de lien direct, le jeton n'est jamais mis dans l'URL).

Journal : `export_journaux`.

### AD12 — `GET /api/admin/stats` · A · fait (A5/A6)

Tableau de bord admin (UC49). Uniquement des **compteurs agrégés**.

200 :
```json
{
  "patients": 120, "soignants": 9, "actifs7j": 87, "saisies7j": 412,
  "alertesOuvertes": 14, "invitationsEnAttente": 6,
  "connexionsParJour": [ { "date": "2026-11-05", "connexions": 41 } ],
  "saisiesParJour": [ { "date": "2026-11-05", "saisies": 63 } ],
  "derniersEvenements": [
    { "date": "2026-12-04T08:05:12.000Z", "utilisateur": "Paul Durand", "action": "consultation_dossier", "statut": "succes" }
  ]
}
```
- `actifs7j` : comptes avec une connexion réussie sur 7 jours. `saisies7j` : saisies patients (P3) sur 7 jours.
- Séries : 30 jours, un point par jour (y compris les jours à 0), date croissante.
- `derniersEvenements` : 5 derniers du journal, mêmes champs qu'AD10 en version courte.

### AD13 — `GET /api/admin/securite` · A · à faire

200 :
```json
{
  "delaiInactiviteMin": 15,
  "tentativesMax": 5,
  "longueurMinMdp": 12,
  "expirationMdpJours": 0,
  "deuxFA": { "soignant": true, "admin": true, "patient": false },
  "sauvegardeQuotidienne": true
}
```

### AD14 — `PUT /api/admin/securite` · A · à faire

Même forme qu'AD13, tous les champs obligatoires.

| Champ | Contraintes |
| --- | --- |
| `delaiInactiviteMin` | entier 5 à 60 (durée du jeton et déconnexion auto du front, UC55) |
| `tentativesMax` | entier 3 à 10 (limiteur d'AU1) |
| `longueurMinMdp` | entier 12 à 64 (jamais moins que la règle actuelle de 12) |
| `expirationMdpJours` | entier 0 à 365 (0 = jamais) |
| `deuxFA.soignant`, `deuxFA.admin`, `deuxFA.patient` | booléens ; double authentification **par e-mail** uniquement |
| `sauvegardeQuotidienne` | booléen (informatif : la sauvegarde est configurée côté Azure) |

200 : la nouvelle configuration. 400 `"<champ> : valeur entre <min> et <max>."`. Journal : `modification_securite`.

### AD15 — `GET /api/admin/securite/etat` · A · à faire

Encadré « Sécurité & conformité » du tableau de bord et ligne « Dernière sauvegarde » de `Security.jsx`.

200 :
```json
{
  "derniereSauvegarde": { "date": "2026-12-04T02:00:00.000Z", "statut": "succes" },
  "hebergementHds": false,
  "comptesSans2FA": 3
}
```
`derniereSauvegarde` vaut `null` si l'information n'est pas disponible (l'API ne lit pas Azure : valeur
renseignée par un script d'infra, voir § 10). `hebergementHds` : `false` tant que la plateforme est un projet
école (données fictives). `comptesSans2FA` : comptes actifs dont le rôle exige la double authentification
et qui ne l'ont jamais validée.

### AD16 — `GET /api/admin/roles` · A · à faire

Matrice des droits, **en lecture seule** pour le MVP : les droits sont appliqués par le code
(`exigerRole`) et une modification depuis l'écran donnerait une fausse impression de sécurité.
`PUT /api/admin/roles` reste **à arbitrer** (§ 12).

200 :
```json
[
  { "code": "saisir_donnees", "libelle": "Saisir ses symptômes et mesures", "patient": true, "soignant": false, "admin": false },
  { "code": "voir_donnees_patients", "libelle": "Voir les données de ses patients", "patient": false, "soignant": true, "admin": false }
]
```
Liste = celle de `Roles.jsx`, ajustée à ce que fait vraiment l'API (ex. publier des contenus : `admin` seul tant que § 12 n'est pas tranché).

### AD17 — `GET /api/admin/contenus` · C · fait (local)

Paramètres : `type` (facultatif) : `article` | `quiz` | `faq`.

200 :
```json
[ { "id": 3, "titre": "Comprendre les immunosuppresseurs", "type": "article", "auteur": "Dr Paul Durand",
    "statut": "publie", "dejaPublie": true, "majLe": "2026-11-15T09:00:00.000Z" } ]
```
`statut` : `brouillon` | `publie` (le front affiche « publié »). Pour une FAQ, `titre` = la question.

### AD18 — `GET /api/admin/contenus/:id` · C · fait (local)

200 : l'objet AD17 + le contenu selon le type :
- article : `"categorie"`, `"resume"`, `"contenu"` ;
- quiz : `"questions": [{ "id", "enonce", "choix": [], "bonneReponse", "explication" }]` ;
- faq : `"reponse"`, `"ordre"`.

404 `"Contenu introuvable."`.

### AD19 — `POST /api/admin/contenus` · C · fait (local)

Crée un **brouillon**.

| Champ | Type | Contraintes |
| --- | --- | --- |
| `type` | string | `article` \| `quiz` \| `faq` |
| `titre` | string | 1 à 200 (FAQ : la question) |
| `categorie` | string | article : une des catégories d'E1 |
| `resume` | string | article : ≤ 500 |
| `contenu` | string | article : 1 à 50 000 (Markdown simple) |
| `questions` | objet[] | quiz : 1 à 20 questions |
| `questions[].enonce` | string | 1 à 500 |
| `questions[].choix` | string[] | 2 à 6 choix, 1 à 200 caractères chacun |
| `questions[].bonneReponse` | entier | index valide dans `choix` |
| `questions[].explication` | string | facultatif, ≤ 1000 |
| `reponse` | string | faq : 1 à 5000 |
| `ordre` | entier | faq : facultatif, ≥ 1 |

201 : l'objet complet (forme d'AD18), `statut: "brouillon"`. 400 avec le champ en cause. Journal : `creation_contenu`.

### AD20 — `PUT /api/admin/contenus/:id` · C · fait (local)

Mêmes champs qu'AD19 sauf `type` (non modifiable). Un contenu publié reste publié. 200 : l'objet complet.
400 ; 404. Journal : `modification_contenu`.

### AD21 / AD22 — `POST /api/admin/contenus/:id/publier` et `/depublier` · C · fait (local)

Pas de corps. 200 : `{ "id": 3, "statut": "publie" }` / `{ "id": 3, "statut": "brouillon" }`.
404 ; 409 `"Ce contenu est déjà publié."` / `"Ce contenu n'est pas publié."`. Journal : `publication_contenu`.

### AD23 — `DELETE /api/admin/contenus/:id` · C · fait (local)

Seulement un **brouillon** jamais publié (`dejaPublie: false`). **204**. 404 ; 409 `"Dépubliez ce contenu avant de le supprimer."` (publié) ou `"Ce contenu a déjà été publié : gardez-le en brouillon plutôt que de le supprimer."`. Journal : `suppression_contenu`.

---

## 10. Moteur de risque (interne) — propriétaire C

Service Python séparé, **jamais appelé par le front**. Seule l'API Node l'appelle (`127.0.0.1` en local). En ligne, l'environnement Container Apps « express » ne permet pas
l'accès privé entre applications : l'adresse du moteur est publique, mais `/analyse` exige la clé (401 sinon) et la
documentation automatique est désactivée. Adresse dans la variable `RISK_ENGINE_URL` ; secret partagé dans `MOTEUR_CLE`,
envoyé dans l'en-tête `X-Cle-Interne`.
Le moteur **lit** PostgreSQL (rôle `data_lecture` : lecture des tables médicales seulement) et n'écrit rien :
c'est l'API Node qui crée les alertes.

Format d'erreur : le même `{ "error": "..." }` (le prototype `backend/api_saisies.py` utilise `"erreur"` : à aligner).

### M1 — `POST <moteur>/analyse`

| Champ | Type | Contraintes |
| --- | --- | --- |
| `id_patient` | entier | patient existant |
| `date` | string `AAAA-MM-JJ` | jour à analyser (celui de la saisie) |

Le moteur recharge l'historique du patient jusqu'à `date`, détecte les anomalies et calcule le risque de la journée.

200 :
```json
{
  "id_patient": 1094,
  "date": "2026-12-04",
  "statut_parcours": "greffe",
  "score_risque": 12.6,
  "niveau_risque": "eleve",
  "jours_depuis_greffe": 550,
  "motifs": ["temperature inhabituel pour ce patient (z = +8.8, médiane habituelle 36.8)"],
  "anomalies": [
    { "variable": "temperature", "valeur": 38.6, "type": "seuil", "severite": "modere" }
  ],
  "alerte": {
    "niveau_risque": "eleve",
    "score_risque": 12.6,
    "motifs": ["temperature inhabituel pour ce patient (z = +8.8, médiane habituelle 36.8)"],
    "action_suggeree": "Revue par le néphrologue sous 24-48 h"
  }
}
```
- `niveau_risque` : `faible` | `modere` | `eleve` | `critique` | `non_calculable`.
- `alerte` vaut `null` sous le seuil d'alerte.
- Le moteur garde les noms en snake_case (Python) ; l'API Node fait la conversion.

| Code | Cas |
| --- | --- |
| 422 | corps invalide, date invalide (validation FastAPI) |
| 401 | en-tête `X-Cle-Interne` absent ou faux (variable `MOTEUR_CLE`, 32 caractères au moins, la même des deux côtés) |
| 404 | `"Patient sans dossier médical."`, `"Aucune donnée pour ce patient à cette date."` |
| 503 | base injoignable (`/health`) |

Le moteur lit la base en **lecture seule** (compte `data_lecture`, aucune donnée d'identité) et n'écrit jamais.
C'est l'API Node (`api/src/risque.js`) qui crée ou met à jour l'alerte : migration `30_alerte_moteur.sql`
(`source = 'moteur'`, `score_risque`, `motifs`, `cle` unique `AL-<id_patient>-<AAAAMMJJ>`). Une seconde saisie
le même jour met à jour l'alerte, sauf si le soignant l'a déjà traitée. Le patient ne voit jamais le score
ni les motifs : seulement `analyse.niveau` (`ok` | `a_surveiller` | `alerte` | `inconnu`) et une phrase simple.

Délai : l'API Node abandonne après 5 s et enregistre quand même la saisie (P3, `analyse: null`).

### M2 — `GET <moteur>/health`

200 : `{ "status": "ok", "database": "ok" }`.

Les routes du prototype local `POST /saisies`, `POST /rendez-vous`, `GET /rendez-vous` de
`backend/api_saisies.py` (base SQLite) **ne font pas partie du contrat** : les saisies passent par P3,
les rendez-vous par la PR #10.

---

## 11. Évolutions de schéma et de code nécessaires

À appliquer dans `infra/sql/01_schema.sql` (schéma relançable) par le propriétaire de la route, en même temps que la route.

| Pour | Changement | Propr. |
| --- | --- | --- |
| P8–P11, S7–S12 | table `creneau`, `rendez_vous.id_creneau`, statuts `demande` / `refuse` | B (PR #10) |
| AU6–AU9, AD9 | table `verification_code` (`id_user`, `token_hash`, `type` = `reinitialisation` \| `mfa`, `code_hash`, `password_hash_attente`, `tentatives`, `date_expiration`, `date_utilisation`) | A |
| AU1 (2FA), AD15 | `utilisateur.date_2fa_validee` (TIMESTAMPTZ) | A |
| AD6 | `exigerConnexion` vérifie que le compte est toujours `actif` à chaque requête, sinon 401 — **fait** | A |
| AD13–AD15 | table `parametre` (`cle` VARCHAR PK, `valeur` JSONB, `date_maj`) : réglages de sécurité, dernière sauvegarde | A |
| AU1, AD14 | la durée du jeton et le limiteur lisent `parametre` (avec valeur par défaut si absente) | A |
| P3, P4 | `symptome.date_saisie` ou table `saisie` (`id_patient`, `date`, `niveau_risque`, `date_analyse`, UNIQUE (`id_patient`, `date`)) pour retrouver la saisie du jour et son niveau | B (niveau : C) |
| P6, P7 | `contenir.horaires` (TEXT, ex. `08:00,20:00`) ; table `prise_medicament` (`id_prise`, `id_patient`, `id_prescription`, `id_medicament`, `heure_prevue` TIMESTAMPTZ, `date_prise` TIMESTAMPTZ NULL, UNIQUE (`id_prescription`, `id_medicament`, `heure_prevue`)) | B |
| P12–P14 | table `notification` (`id_notification`, `id_user`, `type` `rappel` \| `alerte`, `titre`, `texte`, `lien`, `date_creation`, `date_lecture`) | B |
| P18, P19 | `patient.contact_confiance_nom`, `patient.contact_confiance_telephone` | B |
| E1–E7, AD17–AD23 | `contenu_educatif` : `type_contenu` accepte `faq` ; colonnes `statut` (`brouillon` \| `publie`), `categorie`, `resume`, `contenu` (TEXT), `ordre`, `date_maj` ; `id_medecin` devient facultatif + `id_admin` (auteur admin, contrainte « un des deux ») ; tables `quiz_question` (`id_question`, `id_contenu`, `enonce`, `choix` JSONB, `bonne_reponse`, `explication`, `ordre`) et `quiz_resultat` (`id_patient`, `id_contenu`, `score`, `sur`, `date`) | C |
| S13–S15, P15–P17 | table `message` déjà prête (`id_expediteur`, `id_destinataire` = `id_user`) ; ajouter l'index `(id_expediteur, id_destinataire, date_envoi)` | B |

---

## 12. Questions ouvertes (à trancher avant de coder la route)

1. **Suppression de compte** (`UserForm.jsx`, bouton « Supprimer ») : aucune route `DELETE` n'est prévue.
   Données de santé : on garde l'historique, on **suspend** (AD6). À valider avec l'encadrant.
2. **`PUT /api/admin/roles`** : lecture seule pour le MVP (AD16). Une matrice modifiable demanderait que
   chaque route lise ses droits en base.
3. **Qui publie les contenus ?** `Roles.jsx` propose soignant + admin, `contenu_educatif.id_medecin` impose un
   médecin. Le contrat prévoit l'admin seul (AD17–AD23) ; ouvrir aux soignants = ajouter `/api/soignant/contenus`.
4. **Type de rendez-vous** (consultation / prise de sang / examen) : demandé par les deux pages Agenda, absent
   de la PR #10 (seulement `motif`). Proposition : colonne `creneau.type` + champ `type` dans S7, S8, P8, P9.
5. **Adapter une posologie** (`Roles.jsx`) : aucune page ni route. Hors MVP sauf décision contraire.
6. **Liste des symptômes** (P2) : codes du moteur ; libellés patients à valider par l'équipe médicale.
7. **Saisie en retard** (P3) : 7 jours en arrière au plus. À confirmer avec C (le moteur accepte toute date passée).
