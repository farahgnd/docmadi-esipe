"""Détection d'anomalies sur les données physiologiques des patients.

Trois couches complémentaires :
  1. Règles de seuils cliniques (valeur hors des bornes de référence).
  2. Tendances intra-patient : on compare chaque visite à l'historique
     du même patient (hausse de créatinine, baisse du DFG, prise de poids,
     z-score robuste). Seul le passé est utilisé, comme en conditions réelles.
  3. Isolation Forest : repère les visites dont la combinaison de valeurs
     est inhabituelle, même si aucune valeur n'est hors seuil isolément.

Sortie : un DataFrame long, une ligne par anomalie détectée.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from . import config as C

COLONNES = ["id_patient", "date", "variable", "valeur", "reference", "methode",
            "severite", "categorie", "message"]

# variable -> (catégorie si trop bas, catégorie si trop haut)
CATEGORIES = {
    "potassium": ("electrolytes", "electrolytes"),
    "sodium": ("electrolytes", "electrolytes"),
    "hemoglobine": ("anemie", "anemie"),
    "leucocytes": ("infection", "infection"),
    "glycemie": ("metabolique", "metabolique"),
    "albuminurie_creatininurie": ("fonction_renale", "fonction_renale"),
    "dfg": ("fonction_renale", "fonction_renale"),
    "temperature": ("infection", "infection"),
    "pression_systolique": ("hemodynamique", "hemodynamique"),
    "pression_diastolique": ("hemodynamique", "hemodynamique"),
    "tacrolemie": ("risque_rejet", "toxicite_tacrolimus"),
    "creatinine": ("fonction_renale", "fonction_renale"),
    "uree": ("fonction_renale", "fonction_renale"),
    "poids": ("retention_hydrique", "retention_hydrique"),
}

VARIABLES_IFOREST = ["creatinine", "dfg", "uree", "potassium", "sodium", "hemoglobine",
                     "leucocytes", "glycemie", "temperature", "pression_systolique",
                     "pression_diastolique", "poids"]
RANG_SEVERITE = {"leger": 0, "modere": 1, "critique": 2}


def _ligne(v, var, valeur, ref, methode, severite, categorie, message):
    return {"id_patient": v.id_patient, "date": v.date, "variable": var,
            "valeur": valeur, "reference": ref, "methode": methode,
            "severite": severite, "categorie": categorie, "message": message}


# ---------------------------------------------------------------- 1. seuils
def _sev(critique, valeur, borne, s):
    """critique / modere / leger. « Léger » = écart à la borne inférieur à
    MARGE_LEGER x largeur de la plage normale (ou x la borne si plage ouverte)."""
    if critique:
        return "critique"
    plage = (s["haut"] - s["bas"]) if s["haut"] is not None and s["bas"] is not None \
        else abs(borne)
    return "leger" if abs(valeur - borne) <= C.MARGE_LEGER * plage + 1e-9 else "modere"


def _verifier_seuil(v, var, valeur, s):
    if pd.isna(valeur):
        return None
    bas_cat, haut_cat = CATEGORIES.get(var, ("autre", "autre"))
    if s["haut"] is not None and valeur > s["haut"]:
        crit = s["critique_haut"] is not None and valeur >= s["critique_haut"]
        return _ligne(v, var, valeur, s["haut"], "seuil",
                      _sev(crit, valeur, s["haut"], s), haut_cat,
                      f"{var} élevé : {valeur:g} (> {s['haut']:g})")
    if s["bas"] is not None and valeur < s["bas"]:
        crit = s["critique_bas"] is not None and valeur <= s["critique_bas"]
        return _ligne(v, var, valeur, s["bas"], "seuil",
                      _sev(crit, valeur, s["bas"], s), bas_cat,
                      f"{var} bas : {valeur:g} (< {s['bas']:g})")
    return None


def anomalies_seuils(visites: pd.DataFrame) -> pd.DataFrame:
    lignes = []
    for v in visites.itertuples(index=False):
        for var, s in C.SEUILS.items():
            # un DFG < 15 est attendu chez un patient dialysé en attente de greffe
            if var == "dfg" and not v.post_greffe:
                continue
            r = _verifier_seuil(v, var, getattr(v, var, np.nan), s)
            if r:
                if var == "dfg":
                    r["categorie"] = "fonction_greffon"
                lignes.append(r)
        if v.post_greffe:
            r = _verifier_seuil(v, "tacrolemie", getattr(v, "tacrolemie", np.nan),
                                C.TACROLEMIE)
            if r:
                lignes.append(r)
    return pd.DataFrame(lignes, columns=COLONNES)


# ------------------------------------------------- 2. tendances intra-patient
def anomalies_tendances(visites: pd.DataFrame) -> pd.DataFrame:
    lignes = []
    n = C.NB_VISITES_REFERENCE
    phases = "date_greffe" if "date_greffe" in visites else "post_greffe"
    visites = visites.sort_values("date").copy()
    for var in ("creatinine", "dfg", "poids"):
        if var not in visites:
            visites[var] = np.nan
    for _, g in visites.groupby(["id_patient", phases], sort=False, dropna=False):
        g = g.reset_index(drop=True)
        # référence = médiane des n visites précédentes (le passé seulement)
        ref_crea = g["creatinine"].shift(1).rolling(n, min_periods=2).median()
        ref_dfg = g["dfg"].shift(1).rolling(n, min_periods=2).median()

        for i, v in enumerate(g.itertuples(index=False)):
            greffon = bool(v.post_greffe)
            cat = "fonction_greffon" if greffon else "fonction_renale"
            if pd.notna(v.creatinine) and ref_crea[i] > 0:
                hausse = v.creatinine / ref_crea[i] - 1
                if hausse >= C.HAUSSE_CREATININE:
                    crit = hausse >= C.HAUSSE_CREATININE_CRITIQUE and greffon
                    lignes.append(_ligne(v, "creatinine", v.creatinine, round(ref_crea[i], 1),
                                         "tendance", "critique" if crit else "modere", cat,
                                         f"créatinine +{hausse:.0%} vs référence du patient "
                                         f"({ref_crea[i]:.0f} → {v.creatinine:.0f} µmol/L)"))

            if pd.notna(v.dfg) and ref_dfg[i] > 0:
                baisse = 1 - v.dfg / ref_dfg[i]
                if baisse >= C.BAISSE_DFG:
                    crit = baisse >= C.BAISSE_DFG_CRITIQUE and greffon
                    lignes.append(_ligne(v, "dfg", v.dfg, round(ref_dfg[i], 1), "tendance",
                                         "critique" if crit else "modere", cat,
                                         f"DFG -{baisse:.0%} vs référence du patient "
                                         f"({ref_dfg[i]:.0f} → {v.dfg:.0f})"))

            # prise de poids rapide : comparaison au poids le plus bas des 14 derniers jours
            if pd.notna(v.poids):
                fen = g[(g["date"] < v.date)
                        & (g["date"] >= v.date - pd.Timedelta(days=C.FENETRE_POIDS_JOURS))]
                if fen["poids"].notna().any():
                    p_min = fen["poids"].min()
                    if v.poids - p_min >= C.PRISE_POIDS_KG:
                        lignes.append(_ligne(v, "poids", v.poids, p_min, "tendance", "modere",
                                             "retention_hydrique",
                                             f"prise de poids de {v.poids - p_min:.1f} kg en "
                                             f"≤ {C.FENETRE_POIDS_JOURS} jours"))
        lignes += _zscores_patient(g)
    return pd.DataFrame(lignes, columns=COLONNES)


def _zscores_patient(g: pd.DataFrame) -> list[dict]:
    """z robuste = (x - médiane) / (1.4826 · MAD), calculé sur le passé du patient."""
    lignes = []
    for var in VARIABLES_IFOREST + ["tacrolemie"]:
        if var not in g or (var == "tacrolemie" and not g["post_greffe"].iat[0]):
            continue
        x = g[var]
        for i in range(C.MIN_HISTORIQUE_Z, len(g)):
            if pd.isna(x.iloc[i]):
                continue
            passe = x.iloc[:i].dropna()
            if len(passe) < C.MIN_HISTORIQUE_Z:
                continue
            med = passe.median()
            mad = 1.4826 * (passe - med).abs().median()
            if mad == 0:
                continue
            z = (x.iloc[i] - med) / mad
            if abs(z) >= C.Z_ROBUSTE:
                v = g.iloc[i]
                bas_cat, haut_cat = CATEGORIES.get(var, ("autre", "autre"))
                lignes.append(_ligne(v, var, x.iloc[i], round(med, 2), "zscore_patient",
                                     "modere", haut_cat if z > 0 else bas_cat,
                                     f"{var} inhabituel pour ce patient (z = {z:+.1f}, "
                                     f"médiane habituelle {med:g})"))
    return lignes


# ------------------------------------------------------- 3. Isolation Forest
def scores_isolation_forest(visites: pd.DataFrame, date_cible=None) -> pd.DataFrame:
    """Évalue chaque trimestre à partir des visites des trimestres précédents."""
    out = visites[["id_patient", "date"]].copy()
    scores = np.full(len(out), np.nan)
    drapeaux = np.zeros(len(out), dtype=bool)
    # L'index de travail correspond aux positions d'origine dans la sortie.
    ordre = visites.reset_index(drop=True).sort_values(["date", "id_patient"])
    dates = ordre["date"].dt.to_period("Q")
    cibles = ordre.index if date_cible is None else ordre.index[ordre["date"].eq(date_cible)]
    X = ordre.reindex(columns=VARIABLES_IFOREST).replace([np.inf, -np.inf], np.nan)
    for _, phase in ordre.groupby("post_greffe"):
        trimestres = dates.loc[phase.index]
        a_evaluer = trimestres.loc[trimestres.index.intersection(cibles)]
        for trimestre, courant in a_evaluer.groupby(a_evaluer).groups.items():
            historique = trimestres.index[trimestres < trimestre]
            train = X.loc[historique]
            train = train.loc[train.notna().sum(axis=1) >= 2].dropna(axis=1, how="all")
            test = X.loc[courant, train.columns]
            test = test.loc[test.notna().sum(axis=1) >= 2]
            if len(train) < C.IF_MIN_VISITES or test.empty:
                continue
            medianes = train.median()
            modele = IsolationForest(n_estimators=100, contamination=C.IF_CONTAMINATION,
                                     random_state=C.IF_SEED)
            modele.fit(train.fillna(medianes))
            valeurs = test.fillna(medianes)
            atypie = -modele.score_samples(valeurs)
            scores[test.index] = atypie
            drapeaux[test.index] = atypie > -modele.offset_
    out["score_iforest"] = scores
    out["anomalie_iforest"] = drapeaux
    return out


def anomalies_iforest(visites: pd.DataFrame, scores: pd.DataFrame) -> pd.DataFrame:
    flag = scores[scores["anomalie_iforest"]]
    lignes = [{"id_patient": r.id_patient, "date": r.date, "variable": "multivarie",
               "valeur": round(r.score_iforest, 3), "reference": np.nan,
               "methode": "isolation_forest", "severite": "modere", "categorie": "profil_atypique",
               "message": "combinaison de valeurs atypique (Isolation Forest)"}
              for r in flag.itertuples(index=False)]
    return pd.DataFrame(lignes, columns=COLONNES)


# ----------------------------------------------------------------- pipeline
def detecter_anomalies(visites: pd.DataFrame, scores=None) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Retourne (anomalies, scores_iforest_par_visite)."""
    if scores is None:
        scores = scores_isolation_forest(visites)
    parties = [anomalies_seuils(visites), anomalies_tendances(visites),
               anomalies_iforest(visites, scores)]
    non_vides = [partie for partie in parties if not partie.empty]
    anomalies = pd.concat(non_vides, ignore_index=True) if non_vides else parties[0]
    anomalies = marquer_persistance(anomalies, visites)
    anomalies = anomalies.sort_values(["id_patient", "date", "severite"]).reset_index(drop=True)
    return anomalies, scores


def marquer_persistance(anomalies: pd.DataFrame, visites: pd.DataFrame) -> pd.DataFrame:
    """Une anomalie de seuil déjà présente à la visite précédente, sans aggravation,
    est « persistante ». Le barème réduit le poids des anomalies légères et modérées
    persistantes."""
    a = anomalies.copy()
    if a.empty:
        return a.assign(persistant=False)
    phase = "date_greffe" if "date_greffe" in visites else "post_greffe"
    v = visites[["id_patient", "date", phase]].sort_values(["id_patient", "date"]).copy()
    v["date_prec"] = v.groupby(["id_patient", phase], dropna=False)["date"].shift(1)
    a = a.merge(v.drop(columns=phase), on=["id_patient", "date"], how="left", validate="many_to_one")
    seuils = a[a["methode"] == "seuil"][["id_patient", "date", "variable", "categorie",
                                         "severite", "valeur", "reference"]]
    prec = seuils.rename(columns={"date": "date_prec", "severite": "sev_prec",
                                  "valeur": "val_prec", "reference": "ref_prec"})
    a = a.merge(prec, on=["id_patient", "date_prec", "variable", "categorie"], how="left",
                validate="many_to_one")
    ecart = a["valeur"] - pd.to_numeric(a["reference"])
    ecart_prec = a["val_prec"] - a["ref_prec"]
    meme_sens = ecart * ecart_prec > 0
    pas_pire = (ecart.abs() <= ecart_prec.abs()) & (
        a["severite"].map(RANG_SEVERITE) <= a["sev_prec"].map(RANG_SEVERITE))
    a["persistant"] = (a["methode"] == "seuil") & a["sev_prec"].notna() & meme_sens & pas_pire
    return a.drop(columns=["date_prec", "sev_prec", "val_prec", "ref_prec"])
