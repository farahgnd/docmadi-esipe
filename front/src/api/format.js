/** Mise en forme des données renvoyées par l'API (dates, libellés, badges). */

export function formatDate(d) {
  if (!d) return "—";
  const date = new Date(String(d).length === 10 ? `${d}T12:00:00` : d);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("fr-FR");
}

export function formatDateHeure(d) {
  if (!d) return "—";
  const date = new Date(d);
  return date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

/** "glomerulonephrite_IgA" -> "Glomerulonephrite IgA" ; "a|b" -> "A, b" */
export function libelle(v) {
  if (v === null || v === undefined || v === "") return "—";
  const t = String(v).replaceAll("|", ", ").replaceAll("_", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export const ANALYSES = {
  creatinine: "Créatinine", dfg: "DFG estimé", uree: "Urée", potassium: "Potassium", sodium: "Sodium",
  hemoglobine: "Hémoglobine", leucocytes: "Leucocytes", albuminurie_creatininurie: "Albuminurie / créatininurie",
  glycemie: "Glycémie", tacrolemie: "Tacrolémie",
};

export const MESURES = {
  pression_systolique: "Tension systolique", pression_diastolique: "Tension diastolique",
  temperature: "Température", poids: "Poids", imc: "IMC",
};

/** Badge de priorité : texte + couleur (la couleur ne porte jamais seule le sens). */
export const PRIORITE = {
  haute: { tone: "gold", label: "Haute" },
  moyenne: { tone: "cyan", label: "Moyenne" },
  basse: { tone: "grey", label: "Basse" },
  critique: { tone: "gold", label: "Critique" },
  attention: { tone: "cyan", label: "Attention" },
  info: { tone: "grey", label: "Info" },
};

export function formatHeure(d) {
  if (!d) return "—";
  return new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/** "2026-12-08T09:00:00Z" -> "mardi 8 décembre" (pour regrouper les créneaux par jour). */
export function formatJour(d) {
  if (!d) return "—";
  const t = new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Statut d'un rendez-vous : texte + couleur. */
export const STATUT_RDV = {
  demande: { tone: "cyan", label: "En attente" },
  prevu: { tone: "navy", label: "Confirmé" },
  refuse: { tone: "gold", label: "Refusé" },
  annule: { tone: "grey", label: "Annulé" },
  honore: { tone: "grey", label: "Honoré" },
  manque: { tone: "gold", label: "Manqué" },
};

/** Libellés des actions du journal d'accès (api : journaliser). */
export const ACTIONS_JOURNAL = {
  connexion: "Connexion", mot_de_passe_ok: "Mot de passe correct", double_authentification: "Code de connexion",
  deconnexion: "Déconnexion", consultation_dossier: "Consultation dossier", traitement_alerte: "Traitement d'une alerte",
  modification_compte: "Modification d'un compte", suspension_compte: "Suspension d'un compte",
  reactivation_compte: "Réactivation d'un compte", reinitialisation_mdp_admin: "Réinitialisation par l'admin",
  creation_compte_patient: "Création d'un patient", creation_compte_soignant: "Création d'un soignant",
  creation_compte_medecin: "Création d'un soignant", renvoi_invitation: "Renvoi d'invitation",
  activation_compte: "Activation du compte", demande_reinitialisation: "Mot de passe oublié",
  reinitialisation_mdp: "Nouveau mot de passe", demande_rdv: "Demande de rendez-vous", annulation_rdv: "Annulation de rendez-vous",
  acceptation_rdv: "Rendez-vous accepté", refus_rdv: "Rendez-vous refusé", saisie_patient: "Saisie du jour",
  prise_medicament: "Prise de médicament", export_journaux: "Export des journaux", envoi_message: "Message envoyé",
};
export const libelleAction = (a) => ACTIONS_JOURNAL[a] || libelle(a);

// Catégories des articles éducatifs (contrat E1).
export const CATEGORIES_CONTENU = {
  traitement: "Traitement",
  alimentation: "Alimentation",
  activite: "Activité physique",
  symptomes: "Symptômes",
  vie_quotidienne: "Vie quotidienne",
};
