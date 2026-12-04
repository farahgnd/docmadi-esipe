"""Tests du backend à lancer avec python3 -m unittest discover -s tests -v."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

import numpy as np
import pandas as pd

from backend_anomalies.chargement import charger_brut, contexte_patients, table_visites
from backend_anomalies.detection_anomalies import (
    anomalies_seuils, anomalies_tendances, detecter_anomalies, marquer_persistance,
    scores_isolation_forest,
)
from backend_anomalies.evaluation_risques import (
    evaluer_risques, generer_alertes, niveau_risque, synthese_patients,
)
from main import DONNEES_PAR_DEFAUT as DATA, main


def visites_test(creat, k=None, post_greffe=True):
    n = len(creat)
    return pd.DataFrame({
        "id_patient": 1, "date": pd.date_range("2025-01-01", periods=n, freq="7D"),
        "creatinine": creat, "dfg": [50.0] * n, "potassium": k or [4.4] * n,
        "poids": [70.0] * n, "post_greffe": post_greffe, "statut_parcours": "greffe",
        "jours_depuis_greffe": 200, "tacrolemie": [8.0] * n,
    })


def risques_test(v, symptomes=()):
    a = marquer_persistance(anomalies_seuils(v), v)
    scores = v[["id_patient", "date"]].assign(anomalie_iforest=False)
    s = pd.DataFrame(symptomes, columns=["id_patient", "date", "nom_symptome"])
    s["date"] = pd.to_datetime(s["date"])
    ctx = pd.DataFrame({"mismatches_hla": [5], "greffe_anterieure_echec": [False],
                        "compatibilite_abo": ["compatible_non_identique"]}, index=[1])
    return evaluer_risques(v, a, scores, s, ctx)


class TestDetection(TestCase):
    def test_hyperkaliemie_critique(self):
        v = visites_test([120] * 4, k=[4.4, 5.6, 5.9, 6.4])
        a = anomalies_seuils(v)
        self.assertEqual(a.loc[a.variable == "potassium", "severite"].tolist(),
                         ["leger", "modere", "critique"])

    def test_hausse_creatinine_detectee_meme_si_les_visites_sont_desordonnees(self):
        v = visites_test([120, 118, 122, 121, 190]).iloc[::-1]
        a = anomalies_tendances(v)
        crea = a[(a.variable == "creatinine") & (a.methode == "tendance")]
        self.assertEqual(crea["severite"].tolist(), ["critique"])
        self.assertEqual(crea["categorie"].tolist(), ["fonction_greffon"])

    def test_patient_stable_sans_anomalie(self):
        v = visites_test([120, 121, 119, 120, 122, 121, 120])
        anomalies, _ = detecter_anomalies(v.drop(columns=["dfg", "poids"]))
        self.assertTrue(anomalies.empty)
        self.assertIn("persistant", anomalies)

    def test_persistance(self):
        v = visites_test([120] * 4, k=[5.8, 5.8, 5.9, 5.8])
        a = marquer_persistance(anomalies_seuils(v), v)
        self.assertEqual(a["persistant"].tolist(), [False, True, False, True])

    def test_references_reinitialisees_apres_la_greffe(self):
        v = visites_test([600, 580, 600, 620, 610, 120])
        v["post_greffe"] = [False] * 5 + [True]
        v["poids"] = [70.0] * 5 + [74.0]
        self.assertTrue(anomalies_tendances(v).loc[lambda a: a.date == v.date.iloc[-1]].empty)

    def test_isolation_forest_ignore_les_donnees_futures(self):
        v = visites_test(list(range(100, 145)))
        v["potassium"] = np.linspace(3.9, 5.5, len(v))
        scores = scores_isolation_forest(v.iloc[:41])
        self.assertTrue(scores["score_iforest"].notna().any())
        pd.testing.assert_frame_equal(scores, scores_isolation_forest(v).iloc[:41])


class TestRisques(TestCase):
    def test_niveaux(self):
        self.assertEqual([niveau_risque(x) for x in (0, 5, 9, 20)],
                         ["faible", "modere", "eleve", "critique"])

    def test_anomalie_critique_persistante_reste_eligible_a_une_alerte(self):
        risques = risques_test(visites_test([120, 120], k=[6.4, 6.4]))
        self.assertEqual(len(generer_alertes(risques)), 2)

    def test_pas_de_contexte_de_greffe_future(self):
        v = visites_test([120], k=[6.4], post_greffe=False)
        self.assertEqual(risques_test(v).loc[0, "multiplicateur_contexte"], 1.0)

    def test_hypothermie_et_leucocytes_ne_sont_pas_de_la_fievre(self):
        v = visites_test([120]).assign(temperature=35.0, leucocytes=12.0)
        s = [(1, v.date.iloc[0], None), (1, v.date.iloc[0], "fatigue")]
        r = risques_test(v, s).iloc[0]
        self.assertEqual(r["pts_combinaisons"], 0)
        self.assertEqual(r["symptomes_recents"], ["fatigue"])
        v["temperature"] = 38.6
        self.assertEqual(risques_test(v, s).loc[0, "pts_combinaisons"], 2)

    def test_dfg_bas_apres_greffe_et_tacrolemie_basse_sont_associes(self):
        v = visites_test([120]).assign(dfg=12.0, tacrolemie=4.0)
        self.assertEqual(risques_test(v).loc[0, "pts_combinaisons"], 3)

    def test_identifiant_inchange_avec_une_alerte_plus_ancienne(self):
        r = risques_test(visites_test([120, 120], k=[6.4, 6.8]))
        identifiant = generer_alertes(r.iloc[1:])["id_alerte"].iloc[0]
        self.assertEqual(generer_alertes(r)["id_alerte"].iloc[1], identifiant)

    def test_visite_sans_donnees_classees_non_calculable(self):
        v = visites_test([120]).drop(columns=["creatinine", "dfg", "potassium", "poids", "tacrolemie"])
        r = risques_test(v)
        self.assertEqual(r.loc[0, "niveau_risque"], "non_calculable")
        self.assertTrue(pd.isna(r.loc[0, "score_risque"]))
        self.assertTrue(generer_alertes(r).empty)


class TestPipeline(TestCase):
    def test_pipeline_complet(self):
        with TemporaryDirectory() as dossier:
            anomalies, risques, alertes, synthese = main(dossier_sorties=dossier)
            self.assertEqual(len(synthese), 100)
            self.assertEqual(len(risques), 2253)
            self.assertTrue(alertes["id_alerte"].is_unique)
            self.assertLessEqual(set(alertes["niveau_risque"]), {"modere", "eleve", "critique"})
            payload = json.loads((Path(dossier) / "alertes_front.json").read_text(encoding="utf-8"))
            self.assertEqual(len(payload["alertes"]), len(alertes))
            self.assertEqual(len(payload["patients"]), len(synthese))

    def test_pipeline_sans_visite(self):
        tables = charger_brut(DATA)
        ctx = contexte_patients(tables)
        tables["biologie"] = tables["biologie"].iloc[:0]
        tables["mesure"] = tables["mesure"].iloc[:0]
        visites = table_visites(tables)
        anomalies, scores = detecter_anomalies(visites)
        risques = evaluer_risques(visites, anomalies, scores, tables["symptome"], ctx)
        self.assertTrue(generer_alertes(risques).empty)
        self.assertTrue(synthese_patients(risques, ctx).empty)

    def test_chaque_visite_utilise_sa_greffe_la_plus_recente(self):
        tables = charger_brut(DATA)
        greffe = tables["greffe"].iloc[[0]].copy()
        patient = greffe["id_patient"].iat[0]
        origine = greffe["date_greffe"].iat[0]
        deuxieme = origine + pd.Timedelta(days=365)
        tables["greffe"] = pd.concat([greffe, greffe.assign(date_greffe=deuxieme, mismatches_hla=6)])
        dates = [origine - pd.Timedelta(days=1), origine, deuxieme]
        tables["biologie"] = pd.DataFrame({"id_patient": patient, "date": dates,
                                           "type_analyse": "potassium", "valeur": [6.4, 6.4, 6.4]})
        tables["mesure"] = tables["mesure"].iloc[:0]
        tables["symptome"] = tables["symptome"].iloc[:0]
        v = table_visites(tables)
        self.assertEqual(v["post_greffe"].tolist(), [False, True, True])
        self.assertEqual(v["date_greffe"].iloc[1:].tolist(), [origine, deuxieme])
        self.assertEqual(v["mismatches_hla"].iloc[1], greffe["mismatches_hla"].iat[0])
        self.assertEqual(v["mismatches_hla"].iloc[2], 6)
        ctx = contexte_patients(tables)
        a, scores = detecter_anomalies(v)
        r = evaluer_risques(v, a, scores, tables["symptome"], ctx)
        self.assertEqual(a["persistant"].tolist(), [False, False, False])
        self.assertIn("6 incompatibilités HLA", r["facteurs_contexte"].iloc[2])
