// Étape 3 : crée les deux environnements (docmadi = prod, docmadi_test = test), les trois rôles
// applicatifs et leurs droits minimaux. Idempotent : on peut le relancer sans erreur.
// Aucune table métier n'est créée. Aucun mot de passe n'est affiché.
// Usage : npm run setup-env
const { Client } = require('pg');
const { getConfig, explainError, ROLES, checkRolePasswords } = require('./db-config');

const DB_PROD = 'docmadi';
const DB_TEST = 'docmadi_test';
const DATA_ROLE = 'data_lecture';

// Les noms viennent de constantes du script (pas d'entrée utilisateur), on les échappe quand même.
function quoteIdent(name) {
  return '"' + name.replace(/"/g, '""') + '"';
}

// Littéral SQL pour le mot de passe : CREATE ROLE / ALTER ROLE ne reçoivent pas de paramètres liés.
// Suppose standard_conforming_strings = on (valeur par défaut de PostgreSQL).
function quoteLiteral(value) {
  return "'" + value.replace(/'/g, "''") + "'";
}

async function ensureDatabase(admin, dbName) {
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (rowCount === 0) {
    await admin.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
    console.log(`Base "${dbName}" créée.`);
  } else {
    console.log(`Base "${dbName}" déjà existante, rien à créer.`);
  }
}

// Retire le mot de passe d'un texte d'erreur : un message PostgreSQL peut recopier une partie de la requête
function masquer(texte, secret) {
  if (!texte) return texte;
  return texte.includes(secret) ? '[contenu masqué]' : texte;
}

async function ensureRole(admin, role, password) {
  const { rows } = await admin.query('SELECT rolsuper FROM pg_roles WHERE rolname = $1', [role.name]);
  const existe = rows.length > 0;
  if (existe && rows[0].rolsuper) {
    throw new Error(`rôle "${role.name}" : il est superutilisateur, à corriger avant de continuer`);
  }
  // Attributs et mot de passe sont (ré)appliqués à chaque lancement : le .env fait foi.
  // NOSUPERUSER n'est écrit que dans CREATE : PostgreSQL refuse ALTER ... NOSUPERUSER sauf pour un superutilisateur.
  const attributs = 'LOGIN NOCREATEDB NOCREATEROLE NOINHERIT';
  const sql = existe
    ? `ALTER ROLE ${quoteIdent(role.name)} WITH ${attributs} PASSWORD ${quoteLiteral(password)}`
    : `CREATE ROLE ${quoteIdent(role.name)} WITH NOSUPERUSER ${attributs} PASSWORD ${quoteLiteral(password)}`;
  try {
    await admin.query(sql);
  } catch (err) {
    const e = new Error(`rôle "${role.name}" : ${masquer(err.message, password)}`);
    e.code = err.code;
    e.detail = masquer(err.detail, password);
    throw e;
  }
  console.log(`Rôle "${role.name}" ${existe ? 'mis à jour (attributs et mot de passe)' : 'créé'}.`);
}

// Droits d'une base. Les droits sur les objets et les privilèges par défaut sont propres à chaque base,
// donc cette fonction est appelée une fois par base.
async function configurerBase(dbName, apiRole) {
  const db = quoteIdent(dbName);
  const api = quoteIdent(apiRole);
  const lecture = quoteIdent(DATA_ROLE);
  // Propriétaire des futures tables : le compte admin (PGUSER, farah_admin)
  const proprietaire = quoteIdent(process.env.PGUSER);

  const requetes = [
    // Personne (PUBLIC) ne peut se connecter, créer des tables temporaires ni créer dans le schéma public
    `REVOKE CONNECT, TEMPORARY ON DATABASE ${db} FROM PUBLIC`,
    `REVOKE CREATE ON SCHEMA public FROM PUBLIC`,
    // Seuls les rôles prévus peuvent se connecter et voir le schéma
    `GRANT CONNECT ON DATABASE ${db} TO ${api}, ${lecture}`,
    `GRANT USAGE ON SCHEMA public TO ${api}, ${lecture}`,
    // Droits sur les tables et séquences existantes
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${api}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${api}`,
    `GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${lecture}`,
    // Droits automatiques sur les futures tables et séquences créées par le compte admin
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${proprietaire} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${api}`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${proprietaire} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${api}`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${proprietaire} IN SCHEMA public GRANT SELECT ON TABLES TO ${lecture}`,
  ];

  const client = new Client(getConfig(dbName));
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const sql of requetes) {
      await client.query(sql);
    }
    await client.query('COMMIT');
    console.log(`Droits de la base "${dbName}" appliqués (rôle applicatif : ${apiRole}, lecture : ${DATA_ROLE}).`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  // Vérifie les mots de passe AVANT de se connecter à la base
  checkRolePasswords();

  try {
    // Création des bases et des rôles depuis la base de maintenance "postgres"
    const admin = new Client(getConfig('postgres'));
    await admin.connect();
    try {
      await ensureDatabase(admin, DB_PROD);
      await ensureDatabase(admin, DB_TEST);
      for (const role of ROLES) {
        await ensureRole(admin, role, process.env[role.envVar]);
      }
    } finally {
      await admin.end().catch(() => {});
    }

    await configurerBase(DB_PROD, 'api_prod');
    await configurerBase(DB_TEST, 'api_test');

    console.log('');
    console.log('Environnements prêts. Vérification : npm run verifier-acces');
  } catch (err) {
    console.error('Échec :', err.code || '', err.message);
    if (err.detail) console.error('Détail :', err.detail);
    console.error(explainError(err));
    process.exitCode = 1;
  }
}

main();
