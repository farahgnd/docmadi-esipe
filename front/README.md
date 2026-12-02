# Néfralia – Front-end (React + Vite)

Maquette front-end **sans données**, avec l'identité visuelle Néfralia. Les emplacements de données sont signalés par des commentaires `{/* DONNÉES : ... */}`. Chaque page indique en tête l'API attendue et le use case (UCxx) du MoSCoW.

## Lancer
Node 18 ou plus récent (`node -v`).
```bash
npm install
npm run dev
```
Ouvrir http://localhost:5173 → page de connexion → choisir **Patient**, **Soignant** ou **Admin** (sélecteur de démo).

### Erreur « Cannot find module 'caniuse-lite/...' »
`node_modules` corrompu. Dans le dossier du projet :
```powershell
Remove-Item -Recurse -Force node_modules
Remove-Item -Force package-lock.json
npm cache clean --force
npm install
```

## Palette
| Couleur | Hex | Usage |
|---|---|---|
| Pacific Cyan | `#508991` | icônes, accents, bordures |
| Deep Space Blue | `#172A3A` | **tout le texte (gras)**, menu actif |
| Royal Gold | `#FFE066` | boutons principaux, alertes |
| Alabaster Grey | `#D8DBE2` | arrière-plan (avec blanc pour les cartes) |

## Structure
```
src/
  auth/          session.js (rôle), RequireRole.jsx (garde d'accès), useIdleLogout.js (UC55)
  components/    AppShell, Field, Ui (Card, Stat, Badge, Toggle, Table…), Logo, OtpInput
  pages/auth/    Connexion, Inscription, Mot de passe oublié, Réinitialisation
  pages/patient/ 11 écrans
  pages/caregiver/ 6 écrans
  pages/admin/   7 écrans
```

## Sécurité côté front
- **Garde d'accès** : chaque espace (`/patient`, `/soignant`, `/admin`) n'est accessible qu'au bon rôle, sinon redirection.
- **Déconnexion auto** après 15 min d'inactivité (UC55) → retour à la connexion avec message.
- Pour la démo, le rôle est stocké en `sessionStorage` : à remplacer par le rôle renvoyé par `POST /api/auth/login`.

## Parcours d'inscription / mot de passe
1. Le soignant invite le patient (**e-mail ou SMS uniquement**) → `/soignant/inviter`
2. Le patient (ou le soignant créé par l'admin) clique sur le lien reçu → `/inscription/:token` : interface **Réinitialiser votre mot de passe** (= inscription) puis code de double authentification
3. Connexion → `/connexion`
4. Mot de passe oublié → `/mot-de-passe-oublie` → lien → `/reinitialiser/:token` + code de double authentification

## Écrans
| Espace | Écran | Route | UC |
|---|---|---|---|
| Patient | Accueil | `/patient/accueil` | UC07, UC29 |
| | Saisie | `/patient/saisie` | UC08-09 |
| | Résultats | `/patient/resultats` | UC11 |
| | Traitement | `/patient/traitement` | UC12-13 |
| | Rendez-vous | `/patient/rendez-vous` | UC14 |
| | Notifications | `/patient/notifications` | UC15-16 |
| | Messagerie | `/patient/messagerie` | UC18 |
| | Bibliothèque | `/patient/bibliotheque` | UC22 |
| | Quiz | `/patient/quiz` | UC23 |
| | FAQ | `/patient/faq` | UC24 |
| | Profil | `/patient/profil` | UC04 |
| Soignant | Mes patients | `/soignant/patients` | UC32 |
| | Dossier patient | `/soignant/patients/:id` | UC33 |
| | Alertes | `/soignant/alertes` | UC34 |
| | Messagerie | `/soignant/messagerie` | UC37 |
| | Agenda | `/soignant/agenda` | UC39 |
| | Inviter | `/soignant/inviter` | UC31 |
| **Admin** | Tableau de bord | `/admin/tableau-de-bord` | UC49 |
| | Utilisateurs | `/admin/utilisateurs` | UC45 |
| | Créer / modifier un compte | `/admin/utilisateurs/nouveau`, `/:id` | UC45 |
| | Rôles et droits | `/admin/roles` | UC45 |
| | Journaux d'accès | `/admin/journaux` | UC50 |
| | Contenus (articles, quiz, FAQ) | `/admin/contenus` | UC40-41, UC24 |
| | Sécurité | `/admin/securite` | UC54-55 |
