// Redirige les e-mails des 3 comptes de DÉMO vers une boîte réelle, pour recevoir le code de connexion (MFA).
// Les adresses @exemple.test n'existent pas : en ligne, le code ne peut pas arriver.
// Chaque compte reçoit un alias « + » de la boîte donnée (ex. moi+patient@gmail.com) : tout arrive dans la
// même boîte, mais les comptes restent distincts. On se connecte toujours avec l'identifiant (patient.demo…).
//
// Usage (depuis Docmadi/), avec le compte administrateur de la base (comme appliquer-schema.js) :
//   node infra/emails-demo.js docmadi --confirmer-prod --boite moi@gmail.com
//   node infra/emails-demo.js docmadi --confirmer-prod --boite moi@gmail.com --restaurer   (retour à @exemple.test)
//
// ⚠️ creer-comptes-demo.js, simuler-historique.js et importer-csv.js retrouvent les comptes de démo par leur adresse @exemple.test :
// lancer --restaurer avant de les relancer.

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const { Client } = require('pg');

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--boite');
const boite = (args[args.indexOf('--boite') + 1] || '').trim().toLowerCase();
const restaurer = args.includes('--restaurer');

function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}
if (!['docmadi_test', 'docmadi'].includes(base)) arreter('indiquez la base cible : docmadi_test ou docmadi.');
if (base === 'docmadi' && !args.includes('--confirmer-prod')) arreter('pour la production, ajoutez --confirmer-prod.');
if (!args.includes('--boite') || !/^[^\s@+]+@[^\s@]+\.[^\s@]+$/.test(boite)) {
  arreter('indiquez --boite adresse@domaine (sans « + »).');
}
for (const v of ['PGHOST', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[v]) arreter(`la variable ${v} est vide dans infra/.env.`);
}

const [local, domaine] = boite.split('@');
const COMPTES = ['patient', 'soignant', 'admin'].map((cle) => ({
  identifiant: `${cle}.demo`,
  origine: `${cle}.demo@exemple.test`,
  alias: `${local}+${cle}@${domaine}`,
}));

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
    await client.query('BEGIN');
    for (const c of COMPTES) {
      const [de, vers] = restaurer ? [c.alias, c.origine] : [c.origine, c.alias];
      const { rows } = await client.query(
        'SELECT id_user, email FROM utilisateur WHERE lower(email) IN ($1, $2)', [c.origine, c.alias]);
      if (!rows.length) { console.log(`- ${c.identifiant} : compte introuvable, ignoré`); continue; }
      const u = rows[0];
      if (u.email.toLowerCase() === vers) { console.log(`- ${c.identifiant} : déjà ${vers}`); continue; }
      if (u.email.toLowerCase() !== de) { console.log(`- ${c.identifiant} : adresse inattendue, ignoré`); continue; }
      await client.query('UPDATE utilisateur SET email = $1 WHERE id_user = $2', [vers, u.id_user]);
      await client.query('UPDATE invitation SET email_destinataire = $1 WHERE id_user_active = $2', [vers, u.id_user]);
      console.log(`- ${c.identifiant} : ${de} -> ${vers}`);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
})().catch((e) => arreter(e.message));
