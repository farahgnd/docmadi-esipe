# Néfralia / Docmadi
Plateforme de suivi des patients greffés du rein – projet ESIPE 2026-2027. Toutes les données sont fictives.

## Contenu du dépôt

| Dossier | Rôle | Origine |
| --- | --- | --- |
| `front/` | Site React + Vite (espaces patient, soignant, admin) | farahgnd/docmadi-esipe |
| `api/` | API Node.js + Express (connexion, soignant, admin, invitations) | farahgnd/docmadi-esipe |
| `infra/` | Scripts PostgreSQL Azure : bases, comptes, schéma, import CSV | farahgnd/docmadi-esipe |
| `data/csv/` | Jeu de données fictif (100 patients) | farahgnd/docmadi-esipe |
| `backend/` | Détection d'anomalies, score de risque et alertes (Python) | mohamedbadawi-ms/farge-backend |
| `docs/` | Guide de l'équipe, fonctionnalités, plannings | documents de l'équipe |

L'historique des deux dépôts d'origine est conservé.

## Hébergement (Azure, groupe de ressources `rg-docmadi-infra`)
- Site : `front-docmadi-v2`, API : `api-docmadi-v2` (Azure Container Apps)
- Base : `pg-docmadi-esipe` (bases `docmadi` = prod, `docmadi_test` = test)
- Images : `acrdocmadiesipe.azurecr.io`

Voir `docs/Docmadi-guide-equipe.pdf` pour les accès, le lancement en local et la mise en ligne.

## Règles
- Jamais de mot de passe, jeton ou fichier `.env` dans le dépôt.
- On travaille sur une branche et on ouvre une pull request vers `main`.
- On développe et on teste sur `docmadi_test`, jamais directement sur la prod.
