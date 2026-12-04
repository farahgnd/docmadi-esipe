// Espace administrateur : journal des accès (UC50, A5) et tableau de bord (UC49, A6).
// Monté par admin.js, donc déjà réservé aux administrateurs.
const express = require('express');
const db = require('./db');
const { journaliser } = require('./auth');
const { FUSEAU, JOUR_MS, aujourdhui, lireDate, formater } = require('./saisies');

const router = express.Router();

const ROLE_FRONT = { patient: 'patient', medecin: 'soignant', admin: 'admin' };
const TYPES = ['connexion', 'echec_connexion', 'consultation_dossier', 'modification', 'export'];
const MAX_EXPORT = 50000;

// Condition SQL de chaque filtre « type » (contrat AD10).
const CONDITION_TYPE = {
  connexion: "j.type_action = 'connexion' AND j.statut = 'succes'",
  echec_connexion: "j.type_action = 'connexion' AND j.statut = 'echec'",
  consultation_dossier: "j.type_action = 'consultation_dossier'",
  export: "j.type_action = 'export_journaux'",
  modification: "j.type_action NOT IN ('connexion', 'consultation_dossier', 'export_journaux')",
};

// Lit les filtres communs à la liste et à l'export. Renvoie { erreur } ou { where, params, du, au }.
function lireFiltres(query) {
  const au = query.au === undefined || query.au === '' ? lireDate(aujourdhui()) : lireDate(query.au);
  const du = query.du === undefined || query.du === '' ? (au === null ? null : au - 6 * JOUR_MS) : lireDate(query.du);
  if (du === null || au === null) return { erreur: 'Dates attendues au format AAAA-MM-JJ.' };
  if (du > au) return { erreur: 'La date de début doit précéder la date de fin.' };
  if ((au - du) / JOUR_MS > 366) return { erreur: 'Période limitée à 366 jours.' };

  const params = [formater(du), formater(au)];
  // Bornes en heure de Paris, sans fonction sur la colonne (l'index sur date_heure reste utilisable).
  const where = [
    `j.date_heure >= ($1::date)::timestamp AT TIME ZONE '${FUSEAU}'`,
    `j.date_heure < ($2::date + 1)::timestamp AT TIME ZONE '${FUSEAU}'`,
  ];

  if (query.type !== undefined && query.type !== '') {
    if (!TYPES.includes(query.type)) return { erreur: `type attendu : ${TYPES.join(', ')}.` };
    where.push(`(${CONDITION_TYPE[query.type]})`);
  }
  if (query.q !== undefined && query.q !== '') {
    const q = typeof query.q === 'string' ? query.q.trim() : '';
    if (!q || q.length > 100) return { erreur: 'Recherche de 1 à 100 caractères.' };
    params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const n = params.length;
    where.push(`(u.email ILIKE $${n} OR host(j.adresse_ip) ILIKE $${n}
      OR concat_ws(' ', m.prenom, m.nom) ILIKE $${n} OR concat_ws(' ', p.prenom, p.nom) ILIKE $${n})`);
  }
  return { where: where.join(' AND '), params, du: formater(du), au: formater(au) };
}

const DEPUIS = `FROM journal_acces j
  LEFT JOIN utilisateur u ON u.id_user = j.id_user
  LEFT JOIN medecin m ON m.id_user = j.id_user
  LEFT JOIN patient p ON p.id_user = j.id_user`;

const COLONNES = `j.id_journal, j.date_heure, j.type_action, j.statut, j.ressource, host(j.adresse_ip) AS ip,
  u.email, u.role,
  CASE WHEN u.role = 'admin' THEN 'Administrateur'
       ELSE NULLIF(concat_ws(' ', COALESCE(m.prenom, p.prenom), COALESCE(m.nom, p.nom)), '') END AS utilisateur`;

const versEvenement = (r) => ({
  id: Number(r.id_journal),
  date: r.date_heure,
  utilisateur: r.utilisateur || null,
  email: r.email || null,
  role: ROLE_FRONT[r.role] || null,
  action: r.type_action,
  statut: r.statut,
  cible: r.ressource,
  ip: r.ip,
});

function entier(v, defaut, min, max) {
  if (v === undefined || v === '') return defaut;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// GET /api/admin/journaux?du&au&type&q&page&parPage (AD10)
router.get('/journaux', async (req, res, next) => {
  const f = lireFiltres(req.query);
  if (f.erreur) return res.status(400).json({ error: f.erreur });
  const page = entier(req.query.page, 1, 1, 100000);
  const parPage = entier(req.query.parPage, 50, 10, 200);
  if (page === null || parPage === null) return res.status(400).json({ error: 'page ≥ 1 et parPage entre 10 et 200.' });
  try {
    const n = f.params.length;
    const [{ rows: total }, { rows }] = await Promise.all([
      db.query(`SELECT count(*)::int AS total ${DEPUIS} WHERE ${f.where}`, f.params),
      db.query(
        `SELECT ${COLONNES} ${DEPUIS} WHERE ${f.where}
         ORDER BY j.date_heure DESC, j.id_journal DESC LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...f.params, parPage, (page - 1) * parPage]),
    ]);
    return res.json({ total: total[0].total, page, parPage, du: f.du, au: f.au, elements: rows.map(versEvenement) });
  } catch (err) {
    return next(err);
  }
});

// Cellule CSV : séparateur « ; », guillemets doublés, et neutralisation des formules (=, +, -, @) pour Excel.
function cellule(v) {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// GET /api/admin/journaux/export.csv (AD11)
router.get('/journaux/export.csv', async (req, res, next) => {
  const f = lireFiltres(req.query);
  if (f.erreur) return res.status(400).json({ error: f.erreur });
  try {
    const { rows } = await db.query(
      `SELECT ${COLONNES} ${DEPUIS} WHERE ${f.where} ORDER BY j.date_heure DESC, j.id_journal DESC LIMIT ${MAX_EXPORT}`,
      f.params);
    await journaliser(req, Number(req.utilisateur.sub), 'export_journaux', 'succes');
    const lignes = rows.map(versEvenement).map((e) =>
      [e.date, e.utilisateur, e.email, e.role, e.action, e.statut, e.cible, e.ip].map(cellule).join(';'));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="journaux-${aujourdhui()}.csv"`);
    return res.send(`﻿${['date;utilisateur;email;role;action;statut;cible;ip', ...lignes].join('\r\n')}\r\n`);
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/stats (AD12) : uniquement des compteurs agrégés.
router.get('/stats', async (req, res, next) => {
  try {
    // 30 jours glissants en heure de Paris, aujourd'hui compris.
    const fin = aujourdhui();
    const debut = formater(lireDate(fin) - 29 * JOUR_MS);
    const [compteurs, connexions, saisies, derniers] = await Promise.all([
      db.query(`SELECT
          (SELECT count(*) FROM patient)::int AS patients,
          (SELECT count(*) FROM medecin)::int AS soignants,
          (SELECT count(DISTINCT id_user) FROM journal_acces
            WHERE type_action = 'connexion' AND statut = 'succes' AND date_heure >= now() - interval '7 days')::int AS actifs7j,
          (SELECT count(*) FROM alerte WHERE statut <> 'traitee')::int AS alertes_ouvertes,
          (SELECT count(*) FROM invitation WHERE statut = 'envoyee' AND date_expiration > now())::int AS invitations`),
      db.query(`SELECT to_char(d, 'YYYY-MM-DD') AS date, count(j.id_journal)::int AS n
        FROM generate_series($1::date, $2::date, interval '1 day') d
        LEFT JOIN journal_acces j ON j.type_action = 'connexion' AND j.statut = 'succes'
          AND (j.date_heure AT TIME ZONE '${FUSEAU}')::date = d::date
        GROUP BY d ORDER BY d`, [debut, fin]),
      // Une saisie = un patient qui a enregistré au moins une mesure ou un symptôme ce jour-là.
      db.query(`WITH s AS (
          SELECT id_patient, (date_mesure AT TIME ZONE '${FUSEAU}')::date AS jour FROM mesure WHERE date_mesure >= $1::date - 1
          UNION SELECT id_patient, date_apparition FROM symptome WHERE date_apparition >= $1::date)
        SELECT to_char(d, 'YYYY-MM-DD') AS date, count(s.id_patient)::int AS n
        FROM generate_series($1::date, $2::date, interval '1 day') d
        LEFT JOIN s ON s.jour = d::date
        GROUP BY d ORDER BY d`, [debut, fin]),
      db.query(`SELECT ${COLONNES} ${DEPUIS} ORDER BY j.date_heure DESC, j.id_journal DESC LIMIT 5`),
    ]);
    const c = compteurs.rows[0];
    const sept = formater(lireDate(fin) - 6 * JOUR_MS);
    return res.json({
      patients: c.patients,
      soignants: c.soignants,
      actifs7j: c.actifs7j,
      saisies7j: saisies.rows.filter((r) => r.date >= sept).reduce((t, r) => t + r.n, 0),
      alertesOuvertes: c.alertes_ouvertes,
      invitationsEnAttente: c.invitations,
      connexionsParJour: connexions.rows.map((r) => ({ date: r.date, connexions: r.n })),
      saisiesParJour: saisies.rows.map((r) => ({ date: r.date, saisies: r.n })),
      derniersEvenements: derniers.rows.map(versEvenement)
        .map(({ date, utilisateur, action, statut }) => ({ date, utilisateur, action, statut })),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
