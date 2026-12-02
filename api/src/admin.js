// Espace administrateur : comptes utilisateurs (UC45).
const express = require('express');
const db = require('./db');
const { exigerConnexion, exigerRole } = require('./auth');
const { lireNouveauCompte, creerCompteInvite } = require('./invitations');

const router = express.Router();
router.use(exigerConnexion, exigerRole('admin'));

// L'administrateur correspondant au compte connecté.
router.use(async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT id_admin FROM administrateur WHERE id_user = $1', [Number(req.utilisateur.sub)]);
    if (!rows[0]) return res.status(403).json({ error: 'Profil administrateur introuvable.' });
    req.idAdmin = rows[0].id_admin;
    return next();
  } catch (err) {
    return next(err);
  }
});

const ROLE_FRONT = { patient: 'patient', medecin: 'soignant', admin: 'admin' };

// GET /api/admin/utilisateurs -> [{ id, nom, prenom, email, role, service, statut, derniereConnexion }]
// statut : actif | invite (lien pas encore utilisé) | suspendu | inactif
router.get('/utilisateurs', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id_user, u.email, u.role, u.statut_compte, u.date_creation,
              COALESCE(m.nom, p.nom, 'Administrateur') AS nom, COALESCE(m.prenom, p.prenom, '') AS prenom,
              m.specialite,
              EXISTS (SELECT 1 FROM invitation i WHERE i.id_user_active = u.id_user AND i.statut = 'envoyee') AS invite,
              (SELECT max(date_heure) FROM journal_acces j
                WHERE j.id_user = u.id_user AND j.type_action = 'connexion' AND j.statut = 'succes') AS derniere
       FROM utilisateur u
       LEFT JOIN medecin m ON m.id_user = u.id_user
       LEFT JOIN patient p ON p.id_user = u.id_user
       ORDER BY u.date_creation DESC, u.id_user DESC`
    );
    res.json(rows.map((r) => ({
      id: r.id_user,
      nom: r.nom,
      prenom: r.prenom,
      email: r.email,
      role: ROLE_FRONT[r.role],
      service: r.specialite,
      statut: r.statut_compte === 'inactif' && r.invite ? 'invite' : r.statut_compte,
      creation: r.date_creation,
      derniereConnexion: r.derniere,
    })));
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/medecins -> liste pour rattacher un patient à son médecin
router.get('/medecins', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT m.id_medecin AS id, m.nom, m.prenom, m.specialite
       FROM medecin m JOIN utilisateur u ON u.id_user = m.id_user
       WHERE u.statut_compte IN ('actif', 'inactif')
       ORDER BY m.nom, m.prenom`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/utilisateurs { role: "medecin"|"patient", prenom, nom, email, telephone?,
//                               rpps?, specialite? (médecin), dateNaissance?, idMedecin (patient) }
// -> crée le compte inactif et envoie le lien d'activation par e-mail.
router.post('/utilisateurs', async (req, res, next) => {
  try {
    const body = { ...req.body, role: req.body?.role === 'soignant' ? 'medecin' : req.body?.role };
    const { erreur, donnees } = lireNouveauCompte(body);
    if (erreur) return res.status(400).json({ error: erreur });
    const r = await creerCompteInvite(req, donnees, { idAdmin: req.idAdmin });
    return res.status(r.status).json(r.body);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
