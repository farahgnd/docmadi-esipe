"""Rétablit les accents des libellés AFFICHÉS dans data/csv/*.csv.

Usage (depuis la racine du dépôt) :
    python -I data/corriger-accents.py            # applique les corrections
    python -I data/corriger-accents.py --verifier # n'écrit rien, liste ce qui changerait

Principes :
- table de correspondance explicite (fichier, colonne, ancienne valeur -> nouvelle) :
  aucune déduction automatique ;
- les codes techniques ne sont jamais modifiés (voir COLONNES_LAISSEES) ;
- réécriture en UTF-8 sans BOM, fins de ligne d'origine conservées ;
- avant d'écrire, le script vérifie que la relecture/réécriture du fichier d'origine
  redonne exactement les mêmes octets : seules les cellules corrigées changent ;
- idempotent : une seconde exécution ne modifie plus rien.

Après exécution, recopier dans backend/csv/ les 5 fichiers lus par le moteur
(04, 06, 09, 10, 11) pour qu'ils restent identiques à data/csv/.
"""
import csv
import io
import sys
from pathlib import Path

DOSSIER = Path(__file__).resolve().parent / "csv"

CENTRES = {
    "CHU Saint-Aurelien": "CHU Saint-Aurélien",
    "CHR Vallee-Claire": "CHR Vallée-Claire",
    "Hopital Universitaire Les Cedres": "Hôpital Universitaire Les Cèdres",
    "CHU Port-Meridien": "CHU Port-Méridien",
}

# Libellés en snake_case : le front les affiche via libelle() (« _ » -> espace),
# on garde donc la forme snake_case et on ajoute seulement les accents.
CAUSES = {
    "nephropathie_interstitielle_chronique": "néphropathie_interstitielle_chronique",
    "nephropathie_hereditaire_Alport": "néphropathie_héréditaire_Alport",
    "nephroangiosclerose_hypertensive": "néphroangiosclérose_hypertensive",
    "nephropathie_diabetique": "néphropathie_diabétique",
    "cause_indeterminee": "cause_indéterminée",
    "glomerulonephrite_IgA": "glomérulonéphrite_IgA",
    "polykystose_renale": "polykystose_rénale",
    "nephrite_lupique": "néphrite_lupique",
}

ALLERGIES = {
    "penicilline": "pénicilline",
    "produit_contraste_iode": "produit_contraste_iodé",
}

INFECTIONS = {
    "peritonite": "péritonite",
    "gastro_enterite": "gastro_entérite",
    "infection_catheter": "infection_cathéter",
}

COMPLICATIONS = {
    "toxicite_calcineurines": "toxicité_calcineurines",
    "hypertension_resistante": "hypertension_résistante",
    "anemie_post_greffe": "anémie_post_greffe",
    "stenose_artere_renale": "sténose_artère_rénale",
    "lymphocele": "lymphocèle",
    "diabete_post_greffe": "diabète_post_greffe",
    "hyperkaliemie_persistante": "hyperkaliémie_persistante",
    "lesion_cutanee_suspecte": "lésion_cutanée_suspecte",
}

MESSAGES_ALERTE = {
    "Hypertension resistante": "Hypertension résistante",
    "Hospitalisation non programmee": "Hospitalisation non programmée",
    "Anemie post greffe": "Anémie post greffe",
    "Stenose artere renale": "Sténose artère rénale",
    "Gastro enterite": "Gastro entérite",
    "Toxicite calcineurines": "Toxicité calcineurines",
    "Peritonite": "Péritonite",
    "Hyperkaliemie persistante": "Hyperkaliémie persistante",
}

# (fichier, colonne) -> table de correspondance
CORRECTIONS = {
    ("03_medecin.csv", "specialite"): {"nephrologie": "néphrologie"},
    ("04_dossier_medical.csv", "centre_hospitalier"): CENTRES,
    ("04_dossier_medical.csv", "cause_insuffisance_renale"): CAUSES,
    ("04_dossier_medical.csv", "allergies"): ALLERGIES,
    ("06_greffe.csv", "etablissement"): CENTRES,
    ("08_consultation.csv", "infection_signalee"): INFECTIONS,
    ("08_consultation.csv", "complication"): COMPLICATIONS,
    # aucune comparaison sur "umol/L" dans api/src ni backend/ (vérifié le 04/12/2026)
    ("11_resultat_biologique.csv", "unite"): {"umol/L": "µmol/L"},
    ("13_medicament.csv", "substance_active"): {
        "mycophenolate mofetil": "mycophénolate mofétil",
        "everolimus": "évérolimus",
        "belatacept": "bélatacept",
    },
    ("13_medicament.csv", "forme"): {"gelule": "gélule", "comprime": "comprimé"},
    ("16_alerte.csv", "message"): MESSAGES_ALERTE,
}

# Documentation : colonnes volontairement laissées telles quelles (codes techniques).
COLONNES_LAISSEES = {
    "04_dossier_medical.csv/antecedents": "code + libellé : le moteur cherche 'greffe_anterieure_echec' (chargement.py)",
    "04_dossier_medical.csv/statut_parcours": "code (CHECK SQL + moteur)",
    "08_consultation.csv/etat_general, episode_rejet, phase_parcours": "CHECK SQL",
    "06_greffe.csv/type_donneur, compatibilite_abo": "CHECK SQL",
    "07_dialyse.csv/type_dialyse": "CHECK SQL",
    "09_mesure.csv/type_mesure": "code moteur",
    "10_symptome.csv/nom_symptome": "code moteur (SYMPTOMES_POIDS)",
    "11_resultat_biologique.csv/type_analyse": "code moteur",
    "12_rendez_vous.csv/statut, 16_alerte.csv/niveau, statut": "CHECK SQL",
    "16_alerte.csv/type_alerte": "catégorie d'alerte (code)",
}


def fin_de_ligne(octets: bytes) -> str:
    return "\r\n" if b"\r\n" in octets else "\n"


def serialiser(lignes: list[list[str]], eol: str) -> bytes:
    tampon = io.StringIO()
    csv.writer(tampon, lineterminator=eol).writerows(lignes)
    return tampon.getvalue().encode("utf-8")


def traiter(fichier: str, corrections: dict[str, dict[str, str]], ecrire: bool) -> int:
    chemin = DOSSIER / fichier
    octets = chemin.read_bytes()
    if octets.startswith(b"\xef\xbb\xbf"):
        sys.exit(f"{fichier} : BOM inattendu, arrêt.")
    eol = fin_de_ligne(octets)
    lignes = list(csv.reader(io.StringIO(octets.decode("utf-8"), newline="")))
    if serialiser(lignes, eol) != octets:
        sys.exit(f"{fichier} : la réécriture ne reproduit pas l'original à l'identique, arrêt.")

    entete = lignes[0]
    total = 0
    for colonne, table in corrections.items():
        if colonne not in entete:
            sys.exit(f"{fichier} : colonne {colonne!r} absente, arrêt.")
        i = entete.index(colonne)
        n = 0
        for ligne in lignes[1:]:
            if ligne[i] in table:
                ligne[i] = table[ligne[i]]
                n += 1
        print(f"  {fichier:30} {colonne:28} {n:6} cellule(s)")
        total += n

    if total and ecrire:
        nouveau = serialiser(lignes, eol)
        if nouveau.count(eol.encode()) != octets.count(eol.encode()):
            sys.exit(f"{fichier} : nombre de lignes modifié, arrêt.")
        chemin.write_bytes(nouveau)
    return total


def main() -> None:
    ecrire = "--verifier" not in sys.argv[1:]
    par_fichier: dict[str, dict[str, dict[str, str]]] = {}
    for (fichier, colonne), table in CORRECTIONS.items():
        par_fichier.setdefault(fichier, {})[colonne] = table
    total = sum(traiter(f, c, ecrire) for f, c in par_fichier.items())
    print(f"{total} cellule(s) {'corrigée(s)' if ecrire else 'à corriger'}.")


if __name__ == "__main__":
    main()
