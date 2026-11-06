# API Docmadi

## À quoi sert cette API

C'est le "pont" entre le front-end et la base de données PostgreSQL du projet.
Le front ne parle jamais directement à la base : il appelle cette API, qui lit et écrit
dans la base avec un compte à droits limités (`api_prod`).

Les données sont **fictives** (projet de cours).

Version actuelle : **0.1.0** (première version, deux routes de test).

## Routes disponibles

| Méthode | Route     | Rôle                                                                 |
|---------|-----------|----------------------------------------------------------------------|
| GET     | `/test`   | Message de bienvenue, pour vérifier que l'API répond.                |
| GET     | `/health` | Vérifie que l'API et la base de données répondent.                   |

Exemples de réponses :

```json
// GET /test  (200)
{"message":"API Docmadi en ligne","version":"0.1.0"}

// GET /health  (200 si la base répond)
{"status":"ok","database":"ok"}

// GET /health  (503 si la base ne répond pas)
{"status":"erreur","database":"injoignable"}
```

## Lancer l'API en local

Prérequis : Node.js 22 ou plus récent.

```bash
cd api
npm install
cp .env.example .env     # sous Windows : copy .env.example .env
```

Ouvrez `api/.env` et renseignez au minimum `PGPASSWORD` (mot de passe du compte `api_prod`).
Ne mettez jamais le mot de passe dans le code, ni dans un fichier commité.

Puis lancez l'API :

```bash
npm start
```

Vérification :

- http://localhost:3000/test doit afficher le message de bienvenue ;
- http://localhost:3000/health doit afficher `{"status":"ok","database":"ok"}`.

Si `/health` renvoie `503`, vérifiez les identifiants dans `api/.env` et le pare-feu Azure
(votre adresse IP doit être autorisée sur le serveur PostgreSQL).

## Configuration (variables d'environnement)

| Variable     | Obligatoire | Exemple / valeur attendue                              |
|--------------|-------------|--------------------------------------------------------|
| `PGHOST`     | oui         | `pg-docmadi-esipe.postgres.database.azure.com`         |
| `PGPORT`     | non         | `5432` (défaut)                                        |
| `PGDATABASE` | oui         | `docmadi`                                              |
| `PGUSER`     | oui         | `api_prod` (jamais `farah_admin`)                      |
| `PGPASSWORD` | oui         | mot de passe de `api_prod` (secret)                    |
| `PORT`       | non         | `3000` (défaut)                                        |
| `CORS_ORIGIN`| non         | liste d'adresses du front séparées par des virgules    |

Si `CORS_ORIGIN` est vide, l'API accepte les appels de toutes les origines (`*`).
C'est pratique pour débuter, mais il faudra la renseigner avant la mise en production.

## Déploiement

L'API tourne sur **Azure Container Apps** (Container App `api-docmadi`, environnement `env-docmadi-std`, groupe de ressources `rg-docmadi-infra`).

L'image Docker est publique sur **GitHub Container Registry** : `ghcr.io/farahgnd/api-docmadi`. Azure la télécharge sans identifiants, donc aucun jeton n'est à configurer côté Azure.

### Publier une nouvelle version

Depuis le dossier `api/` (Docker Desktop doit être lancé) :

```bash
# 1. Construire l'image avec un nouveau numéro de version (ici 0.1.1)
docker build -t ghcr.io/farahgnd/api-docmadi:0.1.1 .

# 2. Se connecter à GHCR (jeton classique avec la permission write:packages)
docker login ghcr.io -u farahgnd

# 3. Envoyer l'image
docker push ghcr.io/farahgnd/api-docmadi:0.1.1
```

Pensez à incrémenter `VERSION` dans `src/index.js` et `version` dans `package.json` avant de construire.

### Redéployer sur Azure

```bash
az containerapp update -n api-docmadi -g rg-docmadi-infra \
  --image ghcr.io/farahgnd/api-docmadi:0.1.1
```

Azure crée une nouvelle révision et la met en service quand elle répond. Vérifiez ensuite `/test` et `/health` (voir plus bas).

### Variables et secrets

Les variables `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` sont définies sur la Container App. Le mot de passe de `api_prod` est un secret nommé `pg-password` (`PGPASSWORD=secretref:pg-password`). Pour le changer :

```bash
az containerapp secret set -n api-docmadi -g rg-docmadi-infra --secrets "pg-password=NOUVEAU_MOT_DE_PASSE"
```

Les mots de passe ne doivent jamais apparaître dans une commande visible par d'autres ni dans un fichier commité.

## URL publique pour l'équipe Front

https://api-docmadi.proudpond-202c07b9.francecentral.azurecontainerapps.io

Par exemple, pour tester depuis le navigateur ou un terminal :

```bash
curl https://api-docmadi.proudpond-202c07b9.francecentral.azurecontainerapps.io/test
curl https://api-docmadi.proudpond-202c07b9.francecentral.azurecontainerapps.io/health
```

## Sécurité, en bref

- SSL obligatoire pour la connexion à la base.
- Mots de passe uniquement dans les variables d'environnement (jamais dans le code).
- En-têtes de sécurité HTTP gérés par `helmet`.
- Le conteneur Docker tourne avec un utilisateur non-root.
- Les messages d'erreur renvoyés au client ne contiennent aucun détail technique.
