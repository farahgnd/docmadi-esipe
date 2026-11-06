# Dossier de l'équipe Infra / BDD / Sécurité

Écrit pour : l'équipe du projet, y compris les personnes qui débutent avec PostgreSQL.

Ce dossier contient les scripts qui préparent la base de données du projet (serveur PostgreSQL sur Azure) et contrôlent qui a le droit de faire quoi. Les données sont fictives (MVP).

## 1. Les deux environnements

Le serveur contient deux bases de données :

| Base | Rôle | Usage |
|---|---|---|
| `docmadi` | **Production** | Les données de l'application. |
| `docmadi_test` | **Test** | Pour essayer sans toucher à la production. |

L'application ne se connecte jamais avec le compte administrateur (`farah_admin`). Elle utilise des comptes dédiés, décrits ci-dessous.

## 2. Les trois comptes (rôles) et leurs droits

Le principe est le **moindre privilège** : chaque compte ne peut faire que ce dont il a besoin.

| Compte | Peut se connecter à | Peut faire | Ne peut pas faire |
|---|---|---|---|
| `api_prod` | `docmadi` seulement | Lire, ajouter, modifier et supprimer des lignes dans les tables. Utiliser les séquences (numéros générés automatiquement). | Se connecter à `docmadi_test`. Créer ou supprimer une table, une base ou un compte. |
| `api_test` | `docmadi_test` seulement | Mêmes droits que `api_prod`, mais sur la base de test. | Se connecter à `docmadi`. Créer ou supprimer une table, une base ou un compte. |
| `data_lecture` | `docmadi` et `docmadi_test` | Lire (SELECT) les tables, pour l'équipe Data. | Écrire, modifier, supprimer. Créer une table, une base ou un compte. |

Aucun de ces comptes n'est administrateur. `farah_admin` reste le seul compte qui crée les bases, les tables et les comptes.

## 3. Règles de sécurité appliquées

- **Accès public retiré** : le groupe `PUBLIC` (tous les comptes) ne peut plus se connecter aux deux bases, ni créer de tables temporaires, ni créer d'objets dans le schéma `public`.
- **Droits automatiques** : les tables et séquences créées par `farah_admin` reçoivent automatiquement les bons droits. Il n'y a rien à faire à chaque nouvelle table. Une table créée par un autre compte n'en bénéficie pas.
- **Mots de passe** : ils sont uniquement dans `infra/.env`. Ils ne sont jamais écrits dans le code et jamais affichés par les scripts. Il faut 16 caractères minimum.
- **Fichier `.env` privé** : il est ignoré par git. Ne le committez jamais. Seul `.env.example` (sans valeurs) est versionné.

## 4. Les fichiers

| Fichier | Rôle |
|---|---|
| `.env.example` | Modèle du fichier `.env`, sans valeurs. |
| `.env` | Vos valeurs réelles (non versionné). |
| `db-config.js` | Lit le `.env` et fournit la configuration de connexion (SSL obligatoire). |
| `test-connection.js` | Vérifie que le serveur répond (`npm test`). |
| `create-database.js` | Crée la base `docmadi` (`npm run create-db`). Optionnel : `setup-environnements.js` la crée aussi. |
| `setup-environnements.js` | Crée les deux bases, les trois comptes et leurs droits (`npm run setup-env`). |
| `verifier-acces.js` | Teste les accès et affiche OK / REFUSÉ pour chaque cas (`npm run verifier-acces`). |

## 5. Commandes à lancer, dans l'ordre

Toutes les commandes se lancent depuis le dossier `infra/`.

**Étape 1 : installer les dépendances** (une seule fois)

```
npm install
```

**Étape 2 : renseigner le `.env`**

Si le fichier n'existe pas, copiez `.env.example` en `.env`. Remplissez :

- `PGPASSWORD` : mot de passe de `farah_admin`.
- `API_PROD_PASSWORD`, `API_TEST_PASSWORD`, `DATA_LECTURE_PASSWORD` : trois mots de passe **différents**, forts, de 16 caractères minimum. Utilisez un gestionnaire de mots de passe pour les générer.

Pour changer un mot de passe plus tard : modifiez la valeur dans `.env`, puis relancez l'étape 4.

**Étape 3 : tester la connexion au serveur**

```
npm test
```

Vous devez voir « Connexion réussie » et la version de PostgreSQL. En cas d'échec, le message indique la cause probable (souvent : votre adresse IP n'est pas autorisée dans le pare-feu Azure).

**Étape 4 : créer les environnements et les comptes**

```
npm run setup-env
```

Ce script peut être relancé sans problème : il ne recrée que ce qui manque et réapplique les droits et les mots de passe du `.env`. Il ne crée aucune table métier.

**Étape 5 : vérifier les accès**

```
npm run verifier-acces
```

Chaque ligne affiche le résultat réel (`OK` ou `REFUSÉ`) et s'il est conforme à ce qui est attendu (`[CONFORME]` ou `[ÉCART]`). La dernière ligne donne le bilan. Le script crée une table de test dans `docmadi_test`, teste les droits dessus, puis la supprime.

Si un `[ÉCART]` apparaît : relancez l'étape 4, puis l'étape 5. S'il reste, prévenez l'équipe avant de continuer.

## 6. Ce qui n'est pas fait ici

- Aucune table métier n'est créée : elle viendra dans une étape suivante.
- Rien n'est modifié dans le portail Azure.
