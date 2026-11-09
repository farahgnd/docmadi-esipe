// API Docmadi : petite API Express qui parle à PostgreSQL (Azure).
// Toute la configuration vient des variables d'environnement (voir .env.example).
// Aucun mot de passe n'est écrit dans le code ni affiché dans les logs.
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { Pool } = require('pg');

const VERSION = '0.1.0';
const PORT = Number(process.env.PORT) || 3000;

// Variables de connexion à la base. Le mot de passe n'est jamais affiché.
const VARIABLES_BASE = ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'];
const variablesVides = VARIABLES_BASE.filter((nom) => !process.env[nom] || process.env[nom].trim() === '');
if (variablesVides.length > 0) {
  // On ne bloque pas le démarrage : /health répondra 503 tant que la configuration est incomplète.
  console.warn(`Variables vides ou absentes : ${variablesVides.join(', ')}`);
}

const pool = new Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT) || 5432,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD || '',
  // SSL obligatoire, avec vérification du certificat du serveur
  ssl: { rejectUnauthorized: true },
  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
});

// Une connexion inactive qui tombe ne doit pas faire planter le processus
pool.on('error', (err) => {
  console.error(`Erreur sur une connexion inactive à la base (${err.code || 'sans code'}).`);
});

const app = express();

app.use(helmet());

// CORS : les origines autorisées sont lues dans CORS_ORIGIN (liste séparée par des virgules).
// Si la variable est vide, toutes les origines sont acceptées ("*").
// TODO : dès que le front a une adresse fixe, renseigner CORS_ORIGIN pour restreindre l'accès
// (ex. CORS_ORIGIN=https://mon-front.exemple.fr,http://localhost:5173) et ne plus laisser "*".
const originesAutorisees = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origine) => origine.trim())
  .filter((origine) => origine !== '');
app.use(cors({ origin: originesAutorisees.length > 0 ? originesAutorisees : '*' }));

// GET /health : vérifie que l'API répond ET que la base est joignable
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'ok' });
  } catch (err) {
    // Le détail technique reste dans les logs serveur, il n'est pas renvoyé au client
    console.error(`Health check : base injoignable (${err.code || 'sans code'}).`);
    res.status(503).json({ status: 'erreur', database: 'injoignable' });
  }
});

// GET /test : message de bienvenue pour le premier appel de l'équipe Front
app.get('/test', (req, res) => {
  res.json({ message: 'API Docmadi en ligne', version: VERSION });
});

// Route inconnue
app.use((req, res) => {
  res.status(404).json({ status: 'erreur', message: 'Route introuvable' });
});

// Erreur non prévue : on renvoie un message générique, sans trace
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Erreur non gérée sur une requête.');
  res.status(500).json({ status: 'erreur', message: 'Erreur interne' });
});

const server = app.listen(PORT, () => {
  console.log(`API Docmadi (v${VERSION}) à l'écoute sur le port ${PORT}.`);
});

// Arrêt propre (Container Apps envoie SIGTERM avant d'arrêter le conteneur)
function arreter() {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
