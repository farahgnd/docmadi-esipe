"""Lance tout le pipeline : données -> anomalies -> risques -> alertes.

Usage :
    python3 main.py                  -> lit les CSV de csv/
    python3 main.py --source pg      -> lit PostgreSQL (variables PGHOST, PGDATABASE, PGUSER, PGPASSWORD…)
"""
import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

from backend_anomalies.chargement import charger_brut, charger_brut_pg, contexte_patients, table_visites
from backend_anomalies.detection_anomalies import detecter_anomalies
from backend_anomalies.evaluation_risques import (evaluer_risques, exporter_json,
                                                  generer_alertes, synthese_patients)
from backend_anomalies.saisies import appliquer_saisies, lire_saisies

DOSSIER_BACKEND = Path(__file__).resolve().parent
DONNEES_PAR_DEFAUT = DOSSIER_BACKEND / "csv"
SORTIES_PAR_DEFAUT = DOSSIER_BACKEND / "sorties"


def main(dossier_data=DONNEES_PAR_DEFAUT, dossier_sorties=SORTIES_PAR_DEFAUT, base_saisies=None, source="csv"):
    out = Path(dossier_sorties)
    out.mkdir(parents=True, exist_ok=True)

    # dsn vide : psycopg prend PGHOST, PGDATABASE, PGUSER, PGPASSWORD… dans l'environnement.
    tables = charger_brut_pg("") if source == "pg" else charger_brut(dossier_data)
    if base_saisies is not None:
        tables = appliquer_saisies(tables, lire_saisies(base_saisies))
    ctx = contexte_patients(tables)
    visites = table_visites(tables)
    print(f"{len(visites)} visites, {visites['id_patient'].nunique()} patients")

    anomalies, scores_if = detecter_anomalies(visites)
    risques = evaluer_risques(visites, anomalies, scores_if, tables["symptome"], ctx)
    alertes = generer_alertes(risques)
    synthese = synthese_patients(risques, ctx)

    exports = {"anomalies.csv": anomalies, "risques_par_visite.csv": risques,
               "alertes.csv": alertes, "synthese_patients.csv": synthese}
    with TemporaryDirectory(dir=out) as repertoire:
        temporaires = Path(repertoire)
        for nom, table in exports.items():
            table.to_csv(temporaires / nom, index=False)
        exporter_json(alertes, synthese, temporaires / "alertes_front.json")
        for nom in (*exports, "alertes_front.json"):
            (temporaires / nom).replace(out / nom)

    print(f"{len(anomalies)} anomalies détectées")
    print(anomalies.groupby(["methode", "severite"]).size().to_string())
    print("\nAlertes par niveau :")
    print(alertes["niveau_risque"].value_counts().to_string())
    print("\nNiveau actuel des patients :")
    print(synthese["niveau_actuel"].value_counts().to_string())
    return anomalies, risques, alertes, synthese


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, default=DONNEES_PAR_DEFAUT)
    p.add_argument("--sorties", type=Path, default=SORTIES_PAR_DEFAUT)
    p.add_argument("--source", choices=["csv", "pg"], default="csv",
                   help="csv (dossier --data) ou pg (base PostgreSQL désignée par les variables PG*)")
    p.add_argument("--saisies", type=Path, help="Base SQLite des saisies à inclure dans les exports")
    a = p.parse_args()
    main(a.data, a.sorties, a.saisies, a.source)
