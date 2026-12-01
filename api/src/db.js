// Connexion à PostgreSQL (pool partagé par toute l'API).
const { Pool, types } = require('pg');

// Les dates (type DATE) restent des textes AAAA-MM-JJ : pas de décalage de fuseau horaire.
types.setTypeParser(1082, (v) => v);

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
