// Crée (ou réinitialise) trois comptes FICTIFS pour tester la connexion :
// un patient, un soignant (médecin) et un administrateur.
//
// Usage (depuis le dossier infra/) :
//   node creer-comptes-demo.js docmadi_test
//   node creer-comptes-demo.js docmadi --confirmer-prod
//
// Chaque lancement génère de NOUVEAUX mots de passe, affichés une seule fois :
// notez-les dans un gestionnaire de mots de passe. Ils ne sont stockés que hachés (bcrypt).

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith('--'));
if (!['docmadi_test', 'docmadi'].includes(base)) {
  console.error('Erreur : indiquez la base cible : docmadi_test ou docmadi.');
  process.exit(1);
}
if (base === 'docmadi' && !args.includes('--confirmer-prod')) {
  console.error('Erreur : pour la production, ajoutez --confirmer-prod.');
  process.exit(1);
}

for (const v of ['PGHOST', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[v]) {
    console.error(`Erreur : la variable ${v} est vide (session PowerShell ou infra/.env).`);
    process.exit(1);
  }
}

// Mot de passe de 16 caractères sans caractères ambigus.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const motDePasse = () => Array.from(crypto.randomBytes(16), (b) => ALPHABET[b % ALPHABET.length]).join('');

const COMPTES = [
  { username: 'patient.demo', email: 'patient.demo@exemple.test', role: 'patient' },
  { username: 'soignant.demo', email: 'soignant.demo@exemple.test', role: 'medecin' },
  { username: 'admin.demo', email: 'admin.demo@exemple.test', role: 'admin' },
];

(async () => {
  const client = new Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: base,
    ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: true },
  });
  const resultats = [];
  try {
    await client.connect();
    await client.query('BEGIN');
    const ids = {};
    for (const c of COMPTES) {
      const mdp = motDePasse();
      const hash = await bcrypt.hash(mdp, 12);
      const { rows } = await client.query(
        `INSERT INTO utilisateur (username, email, password_hash, role, statut_compte)
         VALUES ($1, $2, $3, $4, 'actif')
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, statut_compte = 'actif'
         RETURNING id_user`,
        [c.username, c.email, hash, c.role]
      );
      ids[c.role] = rows[0].id_user;
      resultats.push({ ...c, mdp });
    }

    // Profils fictifs liés aux comptes (créés une seule fois).
    const patient = await client.query(
      `INSERT INTO patient (id_user, nom, prenom, date_naissance, groupe_sanguin, telephone)
       VALUES ($1, 'Démo', 'Alice', '1972-05-14', 'O+', '0600000000')
       ON CONFLICT (id_user) DO UPDATE SET nom = EXCLUDED.nom RETURNING id_patient`,
      [ids.patient]
    );
    await client.query(
      `INSERT INTO dossier_medical (id_patient, sexe, taille_cm, statut_parcours, centre_hospitalier)
       VALUES ($1, 'F', 165, 'greffe', 'CHU Démo') ON CONFLICT (id_patient) DO NOTHING`,
      [patient.rows[0].id_patient]
    );
    const medecin = await client.query(
      `INSERT INTO medecin (id_user, nom, prenom, numero_rpps, specialite)
       VALUES ($1, 'Martin', 'Paul', '10000000099', 'nephrologie')
       ON CONFLICT (id_user) DO UPDATE SET nom = EXCLUDED.nom RETURNING id_medecin`,
      [ids.medecin]
    );
    await client.query(
      'INSERT INTO suivre (id_patient, id_medecin) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [patient.rows[0].id_patient, medecin.rows[0].id_medecin]
    );
    await client.query(
      `INSERT INTO administrateur (id_user, niveau_acces) VALUES ($1, 3) ON CONFLICT (id_user) DO NOTHING`,
      [ids.admin]
    );
    await client.query('COMMIT');

    console.log(`Comptes fictifs prêts dans "${base}". Notez ces mots de passe : ils ne seront plus affichés.\n`);
    for (const r of resultats) {
      const affiche = r.role === 'medecin' ? 'soignant' : r.role;
      console.log(`  ${affiche.padEnd(9)} ${r.email.padEnd(28)} ${r.mdp}`);
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    // Certaines erreurs réseau (AggregateError) n'ont pas de message : on affiche le code et les détails.
    const details = (err.errors || []).map((e) => e.message || e.code).filter(Boolean).join(' ; ');
    console.error(`Erreur : ${err.message || err.code || err.name}${details ? ` (${details})` : ''}`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
})();
