# CLAUDE.md — instructions pour Claude Code

> Copie ce fichier à la racine de chaque projet. Remplis la section « Le projet »
> (5 minutes), le reste est à garder tel quel.

---

## 1. Le projet

- **Nom :** Docmadi / Néfralia
- **But (1-2 phrases) :** Plateforme de suivi des patients greffés du rein (projet ESIPE 2026-2027) : saisie patient, détection d'anomalies et alertes pour l'équipe soignante, administration et traçabilité HDS. Données 100 % fictives.
- **Stack :** front React 18 + Vite · API Node 22 + Express + `pg` · PostgreSQL 16 (Azure Flexible Server) · moteur de risque Python (pandas, scikit-learn) · hébergement Azure Container Apps + ACR
- **Structure :** `front/` = site · `api/src/` = API (un routeur par espace : `auth`, `soignant`, `patient`, `admin`…) · `infra/` = scripts BDD, `infra/sql/` = schéma + migrations · `backend/` = moteur de risque · `data/csv/` = jeu fictif · `docs/` = guide, plannings, `api-contrat.md`
- **Lancer :** `docker compose up -d` puis `node infra/seed-local.js` (base locale) · `cd api; npm start` (api\.env sur 127.0.0.1:5433) · `cd front; npm run dev` (http://localhost:5173)
- **Tester :** `cd api; npm test` (base locale Docker) · `cd front; npm run build` · `cd backend; python -m unittest discover -s tests` · CI : `.github/workflows/ci.yml`
- **Lint / format :** pas encore d'outil ; suivre le style existant (2 espaces, commentaires en français)
- **Échéance / contexte :** projet de groupe ; tests communs 10/12, présentation fin décembre, fin le 11/01. Répartition A (infra/auth/admin), B (parcours patient/soignant), C (moteur + contenus) : voir `docs/plan-equipe.md` et `docs/api-contrat.md`
- **Ce qu'il ne faut PAS toucher :** une migration `infra/sql/NN_*.sql` déjà appliquée (en écrire une nouvelle ; plages A 10-19, B 20-29, C 30-39) · la base de prod `docmadi` et les ressources Azure sans l'accord de Farah · le compte `farah_admin` dans l'API · `api/.env`, `infra/.env`

---

## 2. Économie de tokens : délégation aux sous-agents

Les sous-agents `collecteur` (Haiku), `analyste` (Sonnet) et `Explore` (Haiku) sont
installés au niveau utilisateur.

- **Chercher des fichiers, lire du code, des logs ou de la doc** → délègue à `collecteur` ou `Explore`.
- **Comparer plusieurs sources, relire du code, diagnostiquer un bug** → délègue à `analyste`.
- **Toi (modèle principal)** : conception, décisions, écriture du code final.
- Ne relis pas toi-même ce qu'un sous-agent a déjà résumé, sauf pour modifier le fichier concerné.
- Ne lis pas un fichier entier quand une recherche ciblée (Grep) suffit.
- Pas de récapitulatif long en fin de tâche : 3 à 5 lignes maximum.

---

## 3. Mémoire du projet : `NOTES.md`

- Au début de chaque session, lis `NOTES.md` s'il existe (sinon crée-le à la première décision).
- Quand une décision importante est prise (choix technique, bug résolu, convention adoptée),
  ajoute 1 à 3 lignes datées dans `NOTES.md`, rubrique adaptée :
  `## Décisions`, `## Bugs résolus`, `## À faire`.
- Ne recopie pas de code dans `NOTES.md`, seulement le pourquoi et l'emplacement (fichier:ligne).

---

## 4. Sécurité — règles strictes

- **Ne lis jamais, n'affiche jamais et ne modifie jamais** `.env`, `*.key`, `*.pem`,
  `credentials*`, `secrets*`. Utilise `.env.example` pour connaître les noms de variables.
- N'écris jamais une clé API, un mot de passe ou un token en dur dans le code.
- Vérifie que `.env` est dans `.gitignore` avant tout commit.
- N'exécute pas de commande qui coûte de l'argent ou appelle une API externe en boucle
  (Google Maps, OpenAI, envoi d'emails…) sans me demander.
- Pas de `git push`, pas de suppression de fichiers ou de branches sans mon accord.
- Données personnelles (patients, utilisateurs) : uniquement des données fictives en dev.

---

## 5. Façon de travailler

- **Avant de coder une fonctionnalité non triviale** : propose un plan court (5 lignes max) et attends mon OK.
- **Petites étapes** : une fonctionnalité = un changement testable. Lance les tests / le lint après chaque modification.
- **Si un test casse** : corrige la cause, ne désactive pas le test.
- **Commits** : messages courts en français, au format `type: description`
  (`feat`, `fix`, `refactor`, `docs`, `test`). Je décide quand on commit.
- **Ne pas inventer** : si tu ne connais pas une API ou une version de librairie, cherche dans
  la doc ou dans le code existant, ou demande-moi.
- **Environnement** : je suis sous Windows / PowerShell. Donne les commandes pour PowerShell.
- **Langue** : réponds en français, code et noms de variables en anglais.
