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
