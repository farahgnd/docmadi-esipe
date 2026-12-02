"""Enregistre une saisie patient et analyse la journée correspondante."""
import json
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path
from sys import float_info

import pandas as pd

from .chargement import COLONNES_GREFFE, contexte_patients, identifiant_patient, table_visites
from .config import SYMPTOMES_POIDS
from .detection_anomalies import detecter_anomalies, scores_isolation_forest
from .evaluation_risques import enregistrements_json, evaluer_risques, generer_alertes


MESURES = {"poids", "temperature", "pression_systolique", "pression_diastolique"}
BIOLOGIE = {"creatinine", "dfg", "uree", "potassium", "sodium", "hemoglobine", "leucocytes",
            "glycemie", "albuminurie_creatininurie", "tacrolemie"}
CREER_TABLE = """
    CREATE TABLE IF NOT EXISTS saisies (
        id_patient TEXT NOT NULL,
        date TEXT NOT NULL,
        contenu TEXT NOT NULL,
        PRIMARY KEY (id_patient, date)
    )
"""


class SaisieInvalide(ValueError):
    """Une saisie qui ne respecte pas le format de l'API."""


def _date_iso(valeur, champ):
    try:
        saisie = date.fromisoformat(valeur)
    except (TypeError, ValueError):
        raise SaisieInvalide(f"{champ} doit être une date au format AAAA-MM-JJ.") from None
    if saisie.isoformat() != valeur:
        raise SaisieInvalide(f"{champ} doit être une date au format AAAA-MM-JJ.")
    if not pd.Timestamp.min.date() < saisie <= pd.Timestamp.max.date():
        raise SaisieInvalide(f"{champ} est hors de la plage de dates prise en charge.")
    return valeur


def _valider(saisie, tables):
    if not isinstance(saisie, dict):
        raise SaisieInvalide("La saisie doit être un objet JSON.")
    champs = {"id_patient", "date", "mesures", "biologie", "symptomes", "date_greffe"}
    if set(saisie) - champs:
        raise SaisieInvalide("La saisie contient des champs inconnus.")
    id_patient = identifiant_patient(tables["dossier"], saisie.get("id_patient"))
    if id_patient is None:
        raise SaisieInvalide("Ce patient ne figure pas dans les dossiers chargés.")
    resultat = {"id_patient": id_patient, "date": _date_iso(saisie.get("date"), "date")}

    for champ, variables in (("mesures", MESURES), ("biologie", BIOLOGIE)):
        valeurs = saisie.get(champ, {})
        if not isinstance(valeurs, dict) or set(valeurs) - variables:
            raise SaisieInvalide(f"{champ} contient des variables non prises en charge.")
        if any(type(x) not in (int, float) or not -float_info.max <= x <= float_info.max
               for x in valeurs.values()):
            raise SaisieInvalide(f"Les valeurs de {champ} doivent être des nombres finis.")
        if valeurs:
            resultat[champ] = valeurs

    if "symptomes" in saisie:
        symptomes = saisie["symptomes"]
        codes = set(SYMPTOMES_POIDS) | set(tables["symptome"]["nom_symptome"].dropna())
        if not isinstance(symptomes, list) or any(not isinstance(s, str) or s.strip() not in codes
                                                  for s in symptomes):
            raise SaisieInvalide("symptomes doit être une liste de codes de symptômes connus.")
        resultat["symptomes"] = sorted({s.strip() for s in symptomes})
    if "date_greffe" in saisie:
        greffe = _date_iso(saisie["date_greffe"], "date_greffe")
        if greffe > resultat["date"]:
            raise SaisieInvalide("La date de greffe doit précéder ou coïncider avec la date de saisie.")
        resultat["date_greffe"] = greffe

    if len(resultat) == 2:
        raise SaisieInvalide("Renseigner au moins une mesure, les symptômes ou une date de greffe.")
    return resultat


def _contenus(connexion):
    return [json.loads(contenu) for contenu, in connexion.execute(
        "SELECT contenu FROM saisies ORDER BY date, id_patient")]


def lire_saisies(chemin):
    if not Path(chemin).exists():
        return []
    with closing(sqlite3.connect(chemin)) as connexion:
        table = connexion.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'saisies'").fetchone()
        if table is None:
            return []
        return _contenus(connexion)


def appliquer_saisies(tables, saisies):
    """Ajoute les saisies à une copie des tables sources en mémoire."""
    if not saisies:
        return tables
    resultat = tables.copy()
    saisies = [(s, s["id_patient"], pd.Timestamp(s["date"])) for s in saisies]
    resultat["saisie"] = pd.DataFrame([(pid, jour) for _, pid, jour in saisies],
                                     columns=["id_patient", "date"])

    for champ, source, variable in (("mesures", "mesure", "type_mesure"),
                                    ("biologie", "biologie", "type_analyse")):
        cles = ["id_patient", "date", variable]
        colonnes = [*cles, "valeur"]
        lignes = [(pid, jour, nom, valeur) for s, pid, jour in saisies
                  for nom, valeur in s.get(champ, {}).items()]
        if lignes:
            nouvelles = pd.DataFrame(lignes, columns=colonnes)
            existantes = tables[source][colonnes].set_index(cles)
            existantes = existantes.loc[~existantes.index.isin(nouvelles.set_index(cles).index)]
            resultat[source] = pd.concat([existantes.reset_index(), nouvelles], ignore_index=True)

    symptomes = [(pid, jour, nom) for s, pid, jour in saisies for nom in s.get("symptomes", [])]
    if symptomes:
        colonnes = ["id_patient", "date", "nom_symptome"]
        nouveaux = pd.DataFrame(symptomes, columns=colonnes)
        resultat["symptome"] = pd.concat([tables["symptome"][colonnes], nouveaux], ignore_index=True)

    dates_greffe = {(pid, pd.Timestamp(s["date_greffe"])) for s, pid, _ in saisies if "date_greffe" in s}
    if dates_greffe:
        greffes = tables["greffe"][COLONNES_GREFFE]
        connues = set(zip(greffes["id_patient"], greffes["date_greffe"]))
        nouvelles = pd.DataFrame([(pid, jour, None, None, float("nan"))
                                  for pid, jour in sorted(dates_greffe - connues)],
                                 columns=COLONNES_GREFFE)
        if not nouvelles.empty:
            resultat["greffe"] = pd.concat([greffes, nouvelles], ignore_index=True)
    return resultat


def _analyser(tables, id_patient, jour):
    contexte = contexte_patients(tables)
    visites = table_visites(tables)
    passe_patient = visites.loc[visites["id_patient"].eq(id_patient) & visites["date"].le(jour)]
    scores = scores_isolation_forest(visites, date_cible=jour)
    anomalies, scores = detecter_anomalies(passe_patient, scores.loc[passe_patient.index])
    anomalies = anomalies[anomalies["date"].eq(jour)]
    visite = passe_patient.tail(1)
    risques = evaluer_risques(visite, anomalies, scores, tables["symptome"], contexte)
    alertes = enregistrements_json(generer_alertes(risques))
    greffe = enregistrements_json(visite[["date_greffe", "jours_depuis_greffe"]])[0]
    return {**enregistrements_json(risques)[0], **greffe, "anomalies": enregistrements_json(anomalies),
            "alerte": alertes[0] if alertes else None}


def analyser_saisie(tables, chemin, saisie):
    """Met à jour les champs fournis puis renvoie le résultat de la visite."""
    saisie = _valider(saisie, tables)
    cle = (str(saisie["id_patient"]), saisie["date"])
    with closing(sqlite3.connect(chemin, timeout=30)) as connexion, connexion:
        connexion.execute(CREER_TABLE)
        connexion.execute("BEGIN IMMEDIATE")
        row = connexion.execute("SELECT contenu FROM saisies WHERE id_patient = ? AND date = ?", cle).fetchone()
        precedente = json.loads(row[0]) if row else {}
        fusion = {**precedente, **saisie}
        for champ in ("mesures", "biologie"):
            if champ in precedente and champ in saisie:
                fusion[champ] = {**precedente[champ], **saisie[champ]}
        connexion.execute("""
            INSERT INTO saisies (id_patient, date, contenu) VALUES (?, ?, ?)
            ON CONFLICT (id_patient, date) DO UPDATE SET contenu = excluded.contenu
        """, (*cle, json.dumps(fusion, ensure_ascii=False)))
        actualisees = appliquer_saisies(tables, _contenus(connexion))
        return _analyser(actualisees, saisie["id_patient"], pd.Timestamp(saisie["date"]))
