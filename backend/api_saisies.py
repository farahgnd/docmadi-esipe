"""API locale de suivi patient et de prise de rendez-vous."""
import argparse
import json
from functools import partial
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from backend_anomalies.chargement import charger_brut
from backend_anomalies.rendez_vous import RendezVousInvalide, enregistrer_demande, lister_demandes
from backend_anomalies.saisies import SaisieInvalide, analyser_saisie
from main import DONNEES_PAR_DEFAUT, DOSSIER_BACKEND


class RequeteSaisie(BaseHTTPRequestHandler):
    def __init__(self, *args, dossier_data, base_saisies, **kwargs):
        self.dossier_data = dossier_data
        self.base_saisies = base_saisies
        super().__init__(*args, **kwargs)

    def _repondre(self, code, contenu):
        corps = json.dumps(contenu, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corps)

    def do_POST(self):
        if self.path not in {"/saisies", "/rendez-vous"}:
            self._repondre(404, {"erreur": "Route inconnue."})
            return
        if self.headers.get_content_type() != "application/json":
            self._repondre(415, {"erreur": "Envoyer un corps application/json."})
            return
        try:
            longueur = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            longueur = 0
        if not 0 < longueur <= 32_768:
            self._repondre(400, {"erreur": "Le corps de la saisie est vide ou dépasse 32 Kio."})
            return
        try:
            donnees = json.loads(self.rfile.read(longueur))
        except (ValueError, RecursionError):
            self._repondre(400, {"erreur": "Corps JSON invalide."})
            return
        try:
            tables = charger_brut(self.dossier_data)
            if self.path == "/saisies":
                resultat = analyser_saisie(tables, self.base_saisies, donnees)
                code = 200
            else:
                resultat, creee = enregistrer_demande(tables["dossier"], self.base_saisies, donnees)
                code = 201 if creee else 200
        except (SaisieInvalide, RendezVousInvalide) as exc:
            self._repondre(400, {"erreur": str(exc)})
            return
        self._repondre(code, resultat)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != "/rendez-vous":
            self._repondre(404, {"erreur": "Route inconnue."})
            return
        parametres = parse_qs(url.query, keep_blank_values=True)
        patients = parametres.get("id_patient", [])
        if set(parametres) != {"id_patient"} or len(patients) != 1:
            self._repondre(400, {"erreur": "Fournir un seul id_patient."})
            return
        try:
            dossiers = charger_brut(self.dossier_data)["dossier"]
            demandes = lister_demandes(dossiers, self.base_saisies, patients[0])
        except RendezVousInvalide as exc:
            self._repondre(400, {"erreur": str(exc)})
            return
        self._repondre(200, {"rendez_vous": demandes})


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--data", type=Path, default=DONNEES_PAR_DEFAUT)
    cli.add_argument("--db", type=Path, default=DOSSIER_BACKEND / "saisies.sqlite3")
    cli.add_argument("--port", type=int, default=8000)
    options = cli.parse_args()
    handler = partial(RequeteSaisie, dossier_data=options.data, base_saisies=options.db)
    with HTTPServer(("127.0.0.1", options.port), handler) as serveur:
        adresse = f"http://127.0.0.1:{serveur.server_port}"
        print(f"API locale sur {adresse}/saisies et {adresse}/rendez-vous", flush=True)
        try:
            serveur.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
