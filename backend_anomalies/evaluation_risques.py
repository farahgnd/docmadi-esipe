"""Évaluation des risques et génération des alertes.

Pour chaque visite :
  signal = anomalies (pondérées par sévérité, 1 fois par variable)
         + symptômes signalés dans les jours précédents
         + combinaisons à risque (ex. créatinine en hausse + douleur du greffon)
  score  = signal x (1 + facteurs de contexte : greffe récente, HLA, échec antérieur),
           le contexte ne s'applique que s'il y a une anomalie biologique/constante.
Le score donne un niveau (faible / modéré / élevé / critique) ; une alerte
est créée à partir du niveau « modéré ».
"""
import json

import numpy as np
import pandas as pd

from . import config as C
from .detection_anomalies import VARIABLES_IFOREST

ORDRE_NIVEAU = {"faible": 0, "modere": 1, "eleve": 2, "critique": 3}
MESURES_SUIVIES = set(VARIABLES_IFOREST) | C.SEUILS.keys()
COLONNES_RISQUES = ["id_patient", "date", "statut_parcours", "post_greffe", "score_risque",
                   "niveau_risque", "pts_anomalies", "pts_iforest", "pts_symptomes",
                   "pts_combinaisons", "multiplicateur_contexte", "categories", "motifs",
                   "symptomes_recents", "facteurs_contexte"]

ACTIONS = {
    "critique": "Contacter le patient et prévenir l'équipe médicale sans délai",
    "eleve": "Revue par le néphrologue sous 24-48 h",
    "modere": "Surveillance rapprochée, à revoir à la prochaine consultation",
}


def niveau_risque(score: float) -> str:
    if pd.isna(score):
        return "non_calculable"
    for seuil, niveau in C.NIVEAUX_RISQUE:
        if score >= seuil:
            return niveau
    return "faible"


def _symptomes_recents(symptomes: pd.DataFrame, id_patient, date) -> list[str]:
    s = symptomes[(symptomes["id_patient"] == id_patient)
                  & (symptomes["date"] <= date)
                  & (symptomes["date"] >= date - pd.Timedelta(days=C.FENETRE_SYMPTOMES_JOURS))]
    return sorted(s["nom_symptome"].dropna().unique())


def _combinaisons(anomalies: pd.DataFrame, sympt: set, visite) -> list[tuple]:
    """Associations cliniquement plus inquiétantes que la somme des signaux."""
    combos = []
    seuils = anomalies.loc[anomalies["methode"] == "seuil"]
    variables_hors_seuil = set(seuils["variable"])
    tendances = set(anomalies.loc[anomalies["methode"] == "tendance", "variable"])
    dysfonction = bool(visite.post_greffe) and (
        bool({"creatinine", "dfg"} & tendances) or "dfg" in variables_hors_seuil)
    tacro = set(seuils.loc[seuils["variable"] == "tacrolemie", "categorie"])
    if dysfonction and sympt & {"douleur_site_greffon", "baisse_diurese", "fievre"}:
        combos.append((3, "suspicion_rejet", "dysfonction du greffon + symptômes évocateurs"))
    if dysfonction and "risque_rejet" in tacro:
        combos.append((3, "suspicion_rejet", "dysfonction du greffon + tacrolémie basse"))
    temperature = getattr(visite, "temperature", np.nan)
    fievre = "fievre" in sympt or (pd.notna(temperature) and temperature > C.SEUILS["temperature"]["haut"])
    if fievre and "leucocytes" in variables_hors_seuil:
        combos.append((2, "infection", "fièvre + leucocytes anormaux"))
    if "toxicite_tacrolimus" in tacro and ("tremblements" in sympt or dysfonction):
        combos.append((2, "toxicite_tacrolimus", "tacrolémie haute + signes de toxicité"))
    if "poids" in tendances and sympt & {"dyspnee_effort", "oedemes_membres_inferieurs"}:
        combos.append((2, "retention_hydrique", "prise de poids + œdèmes/dyspnée"))
    return combos


def _contexte(ctx_patient, visite) -> tuple[float, list[str]]:
    F = C.FACTEURS_CONTEXTE
    pts, raisons = 0.0, []
    if visite.post_greffe:
        jours = visite.jours_depuis_greffe
        hla = getattr(visite, "mismatches_hla", ctx_patient.mismatches_hla)
        abo = getattr(visite, "compatibilite_abo", ctx_patient.compatibilite_abo)
        if pd.notna(jours) and 0 <= jours <= F["greffe_recente_jours"]:
            pts += F["greffe_recente"]
            raisons.append(f"greffe récente (J{int(jours)})")
        if pd.notna(hla) and hla >= F["mismatch_hla_eleve"]:
            pts += F["mismatch_hla"]
            raisons.append(f"{int(hla)} incompatibilités HLA")
        if pd.notna(abo) and abo == "compatible_non_identique":
            pts += F["abo_non_identique"]
            raisons.append("ABO compatible non identique")
    if pd.notna(ctx_patient.greffe_anterieure_echec) and ctx_patient.greffe_anterieure_echec:
        pts += F["greffe_anterieure_echec"]
        raisons.append("échec de greffe antérieur")
    return pts, raisons


def evaluer_risques(visites, anomalies, scores_if, symptomes, ctx) -> pd.DataFrame:
    """Score de risque pour chaque visite."""
    anomalies = anomalies.copy()
    anomalies["poids"] = np.where(anomalies["persistant"],
                                  anomalies["severite"].map(C.POIDS_PERSISTANT),
                                  anomalies["severite"].map(C.POIDS_SEVERITE))
    par_visite = {k: g for k, g in anomalies.groupby(["id_patient", "date"])}
    if_flag = scores_if.set_index(["id_patient", "date"])
    mesures = sorted(MESURES_SUIVIES.intersection(visites.columns))
    avec_mesures = visites[mesures].notna().any(axis=1)
    if "tacrolemie" in visites:
        avec_mesures |= visites["post_greffe"] & visites["tacrolemie"].notna()

    lignes = []
    for v, mesure_disponible in zip(visites.itertuples(index=False), avec_mesures):
        cle = (v.id_patient, v.date)
        a = par_visite.get(cle)
        a_cli = a[a["methode"] != "isolation_forest"] if a is not None else None

        # 1 contribution par variable : la plus sévère
        pts_anom = 0.0
        cats, motifs = set(), []
        sympt = _symptomes_recents(symptomes, v.id_patient, v.date)
        combos = []
        if a_cli is not None and not a_cli.empty:
            pire = a_cli.sort_values("poids", ascending=False).drop_duplicates("variable")
            pts_anom = pire["poids"].sum()
            cats = set(a_cli["categorie"])
            motifs = [m + (" (déjà présent à la visite précédente)" if p else "")
                      for m, p in zip(pire["message"], pire["persistant"])]
            combos = _combinaisons(a_cli, set(sympt), v)

        pts_if = C.POIDS_IFOREST if bool(if_flag.loc[cle, "anomalie_iforest"]) else 0.0
        if pts_if:
            motifs.append("profil de valeurs atypique (Isolation Forest)")

        pts_sympt = sum(C.SYMPTOMES_POIDS.get(s, 0.5) for s in sympt)

        pts_combo = sum(c[0] for c in combos)
        cats |= {c[1] for c in combos}
        motifs += [c[2] for c in combos]

        signal = pts_anom + pts_if + pts_sympt + pts_combo
        pts_ctx, raisons_ctx = _contexte(ctx.loc[v.id_patient], v) if pts_anom else (0.0, [])
        score = round(signal * (1 + pts_ctx), 2)
        if not mesure_disponible and not sympt:
            score = np.nan
            motifs.append("aucune mesure exploitable ni symptôme renseigné")

        lignes.append({
            "id_patient": v.id_patient, "date": v.date,
            "statut_parcours": v.statut_parcours, "post_greffe": bool(v.post_greffe),
            "score_risque": score, "niveau_risque": niveau_risque(score),
            "pts_anomalies": pts_anom, "pts_iforest": pts_if, "pts_symptomes": pts_sympt,
            "pts_combinaisons": pts_combo, "multiplicateur_contexte": round(1 + pts_ctx, 2),
            "categories": sorted(cats), "motifs": motifs,
            "symptomes_recents": sympt, "facteurs_contexte": raisons_ctx,
        })
    return pd.DataFrame(lignes, columns=COLONNES_RISQUES)


def generer_alertes(risques: pd.DataFrame, niveau_min: str = "modere") -> pd.DataFrame:
    seuil = ORDRE_NIVEAU[niveau_min]
    al = risques[risques["niveau_risque"].map(ORDRE_NIVEAU) >= seuil].copy()
    al = al.sort_values(["date", "score_risque", "id_patient"],
                        ascending=[True, False, True]).reset_index(drop=True)
    al.insert(0, "id_alerte", [f"AL-{v.id_patient}-{v.date:%Y%m%d}" for v in al.itertuples()])
    al["action_suggeree"] = al["niveau_risque"].map(ACTIONS)
    return al[["id_alerte", "id_patient", "date", "niveau_risque", "score_risque",
               "categories", "motifs", "symptomes_recents", "facteurs_contexte",
               "action_suggeree"]]


def synthese_patients(risques: pd.DataFrame, ctx: pd.DataFrame,
                      fenetre_jours: int = 90) -> pd.DataFrame:
    """État de chaque patient à sa dernière visite + historique récent."""
    lignes = []
    score_max = f"score_max_{fenetre_jours}j"
    nombre_alertes = f"nb_alertes_{fenetre_jours}j"
    for pid, g in risques.groupby("id_patient"):
        g = g.sort_values("date")
        der = g.iloc[-1]
        recents = g[g["date"] >= der["date"] - pd.Timedelta(days=fenetre_jours)]
        scores_prec = recents["score_risque"].iloc[:-1].dropna()
        tendance = "stable" if pd.notna(der["score_risque"]) else None
        if tendance and not scores_prec.empty:
            diff = der["score_risque"] - scores_prec.mean()
            tendance = "hausse" if diff >= 2 else "baisse" if diff <= -2 else "stable"
        lignes.append({
            "id_patient": pid,
            "statut_parcours": ctx.loc[pid, "statut_parcours"],
            "centre_hospitalier": ctx.loc[pid, "centre_hospitalier"],
            "derniere_visite": der["date"].date().isoformat(),
            "score_actuel": der["score_risque"],
            "niveau_actuel": der["niveau_risque"],
            score_max: recents["score_risque"].max(),
            nombre_alertes: int((recents["niveau_risque"].map(ORDRE_NIVEAU) > 0).sum()),
            "tendance": tendance,
            "motifs_actuels": der["motifs"],
        })
    out = pd.DataFrame(lignes, columns=["id_patient", "statut_parcours", "centre_hospitalier",
                                       "derniere_visite", "score_actuel", "niveau_actuel",
                                       score_max, nombre_alertes, "tendance", "motifs_actuels"])
    out["_o"] = out["niveau_actuel"].map(ORDRE_NIVEAU)
    return out.sort_values(["_o", "score_actuel"], ascending=False).drop(columns="_o") \
              .reset_index(drop=True)


def enregistrements_json(table: pd.DataFrame) -> list[dict]:
    d = table.copy()
    for c in d.columns:
        if pd.api.types.is_datetime64_any_dtype(d[c]):
            d[c] = d[c].dt.strftime("%Y-%m-%d")
    return json.loads(d.to_json(orient="records", force_ascii=False))


def exporter_json(alertes: pd.DataFrame, synthese: pd.DataFrame, chemin) -> None:
    """Format prêt à être consommé par le Front."""
    data = {"patients": enregistrements_json(synthese), "alertes": enregistrements_json(alertes)}
    with open(chemin, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
