# Étape 5 : double authentification par e-mail

Après le bon mot de passe, la personne reçoit **un code à 5 chiffres** à l'adresse e-mail de son compte. La session ne s'ouvre qu'avec ce code.

## Le parcours

1. `POST /api/auth/login { identifiant, password }`
   Mot de passe correct : un code est envoyé par e-mail. Réponse : `{ mfa: true, mfaToken, email }` (adresse masquée, ex. `so***@exemple.test`). **Aucune session n'est ouverte.**
2. `POST /api/auth/verifier-code { mfaToken, code }`
   Bon code : `{ token, role, expiresIn, utilisateur }`, comme l'ancienne connexion. Le Front envoie la personne sur l'accueil de son rôle.
3. `POST /api/auth/renvoyer-code { mfaToken }`
   Nouveau code, au plus un par minute.

## Règles de sécurité

| Règle | Valeur |
|---|---|
| Longueur du code | 5 chiffres, tiré au hasard (`crypto.randomInt`) |
| Durée de validité | 5 minutes |
| Essais par code | 5, puis il faut se reconnecter |
| Stockage | jamais en clair : empreinte HMAC-SHA256 (table `code_connexion`) |
| Utilisation | une seule fois, un seul code actif par compte |
| Renvoi | au plus un par minute |
| Limite globale | 20 essais de code par 15 minutes et par adresse IP |
| `mfaToken` | jeton d'étape de 5 minutes, **refusé comme session** sur toutes les routes |
| Journal des accès | `mot_de_passe_ok`, `double_authentification` (échec), `connexion` (succès) |

## Mise en place

1. **Base de données** (Farah, avec le compte administrateur, depuis `infra/`) :
   ```
   node appliquer-schema.js docmadi_test
   ```
   Le script est conçu pour être relancé sur une base existante : il ajoute la table `code_connexion` et redonne les droits (`api_test` / `api_prod` en lecture-écriture, `data_lecture` sans accès). Après validation : `node appliquer-schema.js docmadi --confirmer-prod`.
2. **API et Front** : aucune nouvelle variable. L'e-mail utilise le service déjà configuré (`ACS_CONNECTION_STRING`, `MAIL_FROM`).
3. **Mise en ligne** : la table doit exister en prod **avant** de déployer la nouvelle API, sinon plus personne ne peut se connecter.

## Tester en local

Sans service e-mail configuré en local, le code s'affiche dans le terminal de l'API :
```
[DEV] Code de connexion pour so***@exemple.test : 47631
```
Cette ligne n'apparaît jamais en production (`NODE_ENV=production`).

## Tests réalisés (base PostgreSQL locale, schéma du projet)

- mauvais mot de passe : refusé ;
- bon mot de passe : code envoyé, pas de session ;
- `mfaToken` utilisé comme session (`/api/auth/me`, `/api/soignant/patients`) : refusé (401) ;
- code faux : « il vous reste N essai(s) » ; après 5 échecs, même le bon code est refusé ;
- renvoi avant une minute : refusé ;
- bon code : session ouverte avec le bon rôle ; le même code réutilisé : refusé ;
- journal des accès rempli à chaque étape.
