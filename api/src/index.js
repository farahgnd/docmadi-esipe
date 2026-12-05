// API Docmadi — point d'entrée.
require('dotenv').config({ quiet: true });

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const db = require('./db');
const auth = require('./auth');
const soignant = require('./soignant');
const patient = require('./patient');
const invitations = require('./invitations');
const motdepasse = require('./motdepasse');
const admin = require('./admin');
const education = require('./education');

const VERSION = '0.5.0';
const PORT = Number(process.env.PORT || 3000);
const app = express();

// Derrière Azure Container Apps : l'adresse IP réelle du client est dans X-Forwarded-For.
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '100kb' }));

// CORS : origines autorisées dans CORS_ORIGIN (séparées par des virgules),
// par exemple http://localhost:5173. Vide = toutes les origines (à éviter en production).
const origines = (process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({ origin: origines.length ? origines : '*', allowedHeaders: ['Content-Type', 'Authorization'] }));

// --- Routes techniques -------------------------------------------------
async function sante(req, res) {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'ok' });
  } catch {
    res.status(503).json({ status: 'erreur', database: 'injoignable' });
  }
}
const accueil = (req, res) => res.json({ message: 'API Docmadi en ligne', version: VERSION });

app.get('/health', sante);
app.get('/test', accueil);
app.get('/api/health', sante);
app.get('/api/test', accueil);

// --- Routes métier -----------------------------------------------------
app.use('/api/auth', auth.router);
app.use('/api/auth', invitations.router);
app.use('/api/auth', motdepasse.router);
app.use('/api/soignant', soignant);
app.use('/api/patient', patient);
app.use('/api/admin', admin);
app.use('/api/education', education.router);

// --- Erreurs -----------------------------------------------------------
app.use((req, res) => res.status(404).json({ error: 'Route inconnue.' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON invalide.' });
  console.error(err.message); // jamais de détail technique renvoyé au client
  return res.status(500).json({ error: 'Erreur interne.' });
});

// Démarre le serveur seulement si le fichier est lancé directement (pas quand les tests l'importent).
if (require.main === module) {
  const serveur = app.listen(PORT, () => console.log(`API Docmadi ${VERSION} à l'écoute sur le port ${PORT}`));
  const arreter = () => serveur.close(() => db.pool.end().finally(() => process.exit(0)));
  process.on('SIGTERM', arreter);
  process.on('SIGINT', arreter);
}

module.exports = app;
