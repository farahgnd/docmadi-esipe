# Schéma de la base Docmadi (v1)

Traduction du MCD v2 (`MCD_greffe_renale_v2.drawio`) en 22 tables PostgreSQL.
Toutes les données du projet sont **fictives**.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `sql/01_schema.sql` | Crée les 22 tables, les contraintes, les index et les droits. Relançable sans erreur. |
| `sql/00_reset_test.sql` | Supprime toutes les tables, **uniquement sur `docmadi_test`** (refuse toute autre base). |
| `appliquer-schema.js` | Lance les scripts SQL avec le compte administrateur de `infra/.env`. |

## Commandes (depuis le dossier `infra/`)

```
node appliquer-schema.js docmadi_test             # 1. créer les tables sur la base de test
node appliquer-schema.js docmadi_test --reset     #    repartir de zéro (test uniquement)
node appliquer-schema.js docmadi --confirmer-prod # 2. une fois validé, créer les tables en production
```

`infra/.env` doit contenir le compte **administrateur** (`PGUSER=farah_admin`) : les comptes
`api_prod`, `api_test` et `data_lecture` n'ont pas le droit de créer des tables.

## Tables (MLD)

Clé primaire soulignée dans le MCD = `id_…` ; `→` = clé étrangère.

| Bloc | Table | Clés étrangères |
| --- | --- | --- |
| Comptes | `utilisateur` | — |
| | `patient` | id_user → utilisateur (unique) |
| | `dossier_medical` | id_patient → patient (unique) |
| | `medecin` | id_user → utilisateur (unique) |
| | `administrateur` | id_user → utilisateur (unique) |
| | `suivre` | id_patient → patient, id_medecin → medecin |
| Parcours | `greffe` | id_patient → patient |
| | `dialyse` | id_patient → patient |
| | `consultation` | id_patient → patient |
| | `mesure` | id_patient → patient |
| | `symptome` | id_patient → patient |
| | `resultat_biologique` | id_patient → patient, (id_consultation, id_patient) → consultation |
| | `rendez_vous` | id_patient → patient, id_medecin → medecin |
| | `prescription` | id_patient → patient, id_medecin → medecin |
| | `medicament` | — |
| | `contenir` | id_prescription → prescription, id_medicament → medicament |
| | `alerte` | id_patient → patient, id_medecin_traitant → medecin |
| Éducation | `contenu_educatif` | id_medecin → medecin |
| | `diffuser` | id_patient → patient, id_contenu → contenu_educatif |
| | `message` | id_expediteur → utilisateur, id_destinataire → utilisateur |
| Sécurité | `invitation` | id_admin → administrateur **ou** id_medecin → medecin, id_user_active → utilisateur |
| | `journal_acces` | id_user → utilisateur |

## Règles de sécurité intégrées

- **`data_lecture` (équipe Data)** lit les données de santé, mais **pas** les tables `utilisateur`,
  `patient` (identité), `medecin`, `administrateur`, `message`, `invitation` ni `journal_acces`.
- **`api_prod` / `api_test`** lisent et écrivent dans leur base uniquement, sans pouvoir modifier la structure.
- Aucun mot de passe ni lien d'invitation n'est stocké en clair (`password_hash`, `token_hash`).
- Un résultat biologique ne peut pas être rattaché à la consultation d'un autre patient.
- Une invitation est envoyée par un administrateur **ou** par un médecin, jamais les deux.
- Les valeurs fermées sont contrôlées (rôle, groupe sanguin, statut, phase du parcours, niveau d'alerte…).

## Tests réalisés (PostgreSQL local, configuration identique à Azure)

- Création des 22 tables, relance sans erreur, remise à zéro.
- Insertions de données fictives avec `api_test` : acceptées.
- 7 insertions invalides (doublon de dossier, rôle inconnu, résultat d'un autre patient, invitation sans auteur,
  observance à 140 %, RPPS invalide, création de table) : toutes refusées.
- `data_lecture` : lecture des consultations acceptée, lecture des identités et des comptes refusée, écriture refusée.
- `api_prod` : connexion à `docmadi_test` refusée.
