// Traitement du patient (UC12) et confirmation des prises (UC13) : contrat P6 et P7.
// Monté dans le routeur patient (req.idPatient est déjà connu).
//   GET  /api/patient/traitements -> médicaments en cours + prises du jour
//   POST /api/patient/prises/:id  { prise? } -> « J'ai pris » (ou annulation le même jour)
const express = require('express');
const db = require('./db');
const { journaliser } = require('./auth');
const { FUSEAU, aujourdhui } = require('./saisies');

const AVANCE_MAX_H = 2; // on ne confirme pas une prise plus de 2 h avant l'heure prévue

// Lignes de traitement en cours : pour chaque médicament, l'ordonnance la plus récente.
const REQ_TRAITEMENT = `
  SELECT DISTINCT ON (c.id_medicament)
         c.id_prescription, c.id_medicament, c.posologie, c.frequence, c.horaires,
         md.nom, md.substance_active, md.forme, to_char(p.date_prescription, 'YYYY-MM-DD') AS date_prescription,
         m.prenom, m.nom AS medecin_nom
  FROM prescription p
  JOIN contenir c ON c.id_prescription = p.id_prescription
  JOIN medicament md ON md.id_medicament = c.id_medicament
  JOIN medecin m ON m.id_medecin = p.id_medecin
  WHERE p.id_patient = $1
  ORDER BY c.id_medicament, p.date_prescription DESC, p.id_prescription DESC`;

// Crée (une seule fois) les prises du jour à partir des horaires. Idempotent.
async function genererPrisesDuJour(idPatient) {
  await db.query(
    `INSERT INTO prise_medicament (id_patient, id_prescription, id_medicament, heure_prevue)
     SELECT $1, t.id_prescription, t.id_medicament, ($2::date + h::time) AT TIME ZONE '${FUSEAU}'
     FROM (${REQ_TRAITEMENT}) t, unnest(string_to_array(t.horaires, ',')) AS h
     WHERE t.horaires IS NOT NULL
     ON CONFLICT (id_prescription, id_medicament, heure_prevue) DO NOTHING`,
    [idPatient, aujourdhui()]);
}

// Résumé pour l'accueil (P1) : { prevues, prises } du jour.
async function resumePrisesDuJour(idPatient) {
  await genererPrisesDuJour(idPatient);
  const { rows } = await db.query(
    `SELECT count(*)::int AS prevues, count(date_prise)::int AS prises FROM prise_medicament
     WHERE id_patient = $1 AND (heure_prevue AT TIME ZONE '${FUSEAU}')::date = $2`,
    [idPatient, aujourdhui()]);
  return rows[0];
}

// « 08:00,20:00 » -> « matin et soir » (si le médecin n'a pas écrit la fréquence).
function frequence(horaires) {
  if (!horaires) return null;
  const moments = horaires.split(',').map((h) => {
    const n = Number(h.slice(0, 2));
    if (n < 11) return 'matin';
    if (n < 15) return 'midi';
    if (n < 18) return 'après-midi';
    return 'soir';
  });
  return moments.length === 1 ? `1 fois par jour (${moments[0]})` : moments.join(' et ').replace(/ et (?=.* et )/g, ', ');
}

const versPrise = (r) => ({ id: r.id_prise, heurePrevue: r.heure_prevue, prise: r.date_prise !== null, priseLe: r.date_prise });

const router = express.Router();

// P6 — GET /api/patient/traitements
router.get('/traitements', async (req, res, next) => {
  try {
    await genererPrisesDuJour(req.idPatient);
    const [t, p] = await Promise.all([
      db.query(REQ_TRAITEMENT, [req.idPatient]),
      db.query(
        `SELECT id_prise, id_prescription, id_medicament, heure_prevue, date_prise FROM prise_medicament
         WHERE id_patient = $1 AND (heure_prevue AT TIME ZONE '${FUSEAU}')::date = $2 ORDER BY heure_prevue`,
        [req.idPatient, aujourdhui()]),
    ]);
    return res.json(t.rows.map((r) => ({
      medicamentId: r.id_medicament,
      nom: r.nom,
      substanceActive: r.substance_active,
      forme: r.forme,
      posologie: r.posologie,
      frequence: r.frequence || frequence(r.horaires),
      prescripteur: `Dr ${r.prenom} ${r.medecin_nom}`.trim(),
      datePrescription: r.date_prescription,
      prisesDuJour: p.rows
        .filter((x) => x.id_prescription === r.id_prescription && x.id_medicament === r.id_medicament)
        .map(versPrise),
    })));
  } catch (err) {
    return next(err);
  }
});

// P7 — POST /api/patient/prises/:id { prise? }
router.post('/prises/:id', async (req, res, next) => {
  const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : null;
  const prise = req.body?.prise === undefined ? true : req.body.prise;
  if (typeof prise !== 'boolean') return res.status(400).json({ error: 'Valeur « prise » invalide.' });
  try {
    // Seulement ses propres prises, d'aujourd'hui ou d'hier (oubli de confirmer le soir).
    const { rows } = await db.query(
      `SELECT id_prise, heure_prevue FROM prise_medicament
       WHERE id_prise = $1 AND id_patient = $2
         AND (heure_prevue AT TIME ZONE '${FUSEAU}')::date BETWEEN $3::date - 1 AND $3::date`,
      [id, req.idPatient, aujourdhui()]);
    if (!rows[0]) return res.status(404).json({ error: 'Prise introuvable.' });
    if (prise && new Date(rows[0].heure_prevue).getTime() - Date.now() > AVANCE_MAX_H * 3600 * 1000) {
      return res.status(400).json({ error: "La prise ne peut pas être confirmée plus de 2 h avant l'heure prévue." });
    }
    const { rows: [r] } = await db.query(
      `UPDATE prise_medicament SET date_prise = CASE WHEN $1 THEN COALESCE(date_prise, now()) END
       WHERE id_prise = $2 RETURNING id_prise, heure_prevue, date_prise`, [prise, id]);
    await journaliser(req, Number(req.utilisateur.sub), 'prise_medicament', 'succes');
    const { heurePrevue, ...reponse } = versPrise(r); // eslint-disable-line no-unused-vars
    return res.json(reponse);
  } catch (err) {
    return next(err);
  }
});

// Observance déclarée dans l'application (B4, côté soignant) : prises confirmées / prises prévues,
// sur les 14 derniers jours au plus, à partir du premier jour où le patient a utilisé la page Traitement
// (avant, l'application ne peut rien savoir). Seules les prises dont l'heure est passée comptent.
// Renvoie null tant que le patient n'a jamais ouvert sa page Traitement.
async function observance(idPatient) {
  const { rows } = await db.query(
    `WITH debut AS (
       SELECT greatest(min((heure_prevue AT TIME ZONE '${FUSEAU}')::date), $2::date - 13) AS jour
       FROM prise_medicament WHERE id_patient = $1),
     prevues AS (
       SELECT count(*)::int AS n
       FROM debut, (${REQ_TRAITEMENT}) t,
            generate_series(debut.jour, $2::date, interval '1 day') g(jour),
            unnest(string_to_array(t.horaires, ',')) AS h
       WHERE t.horaires IS NOT NULL AND g.jour::date >= t.date_prescription::date
         AND (g.jour::date + h::time) AT TIME ZONE '${FUSEAU}' <= now()),
     prises AS (
       SELECT count(*)::int AS n FROM prise_medicament, debut
       WHERE id_patient = $1 AND date_prise IS NOT NULL AND heure_prevue <= now()
         AND (heure_prevue AT TIME ZONE '${FUSEAU}')::date >= debut.jour)
     SELECT to_char(debut.jour, 'YYYY-MM-DD') AS depuis, prevues.n AS prevues, prises.n AS prises
     FROM debut, prevues, prises`,
    [idPatient, aujourdhui()]);
  const r = rows[0];
  if (!r || !r.depuis) return null;
  const prises = Math.min(r.prises, r.prevues);
  return { depuis: r.depuis, prevues: r.prevues, prises, taux: r.prevues ? Math.round((100 * prises) / r.prevues) : null };
}

module.exports = { router, resumePrisesDuJour, observance };
