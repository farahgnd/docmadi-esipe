"""Service d'analyse (C3) et lecture PostgreSQL (C2).

Le service est testé sans base : son chargeur PostgreSQL est remplacé par les CSV de csv/.
Le test de charger_brut_pg ne tourne que si MOTEUR_TEST_PG=1 (base locale Docker, compte data_lecture).
"""
import os
import unittest
from unittest import TestCase, mock

import pandas as pd

os.environ.setdefault("MOTEUR_CLE", "cle-de-test-du-moteur-0123456789abcdef")

from fastapi.testclient import TestClient  # noqa: E402

import service  # noqa: E402
from backend_anomalies.chargement import charger_brut, charger_brut_pg  # noqa: E402
from main import DONNEES_PAR_DEFAUT as DATA  # noqa: E402

CLE = {"X-Cle-Interne": os.environ["MOTEUR_CLE"]}


def tables_csv(_dsn=""):
    return charger_brut(DATA)


class ServiceAnalyse(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(service.app)
        t = charger_brut(DATA)
        fievre = t["mesure"][(t["mesure"]["type_mesure"] == "temperature") & (t["mesure"]["valeur"] >= 38.5)]
        cls.fievre = fievre.iloc[-1]
        # Un jour avec seulement des symptômes (aucune mesure ni biologie ce jour-là).
        avec_valeurs = set(zip(t["mesure"]["id_patient"], t["mesure"]["date"])) | set(
            zip(t["biologie"]["id_patient"], t["biologie"]["date"]))
        seuls = t["symptome"][[(p, d) not in avec_valeurs
                               for p, d in zip(t["symptome"]["id_patient"], t["symptome"]["date"])]]
        cls.symptomes_seuls = seuls.iloc[0] if len(seuls) else None

    def analyser(self, id_patient, jour, entetes=CLE):
        with mock.patch.object(service, "charger_brut_pg", tables_csv):
            return self.client.post("/analyse", json={"id_patient": int(id_patient), "date": jour}, headers=entetes)

    def test_cle_obligatoire(self):
        jour = f"{self.fievre['date']:%Y-%m-%d}"
        self.assertEqual(self.analyser(self.fievre["id_patient"], jour, {}).status_code, 401)
        self.assertEqual(self.analyser(self.fievre["id_patient"], jour, {"X-Cle-Interne": "mauvaise"}).status_code, 401)

    def test_fievre_detectee_avec_alerte(self):
        jour = f"{self.fievre['date']:%Y-%m-%d}"
        r = self.analyser(self.fievre["id_patient"], jour)
        self.assertEqual(r.status_code, 200, r.text)
        corps = r.json()
        self.assertEqual(corps["date"], jour)
        self.assertIn(corps["niveau_risque"], {"modere", "eleve", "critique"})
        self.assertTrue(any("temperature" in m for m in corps["motifs"]), corps["motifs"])
        self.assertIsNotNone(corps["alerte"])
        self.assertEqual(corps["alerte"]["id_alerte"], f"AL-{int(self.fievre['id_patient'])}-{jour.replace('-', '')}")

    def test_jour_avec_seulement_des_symptomes(self):
        if self.symptomes_seuls is None:
            self.skipTest("aucun jour avec seulement des symptômes dans le jeu fictif")
        jour = f"{self.symptomes_seuls['date']:%Y-%m-%d}"
        r = self.analyser(self.symptomes_seuls["id_patient"], jour)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["date"], jour, "la journée analysée est bien celle des symptômes")
        self.assertTrue(r.json()["symptomes_recents"])

    def test_patient_ou_jour_inconnu(self):
        self.assertEqual(self.analyser(999999, "2026-01-01").status_code, 404)
        self.assertEqual(self.analyser(self.fievre["id_patient"], "1990-01-01").status_code, 404)

    def test_entree_invalide(self):
        with mock.patch.object(service, "charger_brut_pg", tables_csv):
            r = self.client.post("/analyse", json={"id_patient": "abc", "date": "hier"}, headers=CLE)
        self.assertEqual(r.status_code, 422)

    def test_documentation_desactivee(self):
        self.assertEqual(self.client.get("/docs").status_code, 404)
        self.assertEqual(self.client.get("/openapi.json").status_code, 404)


@unittest.skipUnless(os.environ.get("MOTEUR_TEST_PG") == "1", "MOTEUR_TEST_PG=1 et une base locale sont requis")
class LecturePostgres(TestCase):
    def test_memes_colonnes_que_les_csv(self):
        pg, csv = charger_brut_pg(""), charger_brut(DATA)
        for nom in csv:
            self.assertEqual(list(pg[nom].columns), list(csv[nom].columns), nom)
        self.assertTrue(pd.api.types.is_datetime64_any_dtype(pg["mesure"]["date"]))
        self.assertFalse(pg["dossier"].empty)
