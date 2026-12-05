"""Chargement des données (CSV ou PostgreSQL) et construction d'une table « une ligne = une visite »."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

FICHIERS = {
    "dossier": "04_dossier_medical.csv",
    "greffe": "06_greffe.csv",
    "mesure": "09_mesure.csv",
    "symptome": "10_symptome.csv",
    "biologie": "11_resultat_biologique.csv",
}
COLONNES_GREFFE = ["id_patient", "date_greffe", "type_donneur",
                   "compatibilite_abo", "mismatches_hla"]


def identifiant_patient(dossiers: pd.DataFrame, identifiant):
    """Retrouve l’identifiant du CSV à partir d’un entier ou d’une chaîne."""
    if type(identifiant) not in (str, int):
        return None
    cle = str(identifiant)
    return next((pid for pid in dossiers["id_patient"].tolist() if str(pid) == cle), None)


def charger_brut(dossier_data: str | Path) -> dict[str, pd.DataFrame]:
    d = Path(dossier_data)
    return _preparer({k: pd.read_csv(d / f) for k, f in FICHIERS.items()})


# Mêmes colonnes que les CSV (les tables PostgreSQL ont été conçues à partir d'eux).
# Seuls les patients qui ont un dossier médical sont lus : table_visites() l'exige.
# Les dates sont rendues en texte, comme dans les CSV ; l'heure des mesures est celle de Paris.
_AVEC_DOSSIER = "WHERE id_patient IN (SELECT id_patient FROM dossier_medical)"
REQUETES_PG = {
    "dossier": """SELECT id_dossier, id_patient, sexe, taille_cm, statut_parcours, centre_hospitalier,
                         cause_insuffisance_renale, antecedents, allergies,
                         date_inscription_liste::text AS date_inscription_liste
                  FROM dossier_medical""",
    "greffe": f"""SELECT id_greffe, id_patient, date_greffe::text AS date_greffe, type_donneur, etablissement,
                         groupe_sanguin_donneur, compatibilite_abo, hla_receveur, hla_donneur,
                         mismatches_hla, observations
                  FROM greffe {_AVEC_DOSSIER}""",
    "mesure": f"""SELECT id_mesure, id_patient, type_mesure, valeur::float8 AS valeur, unite,
                         to_char(date_mesure AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI:SS') AS date_mesure
                  FROM mesure {_AVEC_DOSSIER}""",
    "symptome": f"""SELECT id_symptome, id_patient, nom_symptome, description, intensite,
                           date_apparition::text AS date_apparition
                    FROM symptome {_AVEC_DOSSIER}""",
    "biologie": f"""SELECT id_resultat, id_patient, id_consultation, type_analyse, valeur::float8 AS valeur,
                           unite, date_prelevement::text AS date_prelevement
                    FROM resultat_biologique {_AVEC_DOSSIER}""",
}


def charger_brut_pg(dsn: str) -> dict[str, pd.DataFrame]:
    """Lit les 5 tables santé dans PostgreSQL (compte en lecture seule conseillé : data_lecture).

    Aucune donnée d'identité (nom, e-mail) n'est lue : seulement des identifiants de patient.
    """
    import psycopg  # importé ici : le mode CSV (tests, CI) n'en a pas besoin

    tables = {}
    with psycopg.connect(dsn, options="-c default_transaction_read_only=on") as connexion:
        for nom, requete in REQUETES_PG.items():
            with connexion.cursor() as cur:
                cur.execute(requete)
                colonnes = [c.name for c in cur.description]
                tables[nom] = pd.DataFrame(cur.fetchall(), columns=colonnes)
    for nom, champs in {"dossier": ["taille_cm"], "greffe": ["mismatches_hla"],
                        "symptome": ["intensite"], "biologie": ["id_consultation"]}.items():
        for champ in champs:
            tables[nom][champ] = pd.to_numeric(tables[nom][champ])
    return _preparer(tables)


def _preparer(tables: dict[str, pd.DataFrame]) -> dict[str, pd.DataFrame]:
    """Types et noms communs aux deux sources (CSV ou PostgreSQL)."""
    tables["mesure"]["date"] = pd.to_datetime(
        tables["mesure"]["date_mesure"].str[:10])
    tables["biologie"]["date"] = pd.to_datetime(tables["biologie"]["date_prelevement"])
    tables["symptome"]["date"] = pd.to_datetime(tables["symptome"]["date_apparition"])
    tables["greffe"]["date_greffe"] = pd.to_datetime(tables["greffe"]["date_greffe"])
    tables["dossier"]["date_inscription_liste"] = pd.to_datetime(
        tables["dossier"]["date_inscription_liste"])
    # le fichier appelle l'analyse "tacrolemie"
    tables["biologie"]["type_analyse"] = tables["biologie"]["type_analyse"].replace(
        {"tacrolimus": "tacrolemie"})
    for nom in ("mesure", "biologie"):
        tables[nom]["valeur"] = pd.to_numeric(tables[nom]["valeur"]).replace(
            [float("inf"), float("-inf")], float("nan"))
    return tables


def contexte_patients(tables: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Une ligne par patient : statut, greffe, facteurs de risque de fond."""
    dos = tables["dossier"][["id_patient", "sexe", "statut_parcours", "centre_hospitalier",
                             "cause_insuffisance_renale", "antecedents", "allergies"]]
    gr = tables["greffe"][COLONNES_GREFFE].dropna(subset=["date_greffe"])
    derniere = gr.sort_values("date_greffe").drop_duplicates("id_patient", keep="last")
    ctx = dos.merge(derniere, on="id_patient", how="left", validate="one_to_one")
    ctx["greffe_anterieure_echec"] = ctx["antecedents"].astype("string").str.contains(
        "greffe_anterieure_echec", regex=False, na=False)
    return ctx.set_index("id_patient")


def table_visites(tables: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Pivote biologie + constantes : une ligne par (patient, date)."""
    bio = tables["biologie"].pivot_table(index=["id_patient", "date"],
                                         columns="type_analyse", values="valeur",
                                         aggfunc="mean")
    mes = tables["mesure"].pivot_table(index=["id_patient", "date"],
                                       columns="type_mesure", values="valeur",
                                       aggfunc="mean")
    sources = [nom for nom in ("biologie", "mesure", "saisie") if nom in tables]
    cles = pd.concat([tables[nom][["id_patient", "date"]] for nom in sources])
    cles = pd.MultiIndex.from_frame(cles.dropna().drop_duplicates())
    visites = bio.join(mes, how="outer").reindex(cles).reset_index()
    visites.columns.name = None
    dossier = tables["dossier"].set_index("id_patient", verify_integrity=True)
    if not visites["id_patient"].isin(dossier.index).all():
        raise ValueError("Certaines visites n'ont pas de dossier patient correspondant.")
    visites["statut_parcours"] = visites["id_patient"].map(dossier["statut_parcours"])
    greffes = tables["greffe"][COLONNES_GREFFE].dropna(subset=["date_greffe"])
    if greffes.duplicated(["id_patient", "date_greffe"]).any():
        raise ValueError("Plusieurs greffes sont enregistrées le même jour pour un patient.")
    champs_greffe = ["date_greffe", "compatibilite_abo", "mismatches_hla"]
    if not visites.empty and not greffes.empty:
        visites = pd.merge_asof(visites.sort_values("date"),
                               greffes[["id_patient", *champs_greffe]].sort_values("date_greffe"),
                               by="id_patient", left_on="date", right_on="date_greffe")
    else:
        visites["date_greffe"] = pd.NaT
        visites["compatibilite_abo"] = None
        visites["mismatches_hla"] = float("nan")
    visites["post_greffe"] = visites["date_greffe"].notna()
    visites["jours_depuis_greffe"] = (visites["date"] - visites["date_greffe"]).dt.days
    return visites.sort_values(["id_patient", "date"]).reset_index(drop=True)
