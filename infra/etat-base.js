// Diagnostic en LECTURE SEULE : migrations notées et colonnes attendues par l'API.
// Usage (depuis Docmadi/) : node infra/etat-base.js docmadi_test | docmadi
// Même connexion que appliquer-schema.js (infra/.env ou variables PG* de la session).

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const { Client } = require('pg');

const base = process.argv[2];
if (!['docmadi_test', 'docmadi'].includes(base)) {
  console.error('Erreur : indiquez docmadi_test ou docmadi.');
  process.exit(1);
}

const ATTENDU = {
  contenir: ['horaires'],
  prise_medicament: ['id_prise', 'id_patient', 'heure_prevue', 'date_prise'],
  patient: ['contact_confiance_nom', 'contact_confiance_telephone'],
  notification: ['id_notification', 'cle', 'date_lecture'],
  code_connexion: [],
  jeton_usage_unique: [],
};

(async () => {
  const client = new Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: base,
    ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: true },
  });
  await client.connect();
  try {
    await client.query('SET default_transaction_read_only = on');
    const info = await client.query('SELECT current_database() AS db, current_user AS u, current_setting(\'search_path\') AS sp');
    console.log('Base :', info.rows[0].db, '| compte :', info.rows[0].u, '| search_path :', info.rows[0].sp);

    const m = await client.query(`SELECT to_regclass('schema_migrations') IS NOT NULL AS ok`);
    if (m.rows[0].ok) {
      const { rows } = await client.query('SELECT fichier, applique_le FROM schema_migrations ORDER BY fichier');
      console.log('Migrations notées :', rows.map((r) => `${r.fichier} (${r.applique_le.toISOString().slice(0, 16)})`).join(', ') || 'aucune');
    } else {
      console.log('Migrations notées : table schema_migrations absente');
    }

    for (const [table, colonnes] of Object.entries(ATTENDU)) {
      const { rows } = await client.query(
        `SELECT table_schema, column_name FROM information_schema.columns WHERE table_name = $1`, [table]);
      if (!rows.length) { console.log(`- ${table} : TABLE ABSENTE`); continue; }
      const schemas = [...new Set(rows.map((r) => r.table_schema))].join(',');
      const presentes = new Set(rows.map((r) => r.column_name));
      const manquantes = colonnes.filter((c) => !presentes.has(c));
      console.log(`- ${table} (schéma ${schemas}) : ${manquantes.length ? 'MANQUE ' + manquantes.join(', ') : 'ok'}`);
    }
  } finally {
    await client.end();
  }
})().catch((e) => { console.error(`Erreur : ${e.message}`); process.exit(1); });
