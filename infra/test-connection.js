// Étape 1 : vérifie la connexion au serveur PostgreSQL et affiche la version.
// Usage : npm test
const { Client } = require('pg');
const { getConfig, explainError } = require('./db-config');

async function main() {
  const client = new Client(getConfig());
  try {
    await client.connect();
    const { rows } = await client.query('SELECT version();');
    console.log('Connexion réussie.');
    console.log(rows[0].version);
  } catch (err) {
    console.error('Échec de la connexion :', err.code || '', err.message);
    console.error(explainError(err));
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

main();
