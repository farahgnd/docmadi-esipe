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

// Rôles applicatifs créés par setup-environnements.js. Le mot de passe de chaque rôle est lu
// dans le .env sous le nom indiqué par envVar.
const ROLES = [
  { name: 'api_prod', envVar: 'API_PROD_PASSWORD' },
  { name: 'api_test', envVar: 'API_TEST_PASSWORD' },
  { name: 'data_lecture', envVar: 'DATA_LECTURE_PASSWORD' },
];

const MIN_ROLE_PASSWORD_LENGTH = 16;

// Vérifie que tous les mots de passe des rôles sont présents et assez longs.
// Ne jamais afficher la valeur : seul le nom de la variable est affiché.
function checkRolePasswords() {
  const problems = ROLES.filter(({ envVar }) => {
    const value = process.env[envVar];
    return !value || value.length < MIN_ROLE_PASSWORD_LENGTH || /[\r\n\0]/.test(value);
  }).map(({ envVar }) => envVar);

  if (problems.length > 0) {
    console.error(`Mots de passe absents, trop courts (${MIN_ROLE_PASSWORD_LENGTH} caractères minimum) ou invalides dans .env : ${problems.join(', ')}`);
    console.error('Renseignez-les avec des mots de passe forts, puis relancez le script.');
    process.exit(1);
  }
}

// Configuration de connexion pour un rôle applicatif (mêmes réglages SSL et délai que getConfig)
function getRoleConfig(role, database) {
  const base = getConfig(database);
  return { ...base, user: role.name, password: process.env[role.envVar] };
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

module.exports = { getConfig, getRoleConfig, explainError, ROLES, checkRolePasswords };
