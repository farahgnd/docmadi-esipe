"""Enregistre et liste les demandes de rendez-vous d’un patient."""
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from .chargement import identifiant_patient


CREER_TABLE = """
    CREATE TABLE IF NOT EXISTS rendez_vous (
        id_rendez_vous INTEGER PRIMARY KEY,
        id_patient TEXT NOT NULL,
        date_souhaitee TEXT NOT NULL,
        motif TEXT,
        statut TEXT NOT NULL DEFAULT 'en_attente',
        cree_le TEXT NOT NULL,
        UNIQUE (id_patient, date_souhaitee)
    )
"""
DATE_AVEC_FUSEAU = re.compile(
    r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{3}|\.\d{6})?)?"
    r"(?:Z|[+-]\d{2}:[0-5]\d)"
)


class RendezVousInvalide(ValueError):
    """Demande de rendez-vous invalide."""


def _patient(dossiers, identifiant):
    patient = identifiant_patient(dossiers, identifiant)
    if patient is None:
        raise RendezVousInvalide("Ce patient ne figure pas dans les dossiers chargés.")
    return patient


def _creneau(valeur):
    if not isinstance(valeur, str) or not DATE_AVEC_FUSEAU.fullmatch(valeur):
        raise RendezVousInvalide("date_souhaitee doit comprendre la date, l’heure et le fuseau horaire ISO 8601.")
    try:
        return datetime.fromisoformat(valeur.replace("Z", "+00:00")).astimezone(timezone.utc)
    except (ValueError, OverflowError):
        raise RendezVousInvalide("date_souhaitee ne correspond pas à une date et heure valides.") from None


def enregistrer_demande(dossiers, chemin, demande):
    """Renvoie la demande et indique si elle vient d’être créée."""
    if not isinstance(demande, dict) or set(demande) - {"id_patient", "date_souhaitee", "motif"}:
        raise RendezVousInvalide("La demande doit contenir id_patient, date_souhaitee et éventuellement motif.")
    patient = _patient(dossiers, demande.get("id_patient"))
    creneau = _creneau(demande.get("date_souhaitee"))
    motif = demande.get("motif")
    if motif is not None and (not isinstance(motif, str) or len(motif.strip()) > 250):
        raise RendezVousInvalide("Le motif doit être un texte de 250 caractères maximum.")
    motif = (motif.strip() or None) if motif is not None else None
    cle = (str(patient), creneau.isoformat())
    with closing(sqlite3.connect(chemin, timeout=30)) as connexion, connexion:
        connexion.row_factory = sqlite3.Row
        connexion.execute(CREER_TABLE)
        connexion.execute("BEGIN IMMEDIATE")
        precedente = connexion.execute(
            "SELECT * FROM rendez_vous WHERE id_patient = ? AND date_souhaitee = ?", cle).fetchone()
        if precedente is not None:
            return dict(precedente, id_patient=patient), False
        maintenant = datetime.now(timezone.utc)
        if creneau <= maintenant:
            raise RendezVousInvalide("La date souhaitée doit être dans le futur.")
        ajout = connexion.execute(
            "INSERT INTO rendez_vous (id_patient, date_souhaitee, motif, cree_le) VALUES (?, ?, ?, ?)",
            (*cle, motif, maintenant.isoformat(timespec="seconds")))
        ligne = connexion.execute(
            "SELECT * FROM rendez_vous WHERE id_rendez_vous = ?", (ajout.lastrowid,)).fetchone()
        return dict(ligne, id_patient=patient), True


def lister_demandes(dossiers, chemin, id_patient):
    """Renvoie les demandes du patient, triées par date souhaitée."""
    patient = _patient(dossiers, id_patient)
    if not Path(chemin).exists():
        return []
    with closing(sqlite3.connect(chemin, timeout=30)) as connexion:
        connexion.row_factory = sqlite3.Row
        table = connexion.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'rendez_vous'").fetchone()
        if table is None:
            return []
        demandes = connexion.execute(
            "SELECT * FROM rendez_vous WHERE id_patient = ? ORDER BY date_souhaitee", (str(patient),))
        return [dict(ligne, id_patient=patient) for ligne in demandes]
