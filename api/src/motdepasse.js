// Mot de passe oublié (UC03) : contrat AU6 à AU9 de docs/api-contrat.md.
//
// 1. POST /forgot-password { email }           -> lien /reinitialiser/<token> par e-mail (30 min, usage unique)
// 2. POST /reset-password  { token, password } -> mot de passe mis en attente + code à 6 chiffres par e-mail
// 3. POST /verify-code     { token, code }     -> mot de passe appliqué, jeton consommé
//    POST /resend-code     { token }           -> nouveau code (1 par minute, 5 renvois maximum)
//
// Routes publiques, montées sous /api/auth. E-mail uniquement (pas de SMS).
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { journaliser } = require('./auth');
const { envoyerLienReinitialisation, envoyerCode } = require('./mail');
const { MESSAGE_MDP, texte, emailValide, mdpValide, jetonValide, empreinteJeton, adresseFront } = require('./validation');

const DUREE_LIEN_MIN = 30;
const DUREE_CODE_S = 600;
const ESSAIS_MAX = 5;
const RENVOIS_MAX = 5;
const DELAI_RENVOI_S = 60;

const LIEN_INVALIDE = "Ce lien n'est pas valable : il a expiré ou a déjà été utilisé.";
const MESSAGE_DEMANDE = "Si un compte correspond à cette adresse, un lien de réinitialisation vient d'être envoyé.";

// Le code est court : HMAC avec la clé du serveur, pour qu'une copie de la base ne suffise pas à le retrouver.
const empreinteCode = (code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(code).digest('hex');
const nouveauCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const masquerEmail = (e) => e.replace(/^(.)[^@]*/, '$1***');

// Les e-mails ne partent que si ACS est configuré. En local, MAIL_DEBUG=1 affiche le lien et le code
// dans la console de l'API (jamais en production).
const afficherEnLocal = (quoi) => {
  if (process.env.MAIL_DEBUG === '1' && process.env.NODE_ENV !== 'production') console.log(`[MAIL_DEBUG] ${quoi}`);
};

// 5 demandes par 15 minutes, par adresse IP ET par e-mail ou jeton (contrat : limiteMotDePasse).
const limiteMotDePasse = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => `${req.ip}|${texte(req.body?.email, 255).toLowerCase() || texte(req.body?.token, 100)}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de demandes. Réessayez dans 15 minutes.' },
});

const router = express.Router();

// Jeton de réinitialisation encore utilisable (non expiré, non consommé, non révoqué, compte actif).
async function lireJeton(client, token) {
  if (!jetonValide(token)) return null;
  const { rows } = await client.query(
    `SELECT j.*, u.email FROM jeton_usage_unique j JOIN utilisateur u ON u.id_user = j.id_user
     WHERE j.token_hash = $1 AND j.usage = 'reset' AND j.utilise_le IS NULL AND j.revoque_le IS NULL
       AND j.expire_le > now() AND u.statut_compte = 'actif'
     FOR UPDATE OF j`,
    [empreinteJeton(token)]
  );
  return rows[0] || null;
}

// Exécute fn(client) dans une transaction.
async function transaction(fn) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Révoque les liens précédents, crée un lien de 30 min et l'envoie. Renvoie true si l'e-mail est parti.
// Utilisé par « mot de passe oublié » (AU6) et par l'admin (AD9).
async function creerLienReinitialisation(req, idUser, email) {
  const token = crypto.randomBytes(32).toString('base64url');
  await transaction(async (client) => {
    await client.query(
      `UPDATE jeton_usage_unique SET revoque_le = now()
       WHERE id_user = $1 AND usage = 'reset' AND utilise_le IS NULL AND revoque_le IS NULL`, [idUser]);
    await client.query(
      `INSERT INTO jeton_usage_unique (id_user, usage, token_hash, expire_le)
       VALUES ($1, 'reset', $2, now() + make_interval(mins => $3))`, [idUser, empreinteJeton(token), DUREE_LIEN_MIN]);
  });
  const lien = `${adresseFront(req)}/reinitialiser/${token}`;
  afficherEnLocal(`lien de réinitialisation : ${lien}`);
  return envoyerLienReinitialisation({ email, lien });
}

// AU6 — POST /api/auth/forgot-password { email }
router.post('/forgot-password', limiteMotDePasse, async (req, res, next) => {
  const email = texte(req.body?.email, 255).toLowerCase();
  if (!emailValide(email)) return res.status(400).json({ error: 'Adresse e-mail invalide.' });
  try {
    const { rows } = await db.query(`SELECT id_user FROM utilisateur WHERE lower(email) = $1 AND statut_compte = 'actif'`, [email]);
    const idUser = rows[0]?.id_user ?? null;
    if (idUser) await creerLienReinitialisation(req, idUser, email);
    await journaliser(req, idUser, 'demande_reinitialisation', 'succes');
    // Même réponse dans tous les cas : on ne révèle pas quelles adresses ont un compte.
    return res.json({ message: MESSAGE_DEMANDE });
  } catch (err) {
    return next(err);
  }
});

// Crée un code, l'enregistre sur le jeton et l'envoie.
async function poserCode(client, jeton, extra = '') {
  const code = nouveauCode();
  await client.query(
    `UPDATE jeton_usage_unique SET code_hash = $1, code_expire_le = now() + make_interval(secs => $2),
            code_envoye_le = now(), essais = 0 ${extra} WHERE id_jeton = $3`,
    [empreinteCode(code), DUREE_CODE_S, jeton.id_jeton]
  );
  return code;
}

// AU7 — POST /api/auth/reset-password { token, password }
router.post('/reset-password', limiteMotDePasse, async (req, res, next) => {
  if (!mdpValide(req.body?.password)) return res.status(400).json({ error: MESSAGE_MDP });
  try {
    const hash = await bcrypt.hash(req.body.password, 12);
    const r = await transaction(async (client) => {
      const jeton = await lireJeton(client, req.body?.token);
      if (!jeton) return null;
      await client.query('UPDATE jeton_usage_unique SET mdp_en_attente = $1 WHERE id_jeton = $2', [hash, jeton.id_jeton]);
      return { email: jeton.email, code: await poserCode(client, jeton) };
    });
    if (!r) return res.status(404).json({ error: LIEN_INVALIDE });
    afficherEnLocal(`code de vérification : ${r.code}`);
    await envoyerCode({ email: r.email, code: r.code });
    return res.json({ message: 'Un code de vérification vous a été envoyé par e-mail.', email: masquerEmail(r.email), expiresIn: DUREE_CODE_S });
  } catch (err) {
    return next(err);
  }
});

// AU8 — POST /api/auth/verify-code { token, code } (parcours réinitialisation ; la MFA viendra avec A3)
router.post('/verify-code', limiteMotDePasse, async (req, res, next) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Le code doit contenir 6 chiffres.' });
  try {
    const r = await transaction(async (client) => {
      const jeton = await lireJeton(client, req.body?.token);
      if (!jeton || !jeton.mdp_en_attente || !jeton.code_hash || new Date(jeton.code_expire_le) <= new Date()) return { status: 404 };
      const attendu = Buffer.from(jeton.code_hash, 'hex');
      if (crypto.timingSafeEqual(attendu, Buffer.from(empreinteCode(code), 'hex'))) {
        await client.query('UPDATE utilisateur SET password_hash = $1 WHERE id_user = $2', [jeton.mdp_en_attente, jeton.id_user]);
        await client.query(
          `UPDATE jeton_usage_unique SET utilise_le = now(), mdp_en_attente = NULL, code_hash = NULL WHERE id_jeton = $1`,
          [jeton.id_jeton]);
        return { status: 200, idUser: jeton.id_user };
      }
      const essais = jeton.essais + 1;
      // 5 essais ratés : le lien est invalidé, il faudra recommencer depuis « mot de passe oublié ».
      await client.query(
        `UPDATE jeton_usage_unique SET essais = $1, revoque_le = CASE WHEN $2 THEN now() END WHERE id_jeton = $3`,
        [essais, essais >= ESSAIS_MAX, jeton.id_jeton]);
      return { status: essais >= ESSAIS_MAX ? 404 : 400, idUser: jeton.id_user };
    });
    if (r.idUser) await journaliser(req, r.idUser, 'reinitialisation_mdp', r.status === 200 ? 'succes' : 'echec');
    if (r.status === 200) return res.json({ message: 'Mot de passe modifié. Vous pouvez vous connecter.' });
    if (r.status === 400) return res.status(400).json({ error: 'Code incorrect.' });
    return res.status(404).json({ error: LIEN_INVALIDE });
  } catch (err) {
    return next(err);
  }
});

// AU9 — POST /api/auth/resend-code { token }
router.post('/resend-code', limiteMotDePasse, async (req, res, next) => {
  try {
    const r = await transaction(async (client) => {
      const jeton = await lireJeton(client, req.body?.token);
      if (!jeton || !jeton.mdp_en_attente) return { status: 404 };
      const recent = jeton.code_envoye_le && Date.now() - new Date(jeton.code_envoye_le).getTime() < DELAI_RENVOI_S * 1000;
      if (recent || jeton.renvois >= RENVOIS_MAX) return { status: 429 };
      return { status: 200, email: jeton.email, code: await poserCode(client, jeton, ', renvois = renvois + 1') };
    });
    if (r.status === 404) return res.status(404).json({ error: LIEN_INVALIDE });
    if (r.status === 429) return res.status(429).json({ error: 'Patientez une minute avant de demander un nouveau code.' });
    afficherEnLocal(`nouveau code de vérification : ${r.code}`);
    await envoyerCode({ email: r.email, code: r.code });
    return res.json({ message: 'Nouveau code envoyé.', expiresIn: DUREE_CODE_S });
  } catch (err) {
    return next(err);
  }
});

module.exports = { router, empreinteCode, creerLienReinitialisation };
