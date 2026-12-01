// Connexion à PostgreSQL (pool partagé par toute l'API).
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  // SSL obligatoire sur Azure. PGSSL=off sert uniquement aux tests sur un PostgreSQL local.
  ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: true },
  max: 5,
  idleTimeoutMillis: 30000,
});

// Une erreur sur une connexion inactive ne doit pas arrêter l'API.
pool.on('error', (err) => console.error('PostgreSQL :', err.message));

module.exports = { pool, query: (text, params) => pool.query(text, params) };
