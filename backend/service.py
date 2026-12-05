"""Service d'analyse du risque (C3), appelé par l'API Node après chaque saisie d'un patient.

    POST /analyse  {"id_patient": 1101, "date": "2026-12-05"}  -> score, niveau, anomalies, alerte éventuelle
    GET  /health                                               -> {"status": "ok", "database": "ok"}

Lit PostgreSQL à chaque appel (données toujours à jour, moins d'une seconde pour ~100 patients) avec
un compte en LECTURE SEULE (data_lecture) : le service n'écrit jamais. C'est l'API Node qui enregistre
l'alerte. Connexion : variables PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, PGSSLMODE.

Accès réservé à l'API : en-tête X-Cle-Interne égal à la variable MOTEUR_CLE (32 caractères au moins).
Lancer en local : uvicorn service:app --port 8000
"""
from __future__ import annotations

import hmac
import os
from datetime import date

import pandas as pd
import psycopg
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend_anomalies.chargement import charger_brut_pg
from backend_anomalies.saisies import _analyser

CLE = os.environ.get("MOTEUR_CLE", "")
if len(CLE) < 32:
    raise RuntimeError("MOTEUR_CLE doit contenir au moins 32 caractères.")

app = FastAPI(title="Moteur de risque Docmadi", docs_url=None, redoc_url=None, openapi_url=None)


def verifier_cle(x_cle_interne: str = Header(default="")) -> None:
    if not hmac.compare_digest(x_cle_interne.encode(), CLE.encode()):
        raise HTTPException(status_code=401, detail="Clé du moteur absente ou invalide.")


class Demande(BaseModel):
    id_patient: int = Field(gt=0)
    date: date


@app.get("/health")
def sante():
    try:
        with psycopg.connect("", connect_timeout=5) as connexion:
            connexion.execute("SELECT 1")
        return {"status": "ok", "database": "ok"}
    except psycopg.Error:
        return JSONResponse(status_code=503, content={"status": "degrade", "database": "indisponible"})


@app.post("/analyse", dependencies=[Depends(verifier_cle)])
def analyse(d: Demande):
    tables = charger_brut_pg("")
    jour = pd.Timestamp(d.date)
    if not tables["dossier"]["id_patient"].eq(d.id_patient).any():
        raise HTTPException(status_code=404, detail="Patient sans dossier médical.")
    du_jour = lambda t: (t["id_patient"].eq(d.id_patient) & t["date"].eq(jour)).any()  # noqa: E731
    if not any(du_jour(tables[nom]) for nom in ("mesure", "biologie", "symptome")):
        raise HTTPException(status_code=404, detail="Aucune donnée pour ce patient à cette date.")
    # Une journée avec seulement des symptômes doit aussi être analysée : table_visites() crée
    # une visite pour chaque couple (patient, date) de la table « saisie ».
    tables["saisie"] = pd.DataFrame({"id_patient": [d.id_patient], "date": [jour]})
    return _analyser(tables, d.id_patient, jour)
