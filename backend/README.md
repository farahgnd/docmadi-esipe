# Backend de détection d’anomalies, de calcul du risque et d’alertes

Le backend analyse les mesures, les résultats biologiques et les symptômes en tenant
compte de l’historique du patient et de sa greffe. À la validation d’une saisie,
il renvoie au Front les anomalies, le score de risque et l’alerte éventuelle.
Le même calcul peut aussi être lancé sur l’ensemble des dossiers pour produire des exports.

## Lancer

Depuis la racine du dépôt, lancez les commandes suivantes.

```bash
python3 -m pip install pandas scikit-learn
python3 main.py
python3 -m unittest discover -s tests -v
```

Le pipeline et l’API lisent par défaut les cinq fichiers sources simulés dans
[`csv/`](csv/). Le pipeline écrit dans `sorties/`. Les options
`--data` et `--sorties` permettent de choisir d’autres dossiers.

## Service d'analyse branché sur PostgreSQL (C2, C3)

Le moteur lit directement la base (`charger_brut_pg`, compte en lecture seule `data_lecture`, sans
donnée d'identité). Dans `backend/`, sous PowerShell :

```powershell
python -m venv .venv; .venv\Scripts\pip install -r requirements.txt httpx
$env:PGHOST="127.0.0.1"; $env:PGPORT="5433"; $env:PGDATABASE="docmadi_test"; $env:PGUSER="data_lecture"; $env:PGSSLMODE="disable"
.venv\Scripts\python main.py --source pg       # tout recalculer depuis la base, exports dans sorties/
$env:MOTEUR_CLE="<32 caractères ou plus, la même que dans api/.env>"
.venv\Scripts\uvicorn service:app --port 8000   # POST /analyse, GET /health
```

L'API Node l'appelle après chaque saisie (`api/src/risque.js`, variables `RISK_ENGINE_URL` et `MOTEUR_CLE`)
et enregistre l'alerte. Contrat : M1 et M2 dans `docs/api-contrat.md`. Image : `docker build -t moteur-docmadi backend`.

## Prototype local (ancien) : raccorder le formulaire patient

Lancez l’API locale depuis la racine du projet.

```bash
python3 api_saisies.py
```

1. À la validation du formulaire, le Front transmet les champs saisis au backend de l’application.
2. Le backend de l’application récupère `id_patient` depuis la session authentifiée et appelle
   `POST http://127.0.0.1:8000/saisies` avec l’en-tête `Content-Type: application/json`.
   Pour le test local, cet appel part de la même machine que l’API.
3. Le Front lit `score_risque`, `niveau_risque` et `anomalies` dans la réponse. Si `alerte` contient
   un objet, utilisez son `id_alerte` pour créer ou actualiser la ligne correspondante dans la vue
   des alertes. Si `alerte` vaut `null`, actualisez l’affichage du patient et de la date concernés
   pour refléter l’absence d’alerte calculée pour cette journée.

L’API actuelle écoute sur `127.0.0.1` pour la démonstration avec les données simulées.
L’authentification et les droits d’accès relèvent du backend de l’application.

### Tester une saisie

Dans un deuxième terminal, envoyez une saisie pour le dossier simulé `1001`.

```bash
curl http://127.0.0.1:8000/saisies \
  -H 'Content-Type: application/json' \
  -d '{"id_patient":1001,"date":"2026-12-02","mesures":{"temperature":39},"symptomes":["fievre"]}'
```

### Champs envoyés

`id_patient` et `date` sont obligatoires. Fournissez aussi au moins un champ parmi
`mesures`, `biologie`, `symptomes` et `date_greffe`.

| Champ JSON | Format et contenu |
|---|---|
| `id_patient` | Identifiant du dossier déjà présent dans `04_dossier_medical.csv`. Entier ou chaîne, par exemple `1001` ou `"1001"`. |
| `date` | Date de la mesure ou des symptômes, au format `AAAA-MM-JJ`. Elle identifie la journée réévaluée. |
| `mesures` | Objet avec des nombres JSON. `poids` (kg), `temperature` (°C), `pression_systolique` et `pression_diastolique` (mmHg). |
| `biologie` | Objet avec des nombres JSON. `creatinine` (µmol/L), `dfg` (mL/min/1,73 m²), `uree`, `potassium`, `sodium` et `glycemie` (mmol/L), `hemoglobine` (g/dL), `leucocytes` (G/L), `albuminurie_creatininurie` (mg/g) et `tacrolemie` (ng/mL). |
| `symptomes` | Liste de codes, par exemple `["fievre", "baisse_diurese"]`. Les codes reconnus viennent de `SYMPTOMES_POIDS` dans [config.py](backend_anomalies/config.py) et de la colonne `nom_symptome` du CSV des symptômes. Une liste vide efface les symptômes ajoutés via l’API pour cette journée. |
| `date_greffe` | Date de greffe déclarée, au format `AAAA-MM-JJ`, au plus tard à la date de la saisie. Les facteurs HLA et ABO de la greffe proviennent du dossier importé lorsqu’ils sont disponibles. |

Un nouvel envoi pour le même patient et la même date met à jour les champs transmis.
Pour `mesures` et `biologie`, seules les variables envoyées sont mises à jour.
L’alerte de cette journée conserve le même identifiant si le score reste à 4 points ou plus.

### Réponse à exploiter

L’extrait suivant correspond à la requête de test avec les CSV fournis et une base de saisies vide.

```json
{
  "id_patient": 1001,
  "date": "2026-12-02",
  "post_greffe": true,
  "score_risque": 8.05,
  "niveau_risque": "eleve",
  "alerte": {
    "id_alerte": "AL-1001-20261202",
    "niveau_risque": "eleve",
    "score_risque": 8.05
  }
}
```

| Champ de la réponse | Utilisation par le Front |
|---|---|
| `score_risque`, `niveau_risque` | Afficher le score en points et le niveau renvoyé (`faible`, `modere`, `eleve`, `critique`, `non_calculable`). Le score vaut `null` pour `non_calculable`. |
| `anomalies`, `motifs` | Présenter les signaux détectés. Chaque anomalie indique entre autres `variable`, `valeur`, `methode`, `severite` et `message`. |
| `post_greffe`, `date_greffe`, `jours_depuis_greffe` | Indiquer la phase et la greffe utilisées pour le calcul. La date de greffe et le nombre de jours valent `null` avant la première greffe connue. |
| `alerte` | Objet dès 4 points, avec notamment `id_alerte`, `niveau_risque`, `motifs` et `action_suggeree`. La valeur `null` indique une journée sans alerte, y compris si le score est non calculable. |

`200` signifie que la saisie est enregistrée et le résultat disponible. En cas de
`400` (saisie invalide ou patient inconnu), `404` (route inconnue) ou `415` (type de corps
incorrect), le champ JSON `erreur` donne la raison à afficher ou à journaliser.

## Demander un rendez-vous

Le Front peut envoyer une demande et consulter son statut via la même API locale
(`python3 api_saisies.py`). Le backend de l’application fournit `id_patient`
à partir de la session authentifiée.

```bash
curl http://127.0.0.1:8000/rendez-vous \
  -H 'Content-Type: application/json' \
  -d '{"id_patient":1001,"date_souhaitee":"2027-01-08T14:30:00+01:00","motif":"Consultation de suivi"}'

curl 'http://127.0.0.1:8000/rendez-vous?id_patient=1001'
```

Choisissez une `date_souhaitee` dans le futur, au format ISO 8601 avec fuseau
horaire (`+01:00`, `+02:00` ou `Z`, selon la date et l’heure choisies). Le `motif`
est facultatif et limité à 250 caractères.

| Requête | Résultat |
|---|---|
| `POST /rendez-vous` | `201` pour une nouvelle demande. La réponse contient `id_rendez_vous`, `id_patient`, `date_souhaitee` en UTC, `motif`, `statut: "en_attente"` et `cree_le`. Renvoyer le même créneau pour le même patient renvoie la demande existante avec `200`. |
| `GET /rendez-vous?id_patient=1001` | `200` avec `{"rendez_vous": [...]}`, triés par date souhaitée. La liste est vide pour un patient sans demande. |

Une demande invalide renvoie `400` et un champ `erreur`. Les demandes sont stockées
dans la même base SQLite que les saisies patient. La consultation des disponibilités
et la confirmation du rendez-vous restent à développer.

## Partager les résultats avec les autres groupes

| Groupe | Données à fournir ou à récupérer |
|---|---|
| Front-End | La réponse de `POST /saisies` fournit le résultat immédiat de la journée saisie. L’export [alertes_front.json](sorties/alertes_front.json) contient la synthèse `patients[]` et les `alertes[]` du dernier calcul groupé. |
| Infrastructure / données | Placer les [cinq CSV attendus](backend_anomalies/chargement.py) dans [`csv/`](csv/) avec un `id_patient` commun aux tables. Les saisies du prototype sont stockées dans `saisies.sqlite3`. L’option `--db` de l’API permet de choisir ce fichier. |
| Analyse / validation | Consulter `anomalies.csv` pour les signaux détaillés, `risques_par_visite.csv` pour le calcul par visite et `alertes.csv` pour les alertes et leurs motifs. |

Pour produire des exports qui incluent les saisies enregistrées, relancez le calcul groupé
avec la même base que celle utilisée par l’API.

```bash
python3 main.py --saisies saisies.sqlite3
```

## Structure

| Fichier | Rôle |
|---|---|
| `backend_anomalies/config.py` | Tous les seuils et pondérations (à ajuster ici, pas dans le code) |
| `backend_anomalies/chargement.py` | Lecture des CSV → une ligne par visite (biologie + constantes + contexte greffe) |
| `backend_anomalies/detection_anomalies.py` | Les 3 méthodes de détection |
| `backend_anomalies/evaluation_risques.py` | Score de risque, niveaux, alertes, synthèse par patient, export JSON |
| `backend_anomalies/saisies.py` | Enregistrement des saisies et recalcul immédiat pour le patient |
| `backend_anomalies/rendez_vous.py` | Création et consultation des demandes de rendez-vous |
| `api_saisies.py` | Points d’entrée HTTP pour les saisies patient et les rendez-vous |
| `main.py` | Pipeline complet |
| `tests/` | Tests unitaires et exécution complète sur les CSV fournis |

## 1. Détection d'anomalies

1. **Seuils du prototype** pour le potassium, le sodium, l'hémoglobine, les leucocytes, la glycémie,
   albuminurie, température, tension, DFG (seulement après une greffe : un DFG bas est
   attendu chez un patient dialysé), tacrolémie (seulement après une greffe, cible 5-15 ng/mL).
   Sévérité : `leger` (juste hors norme), `modere`, `critique`.
2. **Tendances propres au patient** calculées à partir des visites antérieures
   de la même phase. Chaque greffe ouvre une nouvelle phase.
   - créatinine +25 % par rapport à la médiane de ses 3 dernières visites (critique à +50 % après greffe) ;
   - DFG −25 % (critique à −40 %) ;
   - prise de poids ≥ 2 kg en 14 jours (rétention hydrique) ;
   - z-score robuste (médiane/MAD) ≥ 3,5 : valeur inhabituelle **pour ce patient**,
     même si elle reste dans les normes.
3. **Isolation Forest** (scikit-learn) compare les profils de mesures à ceux des
   trimestres précédents, séparément avant et après greffe. Le modèle est ajusté
   à partir de 30 visites de référence avec au moins deux valeurs renseignées.
   Le seuil de 3 % s'applique à l'historique d'entraînement. Une visite reçoit
   un score multivarié si au moins deux variables du modèle y sont renseignées.

Une anomalie de seuil de même sens dont l'écart à la borne et la sévérité
n'augmentent pas par rapport à la visite précédente est marquée `persistant`.
Le score réduit le poids des signaux légers ou modérés persistants. Un signal
critique récurrent compte toujours pour 5 points.

## 2. Évaluation des risques et alertes

```
signal = anomalies (poids le plus élevé par variable : léger 1, modéré 2, critique 5,
                    persistant 0,25 / 0,5 / 5)
       + Isolation Forest (1,5)
       + symptômes des 7 derniers jours (douleur du greffon 3, baisse de diurèse 3, fièvre 2…)
       + combinaisons à risque :
           dysfonction du greffon + douleur/baisse de diurèse/fièvre → suspicion de rejet (+3)
           dysfonction du greffon + tacrolémie basse              → suspicion de rejet (+3)
           fièvre + leucocytes anormaux                           → infection (+2)
           tacrolémie haute + tremblements ou dysfonction         → toxicité (+2)
           prise de poids + œdèmes/dyspnée                        → rétention (+2)
score  = signal × (1 + contexte)   contexte : greffe depuis ≤ 90 j (+0,30), ≥ 5 mismatches HLA (+0,15),
                                   échec de greffe antérieur (+0,25), ABO non identique (+0,10)
```

Le contexte ne s'applique que s'il existe une anomalie biologique ou de constante :
le terrain seul ne déclenche pas d'alerte.
Les facteurs HLA et ABO sont ceux de la greffe la plus récente à la date de la visite.
Une visite sans mesure exploitable ni symptôme récent est `non_calculable`, avec
un score vide et sans alerte.

| Score | Niveau | Action suggérée |
|---|---|---|
| ≥ 13 | critique | Contacter le patient et prévenir l'équipe médicale sans délai |
| ≥ 8 | élevé | Revue par le néphrologue sous 24-48 h |
| ≥ 4 | modéré | Surveillance rapprochée |
| < 4 | faible | — |

## Sorties (`sorties/`)

- `anomalies.csv` : une ligne par anomalie (variable, valeur, référence, méthode, sévérité, catégorie, message)
- `risques_par_visite.csv` : score et détail des points pour chaque visite
- `alertes.csv` : visites de niveau modéré ou plus, avec motifs, action suggérée et identifiant stable `AL-<id_patient>-<AAAAMMJJ>`
- `synthese_patients.csv` : état actuel de chaque patient (niveau, tendance, alertes sur 90 j)
- `alertes_front.json` : `{"patients": [...], "alertes": [...]}`, à transmettre à l'équipe Front

## Limites

Le calcul applique le barème pédagogique de `config.py`. La validation clinique
des seuils, des pondérations et des actions reste à faire.

La spécification UC3/UC4 prévoit des seuils de glycémie selon le statut diabétique,
des cibles de tacrolémie selon l'ancienneté de greffe et le suivi des alertes lues ou
traitées. L'export actuel identifie les alertes par visite. Le suivi du traitement,
la déduplication par épisode et la conformité aux critères UC3/UC4 restent à vérifier
avec le Front et les données de profil correspondantes.
