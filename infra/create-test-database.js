// Crée la base de test "docmadi_test" si elle n'existe pas, puis vérifie la connexion.
// Elle sert uniquement aux tests : on peut la vider ou la recréer sans risque
// pour la base du projet "docmadi".
// Usage : node create-test-database.js
const { Client } = require('pg');
const { getConfig, explainError } = require('./db-config');

const DB_NAME = 'docmadi_test';

async function createDatabaseIfMissing() {
  // La création se fait depuis la base de maintenance "postgres"
  const admin = new Client(getConfig('postgres'));
  await admin.connect();
  try {
    const { rowCount } = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [DB_NAME]
    );
    if (rowCount === 0) {
      // Nom constant défini dans le script (pas d'entrée utilisateur) : pas de risque d'injection
      await admin.query(`CREATE DATABASE "${DB_NAME}"`);
      console.log(`Base "${DB_NAME}" créée.`);
    } else {
      console.log(`Base "${DB_NAME}" déjà existante, rien à créer.`);
    }
  } finally {
    await admin.end().catch(() => {});
  }
}

async function verifyConnectionToDatabase() {
  const client = new Client(getConfig(DB_NAME));
  await client.connect();
  try {
    const { rows } = await client.query('SELECT current_database() AS db, current_user AS usr;');
    console.log(`Connexion à "${rows[0].db}" réussie (utilisateur : ${rows[0].usr}).`);
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  try {
    await createDatabaseIfMissing();
    await verifyConnectionToDatabase();
  } catch (err) {
    console.error('Échec :', err.code || '', err.message);
    console.error(explainError(err));
    process.exitCode = 1;
  }
}

main();