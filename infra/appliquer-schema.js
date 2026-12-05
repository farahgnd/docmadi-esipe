// Applique le schéma SQL (sql/01_schema.sql) puis les migrations sql/NN_*.sql sur une base Docmadi.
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

// Tables jamais lisibles par l'équipe Data (data_lecture) : identité, comptes, secrets, messages, journaux.
const TABLES_SENSIBLES = [
  'utilisateur', 'patient', 'medecin', 'administrateur', 'message', 'invitation', 'journal_acces',
  'code_connexion', 'jeton_usage_unique', 'schema_migrations', 'notification', 'quiz_resultat',
];

const lireSql = (fichier) => fs.readFileSync(path.join(__dirname, 'sql', fichier), 'utf8');

// Migrations : fichiers sql/NN_nom.sql avec NN >= 02, appliqués une seule fois, dans l'ordre.
// Plages réservées pour éviter les collisions : A = 10-19, B = 20-29, C = 30-39.
// Une migration déjà appliquée ne doit JAMAIS être modifiée : on en écrit une nouvelle.
const MIGRATION = /^(\d{2})_[a-z0-9_]+\.sql$/;
const listerMigrations = () =>
  fs.readdirSync(path.join(__dirname, 'sql'))
    .filter((f) => MIGRATION.test(f) && Number(f.slice(0, 2)) >= 2)
    .sort();

async function appliquerMigrations(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    fichier     VARCHAR(100) PRIMARY KEY,
    applique_le TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const { rows } = await client.query('SELECT fichier FROM schema_migrations');
  const deja = new Set(rows.map((r) => r.fichier));
  const aFaire = listerMigrations().filter((f) => !deja.has(f));

  for (const fichier of aFaire) {
    // Chaque migration est atomique : elle passe entièrement ou pas du tout.
    await client.query('BEGIN');
    try {
      await client.query(lireSql(fichier));
      await client.query('INSERT INTO schema_migrations (fichier) VALUES ($1)', [fichier]);
      await client.query('COMMIT');
      console.log(`Migration appliquée : ${fichier}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`migration ${fichier} : ${err.message}`);
    }
  }
  if (!aFaire.length) console.log('Aucune nouvelle migration.');

  // Le compte applicatif (api_prod / api_test) reçoit les droits sur les nouvelles tables.
  // Attention : sur Azure, setup-environnements.js donne PAR DÉFAUT la lecture de toute nouvelle table
  // à data_lecture. On la retire donc ici, à chaque exécution, sur les tables sensibles (identité,
  // comptes, secrets, messages, journaux). Toute nouvelle table sensible doit être ajoutée à TABLES_SENSIBLES.
  await client.query(`DO $$
    DECLARE
      app TEXT := CASE current_database() WHEN 'docmadi' THEN 'api_prod' WHEN 'docmadi_test' THEN 'api_test' END;
      t TEXT;
    BEGIN
      IF app IS NOT NULL AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app) THEN
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', app);
        EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', app);
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM %I', app);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'data_lecture') THEN
        FOREACH t IN ARRAY ARRAY[${TABLES_SENSIBLES.map((x) => `'${x}'`).join(', ')}] LOOP
          IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON %I FROM data_lecture', t);
          END IF;
        END LOOP;
      END IF;
    END $$`);
}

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
    await appliquerMigrations(client);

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
