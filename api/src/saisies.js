// Saisie du jour du patient (UC08 symptômes + UC09 mesures) : contrat P2 à P4 de docs/api-contrat.md.
// Monté dans le routeur patient (req.idPatient est déjà connu).
//   GET  /api/patient/referentiel -> listes de symptômes et de mesures
//   POST /api/patient/saisies     { date?, symptomes?, mesures? } -> une saisie par jour, complétée ou remplacée
//   GET  /api/patient/saisies     ?du&au -> historique court, pour pré-remplir le formulaire
const express = require('express');
const db = require('./db');
const { journaliser } = require('./auth');
const { analyserSaisie } = require('./risque');

// Codes du moteur de risque (backend/backend_anomalies/config.py, SYMPTOMES_POIDS).
// Libellés patients à valider par l'équipe médicale (piste C).
const SYMPTOMES = [
  ['fievre', 'Fièvre'],
  ['fatigue', 'Fatigue'],
  ['douleur_site_greffon', 'Douleur au niveau du greffon'],
  ['baisse_diurese', "Moins d'urine que d'habitude"],
  ['brulures_mictionnelles', 'Brûlures en urinant'],
  ['oedemes_membres_inferieurs', 'Jambes ou chevilles gonflées'],
  ['dyspnee_effort', "Essoufflement à l'effort"],
  ['nausees', 'Nausées'],
  ['vomissements', 'Vomissements'],
  ['diarrhee', 'Diarrhée'],
  ['malaise', 'Malaise'],
  ['tremblements', 'Tremblements'],
  ['toux', 'Toux'],
  ['cephalees', 'Maux de tête'],
  ['douleur_site_catheter', 'Douleur au niveau du cathéter'],
  ['dialysat_trouble', 'Liquide de dialyse trouble'],
].map(([code, libelle]) => ({ code, libelle }));
const CODES_SYMPTOMES = new Set(SYMPTOMES.map((s) => s.code));

const MESURES = [
  { code: 'poids', libelle: 'Poids', unite: 'kg', min: 20, max: 300, pas: 0.1 },
  { code: 'temperature', libelle: 'Température', unite: '°C', min: 34, max: 43, pas: 0.1 },
  { code: 'pression_systolique', libelle: 'Tension – systolique', unite: 'mmHg', min: 60, max: 260, pas: 1 },
  { code: 'pression_diastolique', libelle: 'Tension – diastolique', unite: 'mmHg', min: 30, max: 160, pas: 1 },
  { code: 'diurese', libelle: 'Diurèse', unite: 'mL/24 h', min: 0, max: 10000, pas: 10 },
];
const MESURE_PAR_CODE = Object.fromEntries(MESURES.map((m) => [m.code, m]));

const FUSEAU = 'Europe/Paris';
const JOUR_MS = 24 * 3600 * 1000;
const aujourdhui = () => new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU }).format(new Date());
// Date AAAA-MM-JJ réelle (refuse 2026-02-31), renvoyée en millisecondes UTC ou null.
function lireDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v ? null : t;
}
const formater = (t) => new Date(t).toISOString().slice(0, 10);
const nombre = (v, d) => String(Number(v)).replace('.', ',') + (d ? ` ${d}` : '');

// Vérifie le corps de POST /saisies. Renvoie { erreur } ou { saisie }.
function lireSaisie(body) {
  const auj = aujourdhui();
  const date = body?.date === undefined ? auj : body.date;
  const t = lireDate(date);
  if (t === null || t > lireDate(auj) || t < lireDate(auj) - 7 * JOUR_MS) return { erreur: 'Date invalide.' };

  let symptomes = null;
  if (body?.symptomes !== undefined && body.symptomes !== null) {
    const s = body.symptomes;
    if (typeof s !== 'object' || Array.isArray(s)) return { erreur: 'Symptômes invalides.' };
    const codes = s.codes === undefined ? [] : s.codes;
    if (!Array.isArray(codes) || codes.length > CODES_SYMPTOMES.size || new Set(codes).size !== codes.length) return { erreur: 'Symptômes invalides.' };
    const inconnu = codes.find((c) => !CODES_SYMPTOMES.has(c));
    if (inconnu !== undefined) return { erreur: `Symptôme inconnu : ${String(inconnu).slice(0, 50)}.` };
    const intensite = s.intensite === undefined || s.intensite === null ? null : s.intensite;
    if (intensite !== null && !(Number.isInteger(intensite) && intensite >= 0 && intensite <= 10)) return { erreur: "L'intensité doit être un entier entre 0 et 10." };
    if (codes.length && intensite === null) return { erreur: "Indiquez l'intensité de vos symptômes." };
    if (s.precisions !== undefined && s.precisions !== null && typeof s.precisions !== 'string') return { erreur: 'Précisions invalides.' };
    const precisions = (s.precisions || '').trim();
    if (precisions.length > 1000) return { erreur: 'Précisions : 1000 caractères au maximum.' };
    symptomes = { codes, intensite, precisions: precisions || null };
  }

  const mesures = {};
  if (body?.mesures !== undefined && body.mesures !== null) {
    if (typeof body.mesures !== 'object' || Array.isArray(body.mesures)) return { erreur: 'Mesures invalides.' };
    for (const [code, v] of Object.entries(body.mesures)) {
      if (v === null || v === '') continue; // champ laissé vide dans le formulaire
      const m = MESURE_PAR_CODE[code];
      if (!m) return { erreur: `Mesure inconnue : ${code.slice(0, 50)}.` };
      if (typeof v !== 'number' || !Number.isFinite(v) || v < m.min || v > m.max) {
        return { erreur: `${m.libelle} : valeur entre ${nombre(m.min)} et ${nombre(m.max, m.unite)}.` };
      }
      mesures[code] = v;
    }
  }
  if (mesures.pression_systolique !== undefined && mesures.pression_diastolique !== undefined
      && mesures.pression_systolique <= mesures.pression_diastolique) {
    return { erreur: 'La tension systolique doit être supérieure à la diastolique.' };
  }
  if (!symptomes && !Object.keys(mesures).length) return { erreur: 'Renseignez au moins un symptôme ou une mesure.' };
  return { saisie: { date, estAujourdhui: date === auj, symptomes, mesures } };
}

const router = express.Router();

// P2 — GET /api/patient/referentiel
router.get('/referentiel', (req, res) => res.json({ symptomes: SYMPTOMES, mesures: MESURES }));

// P3 — POST /api/patient/saisies
router.post('/saisies', async (req, res, next) => {
  const { erreur, saisie } = lireSaisie(req.body);
  if (erreur) return res.status(400).json({ error: erreur });
  const { date, estAujourdhui, symptomes, mesures } = saisie;
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    // Un second envoi le même jour remplace les symptômes du jour et chaque mesure renvoyée.
    if (symptomes) {
      await client.query('DELETE FROM symptome WHERE id_patient = $1 AND date_apparition = $2', [req.idPatient, date]);
      for (const code of symptomes.codes) {
        await client.query(
          `INSERT INTO symptome (id_patient, nom_symptome, description, intensite, date_apparition) VALUES ($1, $2, $3, $4, $5)`,
          [req.idPatient, code, symptomes.precisions, symptomes.intensite, date]);
      }
    }
    // Heure de la mesure : maintenant pour aujourd'hui, midi (heure de Paris) pour un jour passé.
    const quand = `CASE WHEN $5::boolean THEN now() ELSE ($4::date + time '12:00') AT TIME ZONE '${FUSEAU}' END`;
    for (const [code, valeur] of Object.entries(mesures)) {
      await client.query(
        `DELETE FROM mesure WHERE id_patient = $1 AND type_mesure = $2 AND (date_mesure AT TIME ZONE '${FUSEAU}')::date = $3`,
        [req.idPatient, code, date]);
      await client.query(
        `INSERT INTO mesure (id_patient, type_mesure, valeur, unite, date_mesure) VALUES ($1, $2, $3, $6, ${quand})`,
        [req.idPatient, code, valeur, date, estAujourdhui, MESURE_PAR_CODE[code].unite]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    return next(err);
  }
  client.release();
  await journaliser(req, Number(req.utilisateur.sub), 'saisie_patient', 'succes');
  // Analyse par le moteur de risque (C3) : si elle échoue, la saisie reste enregistrée et analyse vaut null.
  let analyse = null;
  try {
    analyse = await analyserSaisie(req.idPatient, date);
  } catch (err) {
    console.warn(`[moteur] alerte non enregistrée : ${err.code || err.name}`);
  }
  return res.status(201).json({
    date,
    enregistre: { symptomes: symptomes ? symptomes.codes.length : 0, mesures: Object.keys(mesures).length },
    analyse,
  });
});

// P4 — GET /api/patient/saisies?du&au
router.get('/saisies', async (req, res, next) => {
  const au = req.query.au === undefined ? lireDate(aujourdhui()) : lireDate(req.query.au);
  const du = req.query.du === undefined ? (au === null ? null : au - 13 * JOUR_MS) : lireDate(req.query.du);
  if (du === null || au === null || du > au || au - du > 366 * JOUR_MS) return res.status(400).json({ error: 'Période invalide.' });
  try {
    const [s, m] = await Promise.all([
      db.query(
        `SELECT to_char(date_apparition, 'YYYY-MM-DD') AS jour, nom_symptome, intensite, description
         FROM symptome WHERE id_patient = $1 AND date_apparition BETWEEN $2 AND $3 ORDER BY id_symptome`,
        [req.idPatient, formater(du), formater(au)]),
      db.query(
        `SELECT DISTINCT ON (jour, type_mesure) jour, type_mesure, valeur
         FROM (SELECT to_char(date_mesure AT TIME ZONE '${FUSEAU}', 'YYYY-MM-DD') AS jour, type_mesure, valeur, date_mesure
               FROM mesure WHERE id_patient = $1
                 AND (date_mesure AT TIME ZONE '${FUSEAU}')::date BETWEEN $2 AND $3) t
         ORDER BY jour, type_mesure, date_mesure DESC`,
        [req.idPatient, formater(du), formater(au)]),
    ]);
    const jours = new Map();
    const jour = (d) => {
      if (!jours.has(d)) jours.set(d, { date: d, symptomes: null, mesures: {}, niveau: null });
      return jours.get(d);
    };
    for (const r of s.rows) {
      const j = jour(r.jour);
      j.symptomes ||= { codes: [], intensite: r.intensite, precisions: r.description };
      j.symptomes.codes.push(r.nom_symptome);
    }
    for (const r of m.rows) jour(r.jour).mesures[r.type_mesure] = Number(r.valeur);
    return res.json([...jours.values()].sort((a, b) => b.date.localeCompare(a.date)));
  } catch (err) {
    return next(err);
  }
});

module.exports = { router, SYMPTOMES, MESURES, FUSEAU, JOUR_MS, aujourdhui, lireDate, formater };
