// Fonctions de validation et d'empreinte partagées par les routeurs.
const crypto = require('crypto');

const REGLES_MDP = [(p) => p.length >= 12, (p) => /[A-Z]/.test(p), (p) => /\d/.test(p), (p) => /[^A-Za-z0-9]/.test(p)];
const MESSAGE_MDP = 'Mot de passe trop faible : 12 caractères minimum, avec une majuscule, un chiffre et un caractère spécial.';
const texte = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '');
const emailValide = (e) => typeof e === 'string' && e.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const mdpValide = (p) => typeof p === 'string' && p.length <= 200 && REGLES_MDP.every((r) => r(p));
const jetonValide = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(t);

// On ne stocke jamais un jeton, seulement son empreinte SHA-256.
const empreinteJeton = (jeton) => crypto.createHash('sha256').update(jeton).digest('hex');

// Adresse du Front pour construire un lien : FRONT_URL, sinon l'origine de la requête
// si elle fait partie des origines autorisées (CORS_ORIGIN).
function adresseFront(req) {
  if (process.env.FRONT_URL) return process.env.FRONT_URL.replace(/\/$/, '');
  const autorisees = (process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim());
  const origine = req.get('origin');
  return origine && autorisees.includes(origine) ? origine : autorisees[0] || '';
}

module.exports = { MESSAGE_MDP, texte, emailValide, mdpValide, jetonValide, empreinteJeton, adresseFront };
