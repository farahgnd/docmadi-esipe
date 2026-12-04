// Accueil du patient et évolution de ses mesures : contrat P1 et P5 de docs/api-contrat.md.
// Monté dans le routeur patient (req.idPatient est déjà connu).
//   GET /api/patient/tableau-de-bord -> tout l'écran d'accueil en une requête
//   GET /api/patient/mesures?type&du&au -> points pour les graphiques de Results.jsx
const express = require('express');
const db = require('./db');
const { MESURES, FUSEAU, JOUR_MS, aujourdhui, lireDate, formater } = require('./saisies');
const { resumePrisesDuJour } = require('./traitements');

const router = express.Router();

// Phrases simples pour le patient (les messages d'alerte sont écrits pour les soignants).
const { MESSAGE_ALERTE, genererRappels } = require('./notifications');
const ETAT = {
  alerte: 'Certaines valeurs sont inhabituelles. Votre équipe soignante a été prévenue.',
  a_surveiller: 'Certaines valeurs sont à surveiller. Votre équipe a été prévenue.',
  ok: 'Vos valeurs du jour sont dans les normes habituelles.',
  inconnu: "Votre état du jour s'affichera après l'analyse de votre saisie.",
};

// P1 — GET /api/patient/tableau-de-bord
router.get('/tableau-de-bord', async (req, res, next) => {
  const jour = aujourdhui();
  try {
    await genererRappels(req.idPatient, Number(req.utilisateur.sub)); // crée aussi les prises du jour
    const [p, saisie, rdv, alertes, messages, prises, notifs] = await Promise.all([
      db.query('SELECT prenom FROM patient WHERE id_patient = $1', [req.idPatient]),
      db.query(
        `SELECT (EXISTS (SELECT 1 FROM symptome WHERE id_patient = $1 AND date_apparition = $2)
              OR EXISTS (SELECT 1 FROM mesure WHERE id_patient = $1 AND (date_mesure AT TIME ZONE '${FUSEAU}')::date = $2)) AS faite`,
        [req.idPatient, jour]),
      db.query(
        `SELECT r.id_rdv AS id, r.date_heure, r.statut, c.lieu, m.prenom, m.nom
         FROM rendez_vous r JOIN medecin m ON m.id_medecin = r.id_medecin
         LEFT JOIN creneau c ON c.id_creneau = r.id_creneau
         WHERE r.id_patient = $1 AND r.statut IN ('demande', 'prevu') AND r.date_heure > now()
         ORDER BY r.date_heure LIMIT 3`,
        [req.idPatient]),
      db.query(
        `SELECT id_alerte AS id, date_creation, niveau,
                (date_creation AT TIME ZONE '${FUSEAU}')::date = $2::date AS du_jour
         FROM alerte WHERE id_patient = $1 AND statut <> 'traitee'
         ORDER BY date_creation DESC LIMIT 20`,
        [req.idPatient, jour]),
      db.query('SELECT count(*)::int AS n FROM message WHERE id_destinataire = $1 AND date_lecture IS NULL', [Number(req.utilisateur.sub)]),
      resumePrisesDuJour(req.idPatient),
      db.query('SELECT count(*)::int AS n FROM notification WHERE id_user = $1 AND date_lecture IS NULL', [Number(req.utilisateur.sub)]),
    ]);

    // Tant que le moteur (C3) n'analyse pas chaque saisie, l'état du jour vient des alertes ouvertes du jour.
    const duJour = alertes.rows.filter((a) => a.du_jour).map((a) => a.niveau);
    let niveau = 'inconnu';
    if (duJour.includes('critique')) niveau = 'alerte';
    else if (duJour.includes('attention')) niveau = 'a_surveiller';

    return res.json({
      prenom: p.rows[0]?.prenom || '',
      etatDuJour: { niveau, date: jour, message: ETAT[niveau] },
      saisieDuJour: saisie.rows[0].faite,
      prochainsRdv: rdv.rows.map((r) => ({
        id: r.id, date: r.date_heure, lieu: r.lieu, medecin: `Dr ${r.prenom} ${r.nom}`.trim(), statut: r.statut,
      })),
      alertes: alertes.rows.map((a) => ({ id: a.id, date: a.date_creation, niveau: a.niveau, message: MESSAGE_ALERTE[a.niveau] })),
      prisesDuJour: prises,
      messagesNonLus: messages.rows[0].n,
      notificationsNonLues: notifs.rows[0].n,
    });
  } catch (err) {
    return next(err);
  }
});

// P5 — GET /api/patient/mesures?type=poids|tension|temperature|diurese&du&au
const UNITE = Object.fromEntries(MESURES.map((m) => [m.code, m.unite]));
const TYPES = { poids: ['poids'], temperature: ['temperature'], diurese: ['diurese'], tension: ['pression_systolique', 'pression_diastolique'] };

router.get('/mesures', async (req, res, next) => {
  const codes = TYPES[req.query.type];
  if (!codes) return res.status(400).json({ error: 'Type de mesure invalide.' });
  const au = req.query.au === undefined ? lireDate(aujourdhui()) : lireDate(req.query.au);
  const du = req.query.du === undefined ? (au === null ? null : au - 89 * JOUR_MS) : lireDate(req.query.du);
  if (du === null || au === null || du > au || au - du > 366 * JOUR_MS) return res.status(400).json({ error: 'Période invalide.' });
  try {
    // Les 500 points les plus récents de la période, rendus dans l'ordre chronologique.
    const { rows } = await db.query(
      `SELECT * FROM (
         SELECT date_mesure, type_mesure, valeur FROM mesure
         WHERE id_patient = $1 AND type_mesure = ANY($2)
           AND (date_mesure AT TIME ZONE '${FUSEAU}')::date BETWEEN $3 AND $4
         ORDER BY date_mesure DESC LIMIT $5) t
       ORDER BY date_mesure`,
      [req.idPatient, codes, formater(du), formater(au), codes.length * 500]);

    if (req.query.type !== 'tension') {
      return res.json({
        type: req.query.type,
        unite: UNITE[codes[0]],
        points: rows.map((r) => ({ date: r.date_mesure, valeur: Number(r.valeur) })),
      });
    }
    // Tension : systolique et diastolique relevées au même moment forment un seul point.
    const points = new Map();
    for (const r of rows) {
      const cle = r.date_mesure.toISOString();
      if (!points.has(cle)) points.set(cle, { date: r.date_mesure, systolique: null, diastolique: null });
      points.get(cle)[r.type_mesure === 'pression_systolique' ? 'systolique' : 'diastolique'] = Number(r.valeur);
    }
    return res.json({ type: 'tension', unite: 'mmHg', points: [...points.values()].slice(-500) });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
