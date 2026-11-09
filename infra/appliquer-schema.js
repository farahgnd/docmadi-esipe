// Applique le schéma SQL (sql/01_schema.sql) sur une base Docmadi.
//
// Usage (depuis le dossier infra/) :
//   node appliquer-schema.js docmadi_test            -> crée les tables sur la base de test
//   node appliquer-schema.js docmadi_test --reset    -> supprime puis recrée les tables (TEST uniquement)
//   node appliquer-schema.js docmadi --confirmer-prod -> crée les tables en production
//
// Se connecte avec le compte administrateur défini dans infra/.env
// (PGHOST, PGPORT, PGUSER, PGPASSWORD). Le mot de passe n'est jamais affiché.

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const BASES_AUTORISEES = ['docmadi_test', 'docmadi'];
const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith('--'));
const reset = args.includes('--reset');
const confirmerProd = args.includes('--confirmer-prod');

function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}

if (!BASES_AUTORISEES.includes(base)) {
  arreter(`indiquez la base cible : ${BASES_AUTORISEES.join(' ou ')}.`);
}
if (base === 'docmadi' && !confirmerProd) {
  arreter('pour la production, ajoutez --confirmer-prod (après avoir validé sur docmadi_test).');
}
if (reset && base !== 'docmadi_test') {
  arreter('--reset est interdit hors de docmadi_test.');
}
for (const v of ['PGHOST', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[v]) arreter(`la variable ${v} est vide dans infra/.env.`);
}

const lireSql = (fichier) => fs.readFileSync(path.join(__dirname, 'sql', fichier), 'utf8');

(async () => {
  const client = new Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: base,
    // SSL obligatoire sur Azure. PGSSL=off sert uniquement aux tests sur un PostgreSQL local.
    ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: true },
  });

  try {
    await client.connect();
    console.log(`Connecté à "${base}" en tant que ${process.env.PGUSER}.`);

    if (reset) {
      await client.query(lireSql('00_reset_test.sql'));
      console.log('Tables de test supprimées.');
    }

    await client.query(lireSql('01_schema.sql'));

    const { rows } = await client.query(`
      SELECT c.relname AS table_name,
             has_table_privilege('data_lecture', c.oid, 'SELECT') AS lecture_data
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname`);
    console.log(`Schéma appliqué : ${rows.length} tables dans "${base}".`);
    for (const r of rows) {
      console.log(`  - ${r.table_name.padEnd(22)} lecture équipe Data : ${r.lecture_data ? 'oui' : 'non'}`);
    }
  } catch (err) {
    // On affiche le message de PostgreSQL, jamais la configuration de connexion.
    arreter(`${err.message}${err.code ? ` (code ${err.code})` : ''}`);
  } finally {
    await client.end().catch(() => {});
  }
})();
