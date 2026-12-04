"""Chargement des CSV et construction d'une table « une ligne = une visite »."""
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
    tables = {k: pd.read_csv(d / f) for k, f in FICHIERS.items()}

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
