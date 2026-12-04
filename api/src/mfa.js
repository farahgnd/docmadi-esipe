// Double authentification par e-mail : un code à 5 chiffres après le bon mot de passe.
//
// 1. POST /api/auth/login        mot de passe correct -> code envoyé par e-mail
//                                 réponse : { mfa: true, mfaToken, email } (PAS encore de session)
// 2. POST /api/auth/verifier-code { mfaToken, code }  -> session { token, role, expiresIn, utilisateur }
// 3. POST /api/auth/renvoyer-code { mfaToken }        -> nouveau code (au plus 1 par minute)
//
// Sécurité :
// - le code n'est jamais stocké en clair : seulement son empreinte HMAC-SHA256 ;
// - valable 5 minutes, 5 essais au maximum, un seul code actif par compte, utilisable une fois ;
// - le mfaToken ne sert qu'à cette étape : il ne donne accès à aucune donnée.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('./db');
const { envoyerCodeConnexion } = require('./mail');

const JWT_SECRET = process.env.JWT_SECRET;
const LONGUEUR = 5;
const DUREE_MIN = 5;
const ESSAIS_MAX = 5;
const DELAI_RENVOI_S = 60;

const empreinte = (idUser, code) =>
  crypto.createHmac('sha256', JWT_SECRET).update(`${idUser}:${code}`).digest('hex');

const nouveauCode = () => String(crypto.randomInt(0, 10 ** LONGUEUR)).padStart(LONGUEUR, '0');

// « jean.dupont@exemple.fr » -> « je***@exemple.fr » (pour l'afficher sans tout révéler)
function masquer(email) {
  const [nom, domaine] = String(email).split('@');
  return `${nom.slice(0, 2)}***@${domaine || ''}`;
}

function jetonEtape(idUser) {
  return jwt.sign({ sub: String(idUser), etape: 'mfa' }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${DUREE_MIN}m`,
  });
}

// Renvoie l'id de l'utilisateur si le mfaToken est valide, sinon null.
function lireEtape(mfaToken) {
  if (typeof mfaToken !== 'string') return null;
  try {
    const p = jwt.verify(mfaToken, JWT_SECRET, { algorithms: ['HS256'] });
    return p.etape === 'mfa' ? Number(p.sub) : null;
  } catch {
    return null;
  }
}

// Crée un nouveau code (remplace l'ancien), l'envoie par e-mail et renvoie la réponse pour le Front.
async function demarrerMfa(u) {
  const code = nouveauCode();
  await db.query(
    `INSERT INTO code_connexion (id_user, code_hash, date_expiration, tentatives, date_creation)
     VALUES ($1, $2, now() + make_interval(mins => $3), 0, now())
     ON CONFLICT (id_user) DO UPDATE
       SET code_hash = EXCLUDED.code_hash, date_expiration = EXCLUDED.date_expiration,
           tentatives = 0, date_creation = now()`,
    [u.id_user, empreinte(u.id_user, code), DUREE_MIN]
  );
  const envoye = await envoyerCodeConnexion({ email: u.email, code, minutes: DUREE_MIN });
  // En local seulement (pas de service e-mail configuré) : afficher le code dans le terminal pour tester.
  if (!envoye && process.env.NODE_ENV !== 'production') {
    console.log(`[DEV] Code de connexion pour ${masquer(u.email)} : ${code}`);
  }
  return { mfa: true, mfaToken: jetonEtape(u.id_user), email: masquer(u.email) };
}

// Vérifie le code. Renvoie { idUser } si c'est bon, sinon { status, erreur, idUser }.
async function verifierCode(mfaToken, codeSaisi) {
  const idUser = lireEtape(mfaToken);
  if (!idUser) return { status: 401, erreur: 'Étape de connexion expirée. Reconnectez-vous.' };

  const code = typeof codeSaisi === 'string' ? codeSaisi.trim() : '';
  if (!new RegExp(`^\\d{${LONGUEUR}}$`).test(code)) {
    return { status: 400, erreur: `Le code contient ${LONGUEUR} chiffres.`, idUser };
  }

  // On compte l'essai AVANT de comparer : impossible de tester des codes sans limite.
  const { rows } = await db.query(
    `UPDATE code_connexion SET tentatives = tentatives + 1
     WHERE id_user = $1 AND date_expiration > now()
     RETURNING code_hash, tentatives`,
    [idUser]
  );
  const c = rows[0];
  if (!c || c.tentatives > ESSAIS_MAX) {
    return { status: 401, erreur: 'Code expiré ou trop d’essais. Reconnectez-vous.', idUser };
  }

  const attendu = Buffer.from(c.code_hash, 'hex');
  const recu = Buffer.from(empreinte(idUser, code), 'hex');
  if (attendu.length !== recu.length || !crypto.timingSafeEqual(attendu, recu)) {
    const reste = ESSAIS_MAX - c.tentatives;
    return {
      status: 401,
      erreur: reste > 0 ? `Code incorrect. Il vous reste ${reste} essai(s).` : 'Code incorrect. Reconnectez-vous.',
      idUser,
    };
  }

  await db.query('DELETE FROM code_connexion WHERE id_user = $1', [idUser]); // utilisable une seule fois
  return { idUser };
}

// Envoie un nouveau code (au plus un par minute).
async function renvoyerCode(mfaToken) {
  const idUser = lireEtape(mfaToken);
  if (!idUser) return { status: 401, erreur: 'Étape de connexion expirée. Reconnectez-vous.' };

  const { rows } = await db.query(
    `SELECT u.id_user, u.email, u.statut_compte,
            EXTRACT(EPOCH FROM (now() - c.date_creation)) AS age_s
     FROM utilisateur u LEFT JOIN code_connexion c ON c.id_user = u.id_user
     WHERE u.id_user = $1`,
    [idUser]
  );
  const u = rows[0];
  if (!u || u.statut_compte !== 'actif') return { status: 401, erreur: 'Reconnectez-vous.' };
  if (u.age_s !== null && Number(u.age_s) < DELAI_RENVOI_S) {
    return { status: 429, erreur: 'Attendez une minute avant de demander un nouveau code.' };
  }
  return { reponse: await demarrerMfa(u) };
}

module.exports = { demarrerMfa, verifierCode, renvoyerCode, LONGUEUR };
