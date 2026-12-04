from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend_anomalies.chargement import charger_brut
from backend_anomalies.rendez_vous import (
    RendezVousInvalide, enregistrer_demande, lister_demandes,
)
from backend_anomalies.saisies import lire_saisies
from main import DONNEES_PAR_DEFAUT


class TestRendezVous(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dossiers = charger_brut(DONNEES_PAR_DEFAUT)["dossier"]
        cls.patient, cls.autre_patient = cls.dossiers["id_patient"].tolist()[:2]

    def setUp(self):
        temporaire = TemporaryDirectory()
        self.addCleanup(temporaire.cleanup)
        self.base = Path(temporaire.name) / "saisies.sqlite3"
        self.creneau = (datetime.now(timezone.utc) + timedelta(days=7)).replace(microsecond=0)
        self.demande = {"id_patient": self.patient, "date_souhaitee": self.creneau.isoformat(),
                        "motif": "Consultation de suivi"}

    def test_creation_et_liste_par_patient(self):
        self.assertEqual(lister_demandes(self.dossiers, self.base, self.patient), [])
        demande, creee = enregistrer_demande(self.dossiers, self.base, self.demande)
        self.assertTrue(creee)
        self.assertEqual(demande["statut"], "en_attente")
        self.assertEqual(lister_demandes(self.dossiers, self.base, str(self.patient)), [demande])
        self.assertEqual(lister_demandes(self.dossiers, self.base, self.autre_patient), [])
        self.assertEqual(lire_saisies(self.base), [])

    def test_renvoi_du_meme_creneau_ne_cree_pas_de_doublon(self):
        demande, _ = enregistrer_demande(self.dossiers, self.base, self.demande)
        horaire_local = self.creneau.astimezone(timezone(timedelta(hours=1)))
        identique, creee = enregistrer_demande(self.dossiers, self.base, {
            **self.demande, "date_souhaitee": horaire_local.isoformat(),
        })
        self.assertFalse(creee)
        self.assertEqual(identique, demande)

    def test_rejet_des_demandes_invalides(self):
        for changements in (
            {"id_patient": "inconnu"},
            {"date_souhaitee": "2099-01-08T14:30"},
            {"date_souhaitee": "2020-01-08T14:30Z"},
            {"motif": "x" * 251},
        ):
            with self.subTest(changements=changements), self.assertRaises(RendezVousInvalide):
                enregistrer_demande(self.dossiers, self.base, {**self.demande, **changements})
        self.assertEqual(lister_demandes(self.dossiers, self.base, self.patient), [])
