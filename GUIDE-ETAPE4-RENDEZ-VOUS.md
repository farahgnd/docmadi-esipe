# Étape 4 — Prise de rendez-vous par le patient

Le soignant **ouvre des créneaux libres** à l'avance. Le patient **choisit un créneau** chez l'un de ses
soignants : la demande est « En attente ». Le soignant **accepte** (le rendez-vous est confirmé) ou
**refuse** (le créneau redevient libre pour les autres patients). Le patient peut annuler une demande
ou un rendez-vous à venir.

## Ce qui change

| Fichier | Changement |
| --- | --- |
| `infra/sql/01_schema.sql` | Nouvelle table `creneau` ; `rendez_vous` gagne `id_creneau` et les statuts `demande` et `refuse` ; un créneau ne porte qu'un rendez-vous actif à la fois |
| `infra/sql/00_reset_test.sql` | Supprime aussi `creneau` |
| `api/src/soignant.js` | `GET/POST /api/soignant/creneaux`, `DELETE /api/soignant/creneaux/:id`, `GET /api/soignant/rendez-vous`, `POST /api/soignant/rendez-vous/:id/accepter` et `/refuser` ; le « prochain rendez-vous » du dossier ne compte que les rendez-vous confirmés |
| `api/src/patient.js` | **Nouveau** : `GET /api/patient/creneaux`, `GET/POST /api/patient/rendez-vous`, `POST /api/patient/rendez-vous/:id/annuler` |
| `api/src/index.js`, `api/package.json` | Routes `/api/patient`, version 0.5.0 |
| `front/src/pages/caregiver/Agenda.jsx` | Demandes à valider, rendez-vous confirmés, ouverture et suppression de créneaux |
| `front/src/pages/patient/Agenda.jsx` | Créneaux libres par jour, demande avec motif, suivi des statuts, annulation |
| `front/src/api/format.js` | Libellés des statuts, heure et jour |

## Règles

- Un patient ne voit que les créneaux des soignants qui le suivent (table `suivre`).
- Un soignant ne répond qu'aux demandes qui le concernent ; une demande déjà traitée ne peut plus changer.
- Deux patients ne peuvent pas obtenir le même créneau, même en cliquant au même instant (index unique en base).
- Un créneau demandé ou réservé ne peut pas être supprimé ; les créneaux ne peuvent pas se chevaucher.
- Demande, acceptation, refus et annulation sont enregistrés dans `journal_acces`.

## Mettre à jour la base (depuis `infra/`)

Le schéma est relançable : il ajoute la table et les statuts sans toucher aux données existantes.
```
node appliquer-schema.js docmadi_test
node appliquer-schema.js docmadi --confirmer-prod   # une fois validé sur le test
```

## Tester en local

Terminal 1 : `cd api` puis `npm start` (attendu : `API Docmadi 0.5.0`).
Terminal 2 : `cd front` puis `npm run dev` → http://localhost:5173.

1. `soignant.demo@exemple.test` → Agenda → ouvrir deux créneaux demain.
2. `patient.demo@exemple.test` → Rendez-vous → choisir un créneau → « En attente ».
3. Soignant → Agenda → « Demandes à valider » → Refuser : le créneau redevient libre côté patient.
4. Patient → redemander → Soignant → Accepter : « Confirmé » des deux côtés.

## Tests réalisés (PostgreSQL local, ancien schéma puis migration)

29 vérifications réussies : migration sans perte des anciens rendez-vous, schéma relançable, créneaux
dans le passé et chevauchements refusés, cloisonnement patient/soignant, refus qui libère le créneau,
double demande et demandes simultanées bloquées, annulation, suppression, journal des accès.
