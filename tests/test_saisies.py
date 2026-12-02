from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend_anomalies.chargement import charger_brut
from backend_anomalies.saisies import analyser_saisie, lire_saisies
from main import DONNEES_PAR_DEFAUT as DATA


class TestSaisies(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tables = charger_brut(DATA)
        cls.patient = int(cls.tables["greffe"]["id_patient"].iat[0])
        cls.patient_sans_greffe = int(cls.tables["dossier"].loc[
            lambda t: ~t["id_patient"].isin(cls.tables["greffe"]["id_patient"]), "id_patient"
        ].iat[0])

    def setUp(self):
        dossier = TemporaryDirectory()
        self.addCleanup(dossier.cleanup)
        self.bdd = Path(dossier.name) / "saisies.sqlite3"

    def saisir(self, **champs):
        saisie = {"id_patient": self.patient, "date": "2026-12-02", **champs}
        return analyser_saisie(self.tables, self.bdd, saisie)

    def test_saisie_post_greffe_declenche_le_calcul_et_une_alerte(self):
        result = self.saisir(mesures={"temperature": 39.0}, symptomes=["fievre"])
        self.assertTrue(result["post_greffe"])
        self.assertGreaterEqual(result["score_risque"], 7)
        self.assertTrue(any(a["variable"] == "temperature" for a in result["anomalies"]))
        self.assertEqual(result["alerte"]["date"], "2026-12-02")

    def test_saisie_de_symptomes_seuls_enregistre_une_visite(self):
        result = self.saisir(symptomes=["baisse_diurese", "fievre"])
        self.assertEqual(result["score_risque"], 5)
        self.assertEqual(result["niveau_risque"], "modere")
        self.assertIsNotNone(result["alerte"])

    def test_une_saisie_du_meme_jour_complete_et_corrige_l_existant(self):
        premier = self.saisir(mesures={"temperature": 39.0, "poids": 70.0})
        second = self.saisir(mesures={"pression_systolique": 185})
        self.assertEqual(second["alerte"]["id_alerte"], premier["alerte"]["id_alerte"])
        correction = self.saisir(mesures={"temperature": 36.8})
        self.assertFalse(any(a["variable"] == "temperature" for a in correction["anomalies"]))
        self.assertEqual(len(lire_saisies(self.bdd)), 1)
        self.assertEqual(lire_saisies(self.bdd)[0]["mesures"]["poids"], 70.0)

    def test_tendance_calculee_avec_les_saisies_precedentes(self):
        self.saisir(date="2026-11-25", biologie={"creatinine": 100})
        self.saisir(date="2026-11-28", biologie={"creatinine": 100})
        result = self.saisir(biologie={"creatinine": 150})
        tendances = [a for a in result["anomalies"] if a["methode"] == "tendance"]
        self.assertTrue(any(a["variable"] == "creatinine" and a["reference"] == 100
                            for a in tendances))

    def test_greffe_declaree_s_applique_a_partir_de_sa_date(self):
        apres = self.saisir(id_patient=self.patient_sans_greffe, date_greffe="2026-12-01",
                           biologie={"tacrolemie": 21})
        self.assertTrue(apres["post_greffe"])
        self.assertEqual(apres["date_greffe"], "2026-12-01")
        self.assertEqual(apres["jours_depuis_greffe"], 1)
        self.assertIsNotNone(apres["alerte"])
        avant = self.saisir(id_patient=self.patient_sans_greffe, date="2026-11-30",
                           biologie={"tacrolemie": 21})
        self.assertFalse(avant["post_greffe"])
        self.assertIsNone(avant["alerte"])

    def test_saisie_invalide_ou_patient_inconnu_ne_sont_pas_enregistres(self):
        for champs in ({"id_patient": "inconnu", "mesures": {"poids": 70}},
                       {"mesures": {"temperature": float("inf")}},
                       {"date_greffe": "2026-12-03"}):
            with self.subTest(champs=champs), self.assertRaises(ValueError):
                self.saisir(**champs)
        self.assertEqual(lire_saisies(self.bdd), [])
