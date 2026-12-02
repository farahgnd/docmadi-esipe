// Espace soignant : patients suivis, dossier patient, alertes.
// Un soignant ne voit QUE les patients qu'il suit (table suivre).
const express = require('express');
const db = require('./db');
const { exigerConnexion, exigerRole, journaliser } = require('./auth');
const { lireNouveauCompte, creerCompteInvite } = require('./invitations');

const router = express.Router();
router.use(exigerConnexion, exigerRole('soignant'));

// Le médecin correspondant au compte connecté.
router.use(async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT id_medecin FROM medecin WHERE id_user = $1', [Number(req.utilisateur.sub)]);
    if (!rows[0]) return res.status(403).json({ error: 'Profil soignant introuvable.' });
    req.idMedecin = rows[0].id_medecin;
    return next();
  } catch (err) {
    return next(err);
  }
});

const idValide = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);
const priorite = (critiques, ouvertes) => (critiques > 0 ? 'haute' : ouvertes > 0 ? 'moyenne' : 'basse');
const RANG = { haute: 0, moyenne: 1, basse: 2 };

// GET /api/soignant/patients -> [{ id, nom, prenom, priorite, alertes, derniereSaisie, statut }]
router.get('/patients', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT p.id_patient AS id, p.nom, p.prenom, d.statut_parcours AS statut,
              a.ouvertes, a.critiques,
              GREATEST(c.der, s.der, m.der::date) AS derniere_saisie
       FROM suivre su
       JOIN patient p ON p.id_patient = su.id_patient
       LEFT JOIN dossier_medical d ON d.id_patient = p.id_patient
       LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE statut <> 'traitee')::int AS ouvertes,
                                 count(*) FILTER (WHERE statut <> 'traitee' AND niveau = 'critique')::int AS critiques
                          FROM alerte WHERE id_patient = p.id_patient) a ON true
       LEFT JOIN LATERAL (SELECT max(date_consultation) AS der FROM consultation WHERE id_patient = p.id_patient) c ON true
       LEFT JOIN LATERAL (SELECT max(date_apparition) AS der FROM symptome WHERE id_patient = p.id_patient) s ON true
       LEFT JOIN LATERAL (SELECT max(date_mesure) AS der FROM mesure WHERE id_patient = p.id_patient) m ON true
       WHERE su.id_medecin = $1`,
      [req.idMedecin]
    );
    const patients = rows
      .map((r) => ({
        id: r.id,
        nom: r.nom,
        prenom: r.prenom,
        statut: r.statut,
        priorite: priorite(r.critiques, r.ouvertes),
        alertes: r.ouvertes,
        derniereSaisie: r.derniere_saisie,
      }))
      .sort((x, y) => RANG[x.priorite] - RANG[y.priorite] || x.nom.localeCompare(y.nom, 'fr') || x.prenom.localeCompare(y.prenom, 'fr'));
    res.json(patients);
  } catch (err) {
    next(err);
  }
});

// GET /api/soignant/patients/:id -> dossier complet du patient
router.get('/patients/:id', async (req, res, next) => {
  try {
    const id = idValide(req.params.id);
    if (!id) return res.status(404).json({ error: 'Patient introuvable.' });
    const suivi = await db.query('SELECT 1 FROM suivre WHERE id_patient = $1 AND id_medecin = $2', [id, req.idMedecin]);
    if (!suivi.rowCount) return res.status(404).json({ error: 'Patient introuvable.' }); // même réponse : on ne révèle rien

    const [profil, greffe, dialyse, consult, bio, evolution, mesures, symptomes, traitement, alertes, rdv] = await Promise.all([
      db.query(
        `SELECT p.id_patient, p.nom, p.prenom, p.date_naissance, p.groupe_sanguin,
                date_part('year', age(p.date_naissance))::int AS age,
                d.sexe, d.taille_cm, d.statut_parcours, d.centre_hospitalier, d.cause_insuffisance_renale,
                d.antecedents, d.allergies
         FROM patient p LEFT JOIN dossier_medical d ON d.id_patient = p.id_patient WHERE p.id_patient = $1`, [id]),
      db.query(`SELECT date_greffe, type_donneur, compatibilite_abo, mismatches_hla FROM greffe
                WHERE id_patient = $1 ORDER BY date_greffe DESC LIMIT 1`, [id]),
      db.query(`SELECT type_dialyse, date_debut, frequence_par_semaine FROM dialyse
                WHERE id_patient = $1 ORDER BY date_debut DESC NULLS LAST LIMIT 1`, [id]),
      db.query(`SELECT date_consultation, phase_parcours, etat_general, observance_pct, nb_oublis_14j,
                       hospitalisation_recente, infection_signalee, episode_rejet, complication
                FROM consultation WHERE id_patient = $1 ORDER BY date_consultation DESC LIMIT 1`, [id]),
      db.query(`SELECT DISTINCT ON (type_analyse) type_analyse, valeur::float AS valeur, unite, date_prelevement
                FROM resultat_biologique WHERE id_patient = $1 ORDER BY type_analyse, date_prelevement DESC`, [id]),
      db.query(`SELECT date_prelevement AS date, valeur::float AS valeur FROM (
                  SELECT date_prelevement, valeur FROM resultat_biologique
                  WHERE id_patient = $1 AND type_analyse = 'creatinine' ORDER BY date_prelevement DESC LIMIT 12) t
                ORDER BY date_prelevement`, [id]),
      db.query(`SELECT DISTINCT ON (type_mesure) type_mesure, valeur::float AS valeur, unite, date_mesure
                FROM mesure WHERE id_patient = $1 ORDER BY type_mesure, date_mesure DESC`, [id]),
      db.query(`SELECT nom_symptome, intensite, date_apparition FROM symptome
                WHERE id_patient = $1 ORDER BY date_apparition DESC, id_symptome DESC LIMIT 10`, [id]),
      db.query(`SELECT m.nom, m.substance_active, c.posologie, c.frequence, c.duree, pr.date_prescription
                FROM prescription pr JOIN contenir c ON c.id_prescription = pr.id_prescription
                JOIN medicament m ON m.id_medicament = c.id_medicament
                WHERE pr.id_patient = $1 ORDER BY pr.date_prescription DESC, m.nom`, [id]),
      db.query(`SELECT count(*)::int AS n FROM alerte WHERE id_patient = $1 AND statut <> 'traitee'`, [id]),
      db.query(`SELECT date_heure, motif, statut FROM rendez_vous
                WHERE id_patient = $1 AND date_heure >= now() ORDER BY date_heure LIMIT 1`, [id]),
    ]);

    const p = profil.rows[0];
    await journaliser(req, Number(req.utilisateur.sub), 'consultation_dossier', 'succes');
    res.json({
      profil: {
        id: p.id_patient, nom: p.nom, prenom: p.prenom, dateNaissance: p.date_naissance, age: p.age,
        groupeSanguin: p.groupe_sanguin, sexe: p.sexe, tailleCm: p.taille_cm, statut: p.statut_parcours,
        centre: p.centre_hospitalier, cause: p.cause_insuffisance_renale, antecedents: p.antecedents, allergies: p.allergies,
      },
      greffe: greffe.rows[0] || null,
      dialyse: dialyse.rows[0] || null,
      derniereConsultation: consult.rows[0] || null,
      biologie: bio.rows,
      evolutionCreatinine: evolution.rows,
      mesures: mesures.rows,
      symptomes: symptomes.rows,
      traitement: traitement.rows,
      alertesOuvertes: alertes.rows[0].n,
      prochainRdv: rdv.rows[0] || null,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/soignant/alertes -> [{ id, patientId, patient, type, valeur, date, priorite, traitee }]
router.get('/alertes', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT a.id_alerte AS id, a.id_patient, p.prenom, p.nom, a.type_alerte, a.message, a.niveau, a.statut, a.date_creation
       FROM alerte a JOIN patient p ON p.id_patient = a.id_patient
       WHERE a.id_patient IN (SELECT id_patient FROM suivre WHERE id_medecin = $1)
       ORDER BY (a.statut = 'traitee'), CASE a.niveau WHEN 'critique' THEN 0 WHEN 'attention' THEN 1 ELSE 2 END, a.date_creation DESC
       LIMIT 300`,
      [req.idMedecin]
    );
    res.json(rows.map((r) => ({
      id: r.id, patientId: r.id_patient, patient: `${r.prenom} ${r.nom}`, type: r.type_alerte, valeur: r.message,
      date: r.date_creation, priorite: r.niveau, traitee: r.statut === 'traitee',
    })));
  } catch (err) {
    next(err);
  }
});

// POST /api/soignant/alertes/:id/traiter -> marque l'alerte comme traitée par ce soignant
router.post('/alertes/:id/traiter', async (req, res, next) => {
  try {
    const id = idValide(req.params.id);
    if (!id) return res.status(404).json({ error: 'Alerte introuvable.' });
    const { rows } = await db.query(
      `UPDATE alerte SET statut = 'traitee', id_medecin_traitant = $2
       WHERE id_alerte = $1 AND statut <> 'traitee'
         AND id_patient IN (SELECT id_patient FROM suivre WHERE id_medecin = $2)
       RETURNING id_alerte`,
      [id, req.idMedecin]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Alerte introuvable ou déjà traitée.' });
    await journaliser(req, Number(req.utilisateur.sub), 'traitement_alerte', 'succes');
    res.json({ id, traitee: true });
  } catch (err) {
    next(err);
  }
});

// --- Invitations de patients (UC31) -------------------------------------------------
// Même parcours que l'admin : compte patient inactif, relié à ce médecin, lien par e-mail.

// POST /api/soignant/invitations { prenom, nom, email, dateNaissance?, telephone? }
router.post('/invitations', async (req, res, next) => {
  try {
    const { erreur, donnees } = lireNouveauCompte({ ...req.body, idMedecin: req.idMedecin }, 'patient');
    if (erreur) return res.status(400).json({ error: erreur });
    const r = await creerCompteInvite(req, donnees, { idMedecin: req.idMedecin });
    return res.status(r.status).json(r.body);
  } catch (err) {
    return next(err);
  }
});

// GET /api/soignant/invitations -> les 20 dernières invitations de ce soignant
router.get('/invitations', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT i.id_invitation AS id, i.email_destinataire AS email, p.prenom, p.nom, i.date_envoi,
              CASE WHEN i.statut = 'envoyee' AND i.date_expiration <= now() THEN 'expiree' ELSE i.statut END AS statut
       FROM invitation i LEFT JOIN patient p ON p.id_user = i.id_user_active
       WHERE i.id_medecin = $1 ORDER BY i.date_envoi DESC LIMIT 20`,
      [req.idMedecin]
    );
    res.json(rows.map((r) => ({ id: r.id, email: r.email, patient: [r.prenom, r.nom].filter(Boolean).join(' '), envoi: r.date_envoi, statut: r.statut })));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
