// Crée (ou met à jour) le compte de base du moteur de risque : moteur_lecture.
// Il hérite des droits de data_lecture (lecture des tables médicales seulement, aucune table sensible,
// aucune écriture) : le moteur a son propre secret et l'équipe Data garde le sien.
//
// Usage (depuis le dossier infra/, connecté avec le compte administrateur) :
//   $env:MOTEUR_PG_PASSWORD = "<mot de passe tiré au hasard>"; node creer-role-moteur.js --confirmer-prod
//
// Relançable : si le rôle existe, son mot de passe est remplacé (rotation du secret).
// Le mot de passe n'est jamais affiché, ni écrit ailleurs que dans PostgreSQL.

const { Client } = require('pg');

const ROLE = 'moteur_lecture';
const ROLE_PARENT = 'data_lecture';
const BASES = ['docmadi', 'docmadi_test'];

function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}
if (!process.argv.includes('--confirmer-prod')) arreter('ce rôle vaut pour tout le serveur (prod comprise) : ajoutez --confirmer-prod.');
for (const v of ['PGHOST', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[v]) arreter(`la variable ${v} est vide.`);
}
const motDePasse = process.env.MOTEUR_PG_PASSWORD || '';
if (motDePasse.length < 32) arreter('MOTEUR_PG_PASSWORD doit faire au moins 32 caractères.');

const quoteLiteral = (v) => `'${v.replace(/'/g, "''")}'`;
const masquer = (texte) => (texte && texte.includes(motDePasse) ? '[contenu masqué]' : texte);

(async () => {
  const client = new Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE || 'docmadi',
    ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: true },
  });
  await client.connect();
  try {
    const parent = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [ROLE_PARENT]);
    if (!parent.rowCount) throw new Error(`le rôle ${ROLE_PARENT} n'existe pas (lancer setup-environnements.js d'abord).`);
    const { rowCount: existe } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [ROLE]);
    // INHERIT : le rôle utilise directement les droits de data_lecture dont il est membre.
    const attributs = 'LOGIN NOCREATEDB NOCREATEROLE INHERIT CONNECTION LIMIT 5';
    await client.query(existe
      ? `ALTER ROLE ${ROLE} WITH ${attributs} PASSWORD ${quoteLiteral(motDePasse)}`
      : `CREATE ROLE ${ROLE} WITH NOSUPERUSER ${attributs} PASSWORD ${quoteLiteral(motDePasse)}`)
      .catch((err) => { throw new Error(masquer(err.message)); });
    await client.query(`GRANT ${ROLE_PARENT} TO ${ROLE}`);
    for (const base of BASES) {
      const b = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [base]);
      if (b.rowCount) await client.query(`GRANT CONNECT ON DATABASE ${base} TO ${ROLE}`);
    }
    // Contrôle : le rôle lit les tables médicales mais pas les tables sensibles.
    const { rows } = await client.query(
      `SELECT has_table_privilege($1, 'mesure', 'SELECT') AS mesure,
              has_table_privilege($1, 'utilisateur', 'SELECT') AS utilisateur,
              has_table_privilege($1, 'mesure', 'INSERT') AS ecriture`, [ROLE]);
    console.log(`Rôle "${ROLE}" ${existe ? 'mis à jour (nouveau mot de passe)' : 'créé'}, membre de ${ROLE_PARENT}.`);
    console.log(`Contrôle sur ${client.database} : lecture mesure = ${rows[0].mesure}, lecture utilisateur = ${rows[0].utilisateur}, écriture = ${rows[0].ecriture}`);
    if (!rows[0].mesure || rows[0].utilisateur || rows[0].ecriture) console.warn('Attention : droits inattendus, à vérifier avant de brancher le moteur.');
  } finally {
    await client.end();
  }
})().catch((e) => arreter(masquer(e.message) || e.code));
