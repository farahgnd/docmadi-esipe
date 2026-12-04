// Espace patient : prise de rendez-vous sur les créneaux libres de ses soignants.
// Un patient ne voit QUE les créneaux des médecins qui le suivent (table suivre)
// et ne peut agir que sur SES rendez-vous.
const express = require('express');
const db = require('./db');
const { exigerConnexion, exigerRole, journaliser } = require('./auth');

const router = express.Router();
router.use(exigerConnexion, exigerRole('patient'));

// Le patient correspondant au compte connecté.
router.use(async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT id_patient FROM patient WHERE id_user = $1', [Number(req.utilisateur.sub)]);
    if (!rows[0]) return res.status(403).json({ error: 'Profil patient introuvable.' });
    req.idPatient = rows[0].id_patient;
    return next();
  } catch (err) {
    return next(err);
  }
});

// Saisie du jour : référentiel, saisies (P2 à P4).
router.use(require('./saisies').router);
// Accueil et courbes (P1, P5).
router.use(require('./suivi'));
// Traitement et prises (P6, P7).
router.use(require('./traitements').router);
// Messagerie avec les médecins qui suivent le patient (B5).
router.use('/messages', require('./messages').patient);
// Profil : coordonnées et personne de confiance (B7).
router.use(require('./profil'));
// Notifications, rappels et bouton urgence (B6).
router.use(require('./notifications').router);

const idValide = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);
const nomMedecin = (r) => `Dr ${r.medecin_prenom} ${r.medecin_nom}`.trim();

// GET /api/patient/creneaux -> créneaux libres à venir des médecins qui suivent ce patient
router.get('/creneaux', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT c.id_creneau AS id, c.debut, c.duree_min, c.lieu,
              m.id_medecin, m.prenom AS medecin_prenom, m.nom AS medecin_nom, m.specialite
       FROM creneau c
       JOIN suivre s ON s.id_medecin = c.id_medecin AND s.id_patient = $1
       JOIN medecin m ON m.id_medecin = c.id_medecin
       WHERE c.debut > now()
         AND NOT EXISTS (SELECT 1 FROM rendez_vous r WHERE r.id_creneau = c.id_creneau AND r.statut IN ('demande', 'prevu'))
       ORDER BY c.debut LIMIT 300`,
      [req.idPatient]
    );
    res.json(rows.map((r) => ({
      id: r.id, debut: r.debut, dureeMin: r.duree_min, lieu: r.lieu,
      medecinId: r.id_medecin, medecin: nomMedecin(r), specialite: r.specialite,
    })));
  } catch (err) {
    next(err);
  }
});

// GET /api/patient/rendez-vous -> tous les rendez-vous de ce patient (à venir puis passés)
router.get('/rendez-vous', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT r.id_rdv AS id, r.date_heure, r.motif, r.statut, c.duree_min, c.lieu,
              m.prenom AS medecin_prenom, m.nom AS medecin_nom
       FROM rendez_vous r
       JOIN medecin m ON m.id_medecin = r.id_medecin
       LEFT JOIN creneau c ON c.id_creneau = r.id_creneau
       WHERE r.id_patient = $1
       ORDER BY (r.date_heure < now()), CASE WHEN r.date_heure >= now() THEN r.date_heure END,
                r.date_heure DESC
       LIMIT 300`,
      [req.idPatient]
    );
    res.json(rows.map((r) => ({
      id: r.id, date: r.date_heure, dureeMin: r.duree_min, lieu: r.lieu, motif: r.motif, statut: r.statut,
      medecin: nomMedecin(r),
    })));
  } catch (err) {
    next(err);
  }
});

// POST /api/patient/rendez-vous { creneauId, motif? } -> demande de rendez-vous (statut « demande »)
router.post('/rendez-vous', async (req, res, next) => {
  try {
    const creneauId = idValide(req.body?.creneauId);
    const motif = typeof req.body?.motif === 'string' ? req.body.motif.trim().slice(0, 255) || null : null;
    if (!creneauId) return res.status(400).json({ error: 'Choisissez un créneau.' });

    const { rows } = await db.query(
      `INSERT INTO rendez_vous (id_patient, id_medecin, id_creneau, date_heure, motif, statut)
       SELECT $1, c.id_medecin, c.id_creneau, c.debut, $3, 'demande'
       FROM creneau c
       JOIN suivre s ON s.id_medecin = c.id_medecin AND s.id_patient = $1
       WHERE c.id_creneau = $2 AND c.debut > now()
         AND NOT EXISTS (SELECT 1 FROM rendez_vous r WHERE r.id_creneau = c.id_creneau AND r.statut IN ('demande', 'prevu'))
       RETURNING id_rdv`,
      [req.idPatient, creneauId, motif]
    );
    if (!rows[0]) return res.status(409).json({ error: "Ce créneau n'est plus disponible." });
    await journaliser(req, Number(req.utilisateur.sub), 'demande_rdv', 'succes');
    res.status(201).json({ id: rows[0].id_rdv, statut: 'demande' });
  } catch (err) {
    // Deux patients sur le même créneau au même instant : l'index unique tranche.
    if (err.code === '23505') return res.status(409).json({ error: "Ce créneau n'est plus disponible." });
    next(err);
  }
});

// POST /api/patient/rendez-vous/:id/annuler -> annule une demande ou un rendez-vous à venir
router.post('/rendez-vous/:id/annuler', async (req, res, next) => {
  try {
    const id = idValide(req.params.id);
    if (!id) return res.status(404).json({ error: 'Rendez-vous introuvable.' });
    const { rows } = await db.query(
      `UPDATE rendez_vous SET statut = 'annule'
       WHERE id_rdv = $1 AND id_patient = $2 AND statut IN ('demande', 'prevu') AND date_heure > now()
       RETURNING id_rdv`,
      [id, req.idPatient]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Rendez-vous introuvable ou déjà passé.' });
    await journaliser(req, Number(req.utilisateur.sub), 'annulation_rdv', 'succes');
    res.json({ id, statut: 'annule' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
