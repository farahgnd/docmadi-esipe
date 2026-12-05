// Appel du moteur de risque (C3, contrat M1) après une saisie du patient, puis écriture de l'alerte.
//
// Variables : RISK_ENGINE_URL (ex. http://127.0.0.1:8000) et MOTEUR_CLE (clé partagée, en-tête X-Cle-Interne).
// Sans RISK_ENGINE_URL, ou si le moteur ne répond pas en 5 s, la saisie reste enregistrée et l'analyse vaut null :
// elle ne bloque jamais le patient. La notification du patient est créée par genererRappels() (alertes récentes).
const db = require('./db');

const DELAI_MS = 5000;

// Niveau du moteur -> niveau de la table alerte (contrat P3).
const NIVEAU_ALERTE = { critique: 'critique', eleve: 'attention', modere: 'attention' };

// Ce que voit le patient : une phrase simple, jamais le score ni les motifs (écrits pour les soignants).
const ETAT_PATIENT = {
  alerte: 'Certaines valeurs sont inhabituelles. Votre équipe soignante a été prévenue.',
  a_surveiller: 'Certaines valeurs sont à surveiller. Votre équipe a été prévenue.',
  ok: 'Vos valeurs du jour sont dans les normes habituelles.',
  inconnu: "Votre état du jour s'affichera après l'analyse de votre saisie.",
};
const NIVEAU_PATIENT = { critique: 'alerte', eleve: 'a_surveiller', modere: 'a_surveiller', faible: 'ok' };
const CONSEIL = 'En cas de symptôme grave, appelez le 15.';

async function appelerMoteur(idPatient, date) {
  const url = process.env.RISK_ENGINE_URL;
  if (!url) return null;
  try {
    const r = await fetch(new URL('/analyse', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cle-Interne': process.env.MOTEUR_CLE || '' },
      body: JSON.stringify({ id_patient: idPatient, date }),
      signal: AbortSignal.timeout(DELAI_MS),
    });
    if (!r.ok) {
      console.warn(`[moteur] réponse ${r.status}`); // jamais de donnée de santé dans les journaux
      return null;
    }
    return await r.json();
  } catch (err) {
    console.warn(`[moteur] indisponible : ${err.name}`);
    return null;
  }
}

// Crée ou met à jour (même jour) l'alerte calculée ; une alerte déjà traitée n'est pas rouverte.
async function enregistrerAlerte(idPatient, a) {
  const niveau = NIVEAU_ALERTE[a.niveau_risque];
  if (!niveau || typeof a.id_alerte !== 'string') return;
  const motifs = Array.isArray(a.motifs) ? a.motifs.map(String) : [];
  const type = (Array.isArray(a.categories) && a.categories.length ? a.categories.join(', ') : 'risque').slice(0, 50);
  const message = [motifs.join(' ; ') || 'Profil de risque élevé', a.action_suggeree].filter(Boolean).join(' — ');
  await db.query(
    `INSERT INTO alerte (id_patient, id_medecin_traitant, type_alerte, message, niveau, source, score_risque, motifs, cle)
     VALUES ($1, (SELECT min(id_medecin) FROM suivre WHERE id_patient = $1), $2, $3, $4, 'moteur', $5, $6::jsonb, $7)
     ON CONFLICT (cle) DO UPDATE
       SET type_alerte = EXCLUDED.type_alerte, message = EXCLUDED.message, niveau = EXCLUDED.niveau,
           score_risque = EXCLUDED.score_risque, motifs = EXCLUDED.motifs
     WHERE alerte.statut <> 'traitee'`,
    [idPatient, type, message, niveau, Number.isFinite(a.score_risque) ? a.score_risque : null,
      JSON.stringify(motifs), a.id_alerte.slice(0, 40)]);
}

// Analyse la journée saisie ; renvoie ce que le patient doit voir, ou null si le moteur n'a pas répondu.
async function analyserSaisie(idPatient, date) {
  const resultat = await appelerMoteur(idPatient, date);
  if (!resultat) return null;
  if (resultat.alerte) await enregistrerAlerte(idPatient, resultat.alerte);
  const niveau = NIVEAU_PATIENT[resultat.niveau_risque] || 'inconnu';
  return { niveau, message: ETAT_PATIENT[niveau], conseil: CONSEIL };
}

module.exports = { analyserSaisie, ETAT_PATIENT };
