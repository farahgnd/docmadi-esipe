"""Paramètres de l'algorithme (seuils, pondérations).

Les seuils sont des valeurs de référence usuelles, choisies pour un prototype
pédagogique : ils doivent être validés par un médecin avant toute utilisation réelle.
Tout est regroupé ici pour pouvoir les ajuster sans toucher au code.
"""

# --- Seuils absolus : (borne_basse, borne_haute) -> hors bornes = anomalie ---
# "critique" = seuil au-delà duquel l'anomalie est jugée grave.
SEUILS = {
    # biologie
    "potassium":   {"bas": 3.5, "haut": 5.5, "critique_bas": 3.0, "critique_haut": 6.0},
    "sodium":      {"bas": 135, "haut": 145, "critique_bas": 130, "critique_haut": 150},
    "hemoglobine": {"bas": 10.0, "haut": None, "critique_bas": 8.0, "critique_haut": None},
    "leucocytes":  {"bas": 4.0, "haut": 11.0, "critique_bas": 3.0, "critique_haut": 15.0},
    "glycemie":    {"bas": 3.9, "haut": 11.0, "critique_bas": 3.0, "critique_haut": 14.0},
    "albuminurie_creatininurie": {"bas": None, "haut": 300, "critique_bas": None, "critique_haut": 3000},
    "dfg":         {"bas": 15, "haut": None, "critique_bas": 10, "critique_haut": None},
    # constantes
    "temperature":          {"bas": 35.5, "haut": 38.0, "critique_bas": 35.0, "critique_haut": 38.5},
    "pression_systolique":  {"bas": 90, "haut": 160, "critique_bas": 85, "critique_haut": 180},
    "pression_diastolique": {"bas": 50, "haut": 100, "critique_bas": 45, "critique_haut": 110},
}

# Tacrolémie : uniquement pour les patients greffés (fenêtre thérapeutique)
TACROLEMIE = {"bas": 5.0, "haut": 15.0, "critique_bas": 3.0, "critique_haut": 20.0}

# --- Tendances intra-patient (comparaison à la référence personnelle) ---
NB_VISITES_REFERENCE = 3          # médiane des N dernières visites = référence
HAUSSE_CREATININE = 0.25          # +25 % -> suspicion de dysfonction du greffon
HAUSSE_CREATININE_CRITIQUE = 0.50
BAISSE_DFG = 0.25                 # -25 %
BAISSE_DFG_CRITIQUE = 0.40
PRISE_POIDS_KG = 2.0              # prise de poids rapide (rétention hydrique)
FENETRE_POIDS_JOURS = 14
Z_ROBUSTE = 3.5                   # |z| robuste (médiane/MAD) au-delà = valeur inhabituelle
MIN_HISTORIQUE_Z = 5              # nb mini de mesures pour calculer un z robuste

# --- Isolation Forest (détection multivariée) ---
IF_CONTAMINATION = 0.03
IF_SEED = 42
IF_MIN_VISITES = 30

# --- Symptômes ---
FENETRE_SYMPTOMES_JOURS = 7       # symptômes pris en compte autour d'une visite
SYMPTOMES_POIDS = {
    "douleur_site_greffon": 3, "baisse_diurese": 3, "fievre": 2, "dyspnee_effort": 2,
    "oedemes_membres_inferieurs": 2, "brulures_mictionnelles": 1, "vomissements": 2,
    "malaise": 2, "dialysat_trouble": 3, "douleur_site_catheter": 2, "tremblements": 1,
    "diarrhee": 1, "toux": 1, "nausees": 1, "fatigue": 0.5, "cephalees": 0.5,
}

# --- Score de risque ---
MARGE_LEGER = 0.10                # écart < 10 % de la largeur de la plage normale = léger
POIDS_SEVERITE = {"leger": 1, "modere": 2, "critique": 5}
# anomalie de seuil déjà présente à la visite précédente sans aggravation
POIDS_PERSISTANT = {**POIDS_SEVERITE, "leger": 0.25, "modere": 0.5}
POIDS_IFOREST = 1.5
# Le contexte MULTIPLIE le signal clinique : score = signal x (1 + somme des facteurs)
FACTEURS_CONTEXTE = {
    "greffe_recente_jours": 90, "greffe_recente": 0.30,  # 3 premiers mois post-greffe
    "mismatch_hla_eleve": 5, "mismatch_hla": 0.15,       # >= 5 incompatibilités HLA
    "greffe_anterieure_echec": 0.25,
    "abo_non_identique": 0.10,
}
NIVEAUX_RISQUE = [  # (score minimal, niveau)
    (13, "critique"), (8, "eleve"), (4, "modere"), (0, "faible"),
]
