// Authentification : connexion en deux étapes (mot de passe + code e-mail), jeton de session, rôle.
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { demarrerMfa, verifierCode, renvoyerCode } = require('./mfa');

const JWT_SECRET = process.env.JWT_SECRET;
const DUREE_SESSION_MIN = Number(process.env.SESSION_MINUTES || 15); // UC55 : 15 min
const MESSAGE_ECHEC = 'Identifiant ou mot de passe incorrect.';

// La base dit « medecin », l'interface dit « soignant ».
const ROLE_FRONT = { patient: 'patient', medecin: 'soignant', admin: 'admin' };

// Empreinte factice : on vérifie toujours un mot de passe, même si le compte n'existe pas,
// pour que le temps de réponse ne révèle pas quels emails sont inscrits.
const EMPREINTE_FACTICE = bcrypt.hashSync('compte-inexistant', 12);

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET manquant ou trop court (32 caractères minimum).');
}

async function journaliser(req, idUser, typeAction, statut) {
  try {
    await db.query(
      `INSERT INTO journal_acces (id_user, type_action, statut, adresse_ip, ressource)
       VALUES ($1, $2, $3, $4, $5)`,
      [idUser, typeAction, statut, req.ip || null, req.originalUrl]
    );
  } catch (err) {
    console.error('Journal des accès :', err.message); // la connexion ne doit pas échouer pour ça
  }
}

// Profil affiché par le Front (nom, prénom) selon le rôle.
async function lireProfil(idUser, role) {
  const table = { patient: 'patient', medecin: 'medecin' }[role];
  if (!table) return { nom: 'Administrateur', prenom: '' };
  const { rows } = await db.query(`SELECT nom, prenom FROM ${table} WHERE id_user = $1`, [idUser]);
  return rows[0] || { nom: '', prenom: '' };
}

// Ouvre la session (jeton de 15 min). Appelée seulement APRÈS le bon code de double authentification.
async function creerSession(u) {
  const role = ROLE_FRONT[u.role];
  const profil = await lireProfil(u.id_user, u.role);
  const token = jwt.sign({ sub: String(u.id_user), role }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${DUREE_SESSION_MIN}m`,
  });
  return {
    token,
    role,
    expiresIn: DUREE_SESSION_MIN * 60,
    utilisateur: { id: u.id_user, email: u.email, nom: profil.nom, prenom: profil.prenom },
  };
}

// Middleware : exige un jeton valide (en-tête Authorization: Bearer …).
function exigerConnexion(req, res, next) {
  const [type, jeton] = (req.get('authorization') || '').split(' ');
  if (type !== 'Bearer' || !jeton) return res.status(401).json({ error: 'Connexion requise.' });
  try {
    const p = jwt.verify(jeton, JWT_SECRET, { algorithms: ['HS256'] });
    // Le jeton d'étape de la double authentification (mfaToken) n'est PAS une session.
    if (p.etape || !p.role) return res.status(401).json({ error: 'Connexion requise.' });
    req.utilisateur = p;
  } catch {
    return res.status(401).json({ error: 'Session expirée, reconnectez-vous.' });
  }
  // Un compte suspendu (ou supprimé) perd l'accès tout de suite, sans attendre la fin du jeton.
  return db.query('SELECT statut_compte FROM utilisateur WHERE id_user = $1', [Number(req.utilisateur.sub)])
    .then(({ rows }) => (rows[0]?.statut_compte === 'actif' ? next() : res.status(401).json({ error: 'Compte désactivé.' })))
    .catch(next);
}

// Middleware : exige un rôle (« patient », « soignant » ou « admin »).
const exigerRole = (...roles) => (req, res, next) =>
  roles.includes(req.utilisateur.role) ? next() : res.status(403).json({ error: 'Accès refusé.' });

const router = express.Router();

// 5 tentatives ratées par 15 minutes, par adresse IP ET par identifiant :
// à l'école, tout le monde partage la même adresse IP, on ne doit pas bloquer toute la promo.
const limiteConnexion = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => {
    const id = typeof req.body?.identifiant === 'string' ? req.body.identifiant.trim().toLowerCase() : '';
    return `${req.ip}|${id}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' },
});

// POST /api/auth/login { identifiant, password } -> { mfa: true, mfaToken, email }
// Le mot de passe est bon : un code est envoyé par e-mail. La session s'ouvre à /verifier-code.
router.post('/login', limiteConnexion, async (req, res, next) => {
  try {
    const identifiant = typeof req.body?.identifiant === 'string' ? req.body.identifiant.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!identifiant || !password || password.length > 200) {
      return res.status(400).json({ error: 'Identifiant et mot de passe obligatoires.' });
    }

    const { rows } = await db.query(
      `SELECT id_user, email, password_hash, role, statut_compte
       FROM utilisateur WHERE lower(email) = $1 OR lower(username) = $1 LIMIT 1`,
      [identifiant]
    );
    const u = rows[0];
    const empreinte = u && u.password_hash.startsWith('$2') ? u.password_hash : EMPREINTE_FACTICE;
    const motDePasseOk = await bcrypt.compare(password, empreinte);

    if (!u || !motDePasseOk || u.statut_compte !== 'actif' || empreinte === EMPREINTE_FACTICE) {
      await journaliser(req, u ? u.id_user : null, 'connexion', 'echec');
      return res.status(401).json({ error: MESSAGE_ECHEC });
    }

    await journaliser(req, u.id_user, 'mot_de_passe_ok', 'succes');
    return res.json(await demarrerMfa(u)); // pas encore de session : on attend le code
  } catch (err) {
    return next(err);
  }
});

// 20 essais de code par 15 minutes et par adresse IP (en plus de la limite de 5 essais par code).
const limiteCode = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' },
});

// POST /api/auth/verifier-code { mfaToken, code } -> { token, role, expiresIn, utilisateur }
router.post('/verifier-code', limiteCode, async (req, res, next) => {
  try {
    const r = await verifierCode(req.body?.mfaToken, req.body?.code);
    if (r.erreur) {
      if (r.idUser) await journaliser(req, r.idUser, 'double_authentification', 'echec');
      return res.status(r.status).json({ error: r.erreur });
    }
    const { rows } = await db.query(
      'SELECT id_user, email, role, statut_compte FROM utilisateur WHERE id_user = $1',
      [r.idUser]
    );
    const u = rows[0];
    if (!u || u.statut_compte !== 'actif') return res.status(401).json({ error: MESSAGE_ECHEC });
    await journaliser(req, u.id_user, 'connexion', 'succes');
    return res.json(await creerSession(u));
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/renvoyer-code { mfaToken } -> { mfa: true, mfaToken, email }
router.post('/renvoyer-code', limiteCode, async (req, res, next) => {
  try {
    const r = await renvoyerCode(req.body?.mfaToken);
    if (r.erreur) return res.status(r.status).json({ error: r.erreur });
    return res.json(r.reponse);
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/me -> l'utilisateur connecté
router.get('/me', exigerConnexion, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id_user, email, role, statut_compte FROM utilisateur WHERE id_user = $1',
      [Number(req.utilisateur.sub)]
    );
    const u = rows[0];
    if (!u || u.statut_compte !== 'actif') return res.status(401).json({ error: 'Session expirée, reconnectez-vous.' });
    const profil = await lireProfil(u.id_user, u.role);
    return res.json({
      role: ROLE_FRONT[u.role],
      utilisateur: { id: u.id_user, email: u.email, nom: profil.nom, prenom: profil.prenom },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout -> trace la déconnexion (le Front efface le jeton)
router.post('/logout', exigerConnexion, async (req, res) => {
  await journaliser(req, Number(req.utilisateur.sub), 'deconnexion', 'succes');
  res.status(204).end();
});

module.exports = { router, exigerConnexion, exigerRole, journaliser, creerSession };
