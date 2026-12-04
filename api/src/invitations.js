// Comptes créés sur invitation (UC45 admin, UC31 soignant, UC01 activation).
//
// 1. L'admin (ou le médecin, pour ses patients) crée le compte : il est INACTIF, sans mot de passe utilisable.
// 2. Un lien d'activation est envoyé par e-mail (valable 7 jours, une seule fois).
// 3. La personne ouvre le lien, choisit son mot de passe : le compte devient ACTIF.
// 4. Le Front l'envoie sur la page de connexion.
//
// Routes publiques (montées sous /api/auth) :
//   GET  /api/auth/invitation/:token  -> { prenom, nom, email, role }
//   POST /api/auth/activer            { token, password }
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { journaliser } = require('./auth');
const { envoyerInvitation } = require('./mail');

const DUREE_JOURS = 7;

// --- Validation -----------------------------------------------------------------
const { MESSAGE_MDP, texte, emailValide, mdpValide, empreinteJeton, adresseFront } = require('./validation');
const nomValide = (n) => n.length >= 1 && n.length <= 100;

function nouveauUsername(email) {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'user';
  return `${base}.${crypto.randomBytes(3).toString('hex')}`;
}

// Vérifie et normalise les données d'un nouveau compte. Renvoie { erreur } ou { donnees }.
function lireNouveauCompte(body, roleImpose) {
  const role = roleImpose || body?.role;
  if (!['medecin', 'patient'].includes(role)) return { erreur: 'Rôle invalide : soignant ou patient.' };
  const d = {
    role,
    prenom: texte(body?.prenom, 100),
    nom: texte(body?.nom, 100),
    email: texte(body?.email, 255).toLowerCase(),
    telephone: texte(body?.telephone, 20) || null,
  };
  if (!nomValide(d.prenom) || !nomValide(d.nom)) return { erreur: 'Nom et prénom obligatoires.' };
  if (!emailValide(d.email)) return { erreur: 'Adresse e-mail invalide.' };
  if (role === 'medecin') {
    d.rpps = texte(body?.rpps, 11) || null;
    d.specialite = texte(body?.specialite, 100) || null;
    if (d.rpps && !/^\d{11}$/.test(d.rpps)) return { erreur: 'Le numéro RPPS doit contenir 11 chiffres.' };
  } else {
    d.dateNaissance = texte(body?.dateNaissance, 10) || null;
    if (d.dateNaissance) {
      const n = /^\d{4}-\d{2}-\d{2}$/.test(d.dateNaissance) ? new Date(`${d.dateNaissance}T00:00:00Z`) : null;
      if (!n || Number.isNaN(n.getTime()) || n < new Date('1900-01-02') || n > new Date()) return { erreur: 'Date de naissance invalide.' };
    }
    d.idMedecin = /^\d{1,9}$/.test(String(body?.idMedecin ?? '')) ? Number(body.idMedecin) : null;
  }
  return { donnees: d };
}

// Crée le compte inactif + l'invitation, puis envoie l'e-mail.
// invitePar = { idAdmin } ou { idMedecin }. Renvoie { status, body }.
async function creerCompteInvite(req, d, invitePar) {
  const client = await db.pool.connect();
  let idUser;
  const token = crypto.randomBytes(32).toString('base64url');
  try {
    await client.query('BEGIN');
    const deja = await client.query('SELECT 1 FROM utilisateur WHERE lower(email) = $1', [d.email]);
    if (deja.rowCount) {
      await client.query('ROLLBACK');
      return { status: 409, body: { error: 'Un compte existe déjà avec cette adresse e-mail.' } };
    }
    if (d.role === 'patient') {
      const m = d.idMedecin ? await client.query('SELECT 1 FROM medecin WHERE id_medecin = $1', [d.idMedecin]) : { rowCount: 0 };
      if (!m.rowCount) {
        await client.query('ROLLBACK');
        return { status: 400, body: { error: 'Choisissez le médecin qui suivra ce patient.' } };
      }
    }

    // Mot de passe aléatoire inutilisable : le compte reste inactif tant que le lien n'est pas utilisé.
    const hashProvisoire = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
    const u = await client.query(
      `INSERT INTO utilisateur (username, email, password_hash, role, statut_compte)
       VALUES ($1, $2, $3, $4, 'inactif') RETURNING id_user`,
      [nouveauUsername(d.email), d.email, hashProvisoire, d.role]
    );
    idUser = u.rows[0].id_user;

    if (d.role === 'medecin') {
      await client.query(
        'INSERT INTO medecin (id_user, nom, prenom, numero_rpps, specialite) VALUES ($1, $2, $3, $4, $5)',
        [idUser, d.nom, d.prenom, d.rpps, d.specialite]
      );
    } else {
      const p = await client.query(
        'INSERT INTO patient (id_user, nom, prenom, date_naissance, telephone) VALUES ($1, $2, $3, $4, $5) RETURNING id_patient',
        [idUser, d.nom, d.prenom, d.dateNaissance, d.telephone]
      );
      await client.query('INSERT INTO suivre (id_patient, id_medecin) VALUES ($1, $2)', [p.rows[0].id_patient, d.idMedecin]);
    }

    await client.query(
      `INSERT INTO invitation (id_admin, id_medecin, id_user_active, email_destinataire, token_hash, date_expiration)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6))`,
      [invitePar.idAdmin || null, invitePar.idMedecin || null, idUser, d.email, empreinteJeton(token), DUREE_JOURS]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return { status: 409, body: { error: 'Un compte existe déjà avec ces informations (e-mail ou RPPS).' } };
    throw err;
  } finally {
    client.release();
  }

  const lien = `${adresseFront(req)}/inscription/${token}`;
  const emailEnvoye = await envoyerInvitation({ email: d.email, prenom: d.prenom, role: d.role, lien });
  await journaliser(req, Number(req.utilisateur.sub), `creation_compte_${d.role}`, 'succes');
  // Le lien est aussi renvoyé à la personne qui invite (secours si l'e-mail arrive en spam).
  return { status: 201, body: { id: idUser, email: d.email, emailEnvoye, lien } };
}

// AD8 — nouveau lien d'activation pour un compte pas encore activé (l'ancien lien ne marche plus).
// Une seule invitation par compte (id_user_active UNIQUE) : on la met à jour. Renvoie { status, body }.
async function renouvelerInvitation(req, idUser, invitePar) {
  const { rows } = await db.query(
    `SELECT u.email, u.role, u.statut_compte, COALESCE(m.prenom, p.prenom, '') AS prenom
     FROM utilisateur u LEFT JOIN medecin m ON m.id_user = u.id_user LEFT JOIN patient p ON p.id_user = u.id_user
     WHERE u.id_user = $1`, [idUser]);
  const u = rows[0];
  if (!u) return { status: 404, body: { error: 'Utilisateur introuvable.' } };
  if (u.statut_compte === 'suspendu') return { status: 409, body: { error: 'Ce compte est suspendu.' } };
  if (u.statut_compte !== 'inactif') return { status: 409, body: { error: 'Ce compte est déjà activé.' } };
  const token = crypto.randomBytes(32).toString('base64url');
  const maj = await db.query(
    `UPDATE invitation SET token_hash = $1, date_envoi = now(), date_expiration = now() + make_interval(days => $2),
            statut = 'envoyee', email_destinataire = $3
     WHERE id_user_active = $4`, [empreinteJeton(token), DUREE_JOURS, u.email, idUser]);
  if (!maj.rowCount) {
    await db.query(
      `INSERT INTO invitation (id_admin, id_medecin, id_user_active, email_destinataire, token_hash, date_expiration)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6))`,
      [invitePar.idAdmin || null, invitePar.idMedecin || null, idUser, u.email, empreinteJeton(token), DUREE_JOURS]);
  }
  const lien = `${adresseFront(req)}/inscription/${token}`;
  const emailEnvoye = await envoyerInvitation({ email: u.email, prenom: u.prenom, role: u.role, lien });
  await journaliser(req, Number(req.utilisateur.sub), 'renvoi_invitation', 'succes');
  return { status: 201, body: { id: idUser, email: u.email, emailEnvoye, lien } };
}

// --- Routes publiques : vérifier le lien, activer le compte --------------------
const router = express.Router();

const limiteActivation = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives depuis cette connexion. Réessayez plus tard.' },
});

const LIEN_INVALIDE = "Ce lien n'est pas valable : il a expiré ou a déjà été utilisé. Demandez un nouveau lien à l'administrateur.";

async function lireInvitation(executer, jeton, verrouiller = false) {
  if (typeof jeton !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(jeton)) return null;
  const { rows } = await executer(
    `SELECT i.id_invitation, i.id_user_active AS id_user, i.date_expiration, i.statut,
            u.email, u.role, u.statut_compte,
            COALESCE(m.prenom, p.prenom) AS prenom, COALESCE(m.nom, p.nom) AS nom
     FROM invitation i
     JOIN utilisateur u ON u.id_user = i.id_user_active
     LEFT JOIN medecin m ON m.id_user = u.id_user
     LEFT JOIN patient p ON p.id_user = u.id_user
     WHERE i.token_hash = $1 ${verrouiller ? 'FOR UPDATE OF i' : ''}`,
    [empreinteJeton(jeton)]
  );
  const inv = rows[0];
  if (!inv || inv.statut !== 'envoyee' || new Date(inv.date_expiration) <= new Date() || inv.statut_compte !== 'inactif') return null;
  return inv;
}

// GET /api/auth/invitation/:token
router.get('/invitation/:token', limiteActivation, async (req, res, next) => {
  try {
    const inv = await lireInvitation((q, p) => db.query(q, p), req.params.token);
    if (!inv) return res.status(404).json({ error: LIEN_INVALIDE });
    return res.json({ prenom: inv.prenom, nom: inv.nom, email: inv.email, role: inv.role === 'medecin' ? 'soignant' : 'patient' });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/activer { token, password }
router.post('/activer', limiteActivation, async (req, res, next) => {
  if (!mdpValide(req.body?.password)) return res.status(400).json({ error: MESSAGE_MDP });
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    // Verrou : deux clics simultanés sur le lien ne peuvent pas l'utiliser deux fois.
    const inv = await lireInvitation((q, p) => client.query(q, p), req.body?.token, true);
    if (!inv) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: LIEN_INVALIDE });
    }
    const hash = await bcrypt.hash(req.body.password, 12);
    await client.query(`UPDATE utilisateur SET password_hash = $1, statut_compte = 'actif' WHERE id_user = $2`, [hash, inv.id_user]);
    await client.query(`UPDATE invitation SET statut = 'acceptee', date_acceptation = now() WHERE id_invitation = $1`, [inv.id_invitation]);
    await client.query('COMMIT');
    await journaliser(req, inv.id_user, 'activation_compte', 'succes');
    return res.json({ message: 'Compte activé. Vous pouvez vous connecter.' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

module.exports = { router, lireNouveauCompte, creerCompteInvite, renouvelerInvitation };
