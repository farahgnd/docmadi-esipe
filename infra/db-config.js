// Configuration de connexion commune aux scripts.
// Les identifiants viennent UNIQUEMENT du fichier .env (jamais écrits dans le code,
// jamais affichés : on ne journalise ni le mot de passe ni l'objet de configuration).
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const REQUIRED = ['PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE'];

function getConfig(database) {
  const missing = REQUIRED.filter((k) => !process.env[k] || process.env[k].trim() === '');
  if (missing.length > 0) {
    console.error(`Variables vides ou absentes dans .env : ${missing.join(', ')}`);
    console.error('Complétez le fichier .env (PGPASSWORD notamment) puis relancez le script.');
    process.exit(1);
  }

  return {
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: database || process.env.PGDATABASE,
    // Équivalent de sslmode=require, avec vérification du certificat serveur
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 15000,
  };
}

// Explication simple de la cause probable d'une erreur de connexion (sans rien révéler de sensible)
function explainError(err) {
  const msg = (err && err.message) || '';
  const code = (err && err.code) || '';

  if (code === '28P01' || code === '28000' || /password authentication failed/i.test(msg)) {
    return 'Cause probable : identifiants incorrects (PGUSER ou PGPASSWORD).';
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return 'Cause probable : nom d\'hôte incorrect (PGHOST) ou pas de résolution DNS.';
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNREFUSED' || /timeout/i.test(msg)) {
    return 'Cause probable : pare-feu Azure (votre IP publique n\'est pas autorisée) ou port bloqué.';
  }
  if (/ssl|tls|certificate/i.test(msg) || code === 'SELF_SIGNED_CERT_IN_CHAIN') {
    return 'Cause probable : problème SSL (le serveur exige SSL ; vérifiez la configuration SSL).';
  }
  if (code === '3D000') {
    return 'Cause probable : la base demandée n\'existe pas.';
  }
  return 'Cause non identifiée automatiquement : vérifiez le pare-feu, SSL, les identifiants et l\'hôte sur le portail Azure.';
}

module.exports = { getConfig, explainError };
