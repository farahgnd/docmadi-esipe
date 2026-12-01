# Étape 1 — Vraie connexion entre le Front et l'API

Après cette étape, la page de connexion du Front vérifie l'identifiant et le mot de passe auprès de l'API,
et ouvre l'espace correspondant au rôle renvoyé par le serveur (patient, soignant ou admin).
Pour l'instant, on teste **en local** sur la base **`docmadi_test`**.

## Ce que contient ce paquet

| Fichier | Changement |
| --- | --- |
| `api/src/index.js` | Point d'entrée : `/health`, `/test`, `/api/health`, `/api/test`, routes `/api/auth` |
| `api/src/auth.js` | **Nouveau** : `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` |
| `api/src/db.js` | **Nouveau** : connexion PostgreSQL partagée |
| `api/package.json`, `api/.env.example` | Nouvelles dépendances (bcryptjs, jsonwebtoken, express-rate-limit) et variables |
| `infra/creer-comptes-demo.js` | **Nouveau** : crée 3 comptes fictifs (patient, soignant, admin) |
| `front/src/api/client.js` | **Nouveau** : appels à l'API avec le jeton de session |
| `front/src/auth/session.js` | Garde le jeton, le rôle et le nom renvoyés par l'API (15 min) |
| `front/src/pages/auth/Login.jsx` | Appelle l'API ; le sélecteur de rôle de démo est supprimé |
| `front/src/components/AppShell.jsx` | Affiche le vrai nom ; la déconnexion est tracée par l'API |
| `front/.env.example` | Adresse de l'API (`VITE_API_URL`) |

## Sécurité intégrée

- Mots de passe stockés uniquement hachés (bcrypt).
- Même message d'erreur que le compte existe ou non (on ne révèle pas quels emails sont inscrits).
- 5 tentatives ratées par compte et par adresse IP, puis blocage 15 minutes.
- Jeton de session signé, valable 15 minutes (UC55) ; au-delà, retour à la connexion.
- Chaque connexion, échec et déconnexion est enregistré dans `journal_acces`.
- Un patient ne peut pas ouvrir l'espace soignant, et inversement.

## Mise en place sur ton PC

### 1. Nouvelle branche et fichiers
```powershell
cd C:\Users\WIN11\docmadi-esipe
git checkout main
git pull origin main
git checkout -b etape1/connexion
```
Dézipper le paquet **à la racine** de `docmadi-esipe` (remplacer les fichiers existants).

### 2. Créer les comptes fictifs sur la base de test
```powershell
cd C:\Users\WIN11\docmadi-esipe\infra
npm install bcryptjs
node creer-comptes-demo.js docmadi_test
```
Le script affiche **3 emails et 3 mots de passe une seule fois** : les noter dans un endroit sûr.

### 3. Configurer et lancer l'API en local
Ouvrir `api\.env` et mettre (le mot de passe de `api_test` est dans `infra\.env`, ligne `API_TEST_PASSWORD`) :
```
PGHOST=pg-docmadi-esipe.postgres.database.azure.com
PGPORT=5432
PGDATABASE=docmadi_test
PGUSER=api_test
PGPASSWORD=<mot de passe de api_test>
PORT=3000
CORS_ORIGIN=http://localhost:5173
JWT_SECRET=<valeur générée ci-dessous>
SESSION_MINUTES=15
```
Générer `JWT_SECRET` :
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```
Puis :
```powershell
cd C:\Users\WIN11\docmadi-esipe\api
npm install
npm start
```
Attendu : `API Docmadi 0.2.0 à l'écoute sur le port 3000`. Vérifier http://localhost:3000/health → `{"status":"ok","database":"ok"}`.
**Laisser ce terminal ouvert.**

### 4. Lancer le Front (dans un deuxième terminal)
```powershell
cd C:\Users\WIN11\docmadi-esipe\front
copy .env.example .env
npm install
npm run dev
```
Ouvrir http://localhost:5173 et se connecter avec `soignant.demo@exemple.test` et son mot de passe.

### 5. Ce qu'on doit observer
1. Mauvais mot de passe → message « Identifiant ou mot de passe incorrect. »
2. Bon mot de passe soignant → page « Mes patients », avec « Paul Martin · Soignant » en bas à gauche.
3. « Se déconnecter » → retour à la connexion.
4. `patient.demo@exemple.test` → espace patient, « Alice Démo ».

### 6. Enregistrer sur GitHub
```powershell
cd C:\Users\WIN11\docmadi-esipe
git status
```
Vérifier qu'**aucun `.env`** n'apparaît, puis :
```powershell
git add .
git commit -m "Etape 1 : vraie connexion Front - API (login, session 15 min, journal des acces)"
git push -u origin etape1/connexion
```

## Tests réalisés avant livraison (PostgreSQL local identique à Azure)

| Test | Résultat |
| --- | --- |
| `/health`, `/test` | OK |
| Connexion patient (email en majuscules accepté) | rôle `patient`, nom renvoyé |
| Connexion soignant | rôle `soignant` (le rôle `medecin` de la base est traduit) |
| Mauvais mot de passe / compte inconnu | 401, même message |
| `/api/auth/me` sans jeton / jeton falsifié | 401 |
| JSON invalide / route inconnue | 400 / 404, sans détail technique |
| 6 échecs sur un compte | bloqué (429), les autres comptes restent utilisables |
| Journal des accès | connexions, échecs et déconnexions enregistrés |
| Navigateur : erreur, connexion, garde des rôles, déconnexion, session expirée | tout conforme |

## Plus tard : mise en ligne sur Azure

À faire quand la production sera prête : appliquer le schéma sur `docmadi`, créer les comptes en production,
ajouter `JWT_SECRET` (secret) et `CORS_ORIGIN` dans la Container App, puis publier l'image `0.2.0`.
