// Importe les CSV de données FICTIVES (dossier data/csv/) dans une base Docmadi.
//
// Usage (depuis le dossier infra/) :
//   node importer-csv.js docmadi_test                     -> import sur la base de test
//   node importer-csv.js docmadi_test --remplacer         -> supprime l'import précédent puis réimporte
//   node importer-csv.js docmadi --confirmer-prod         -> import en production
//
// Compte utilisé : l'administrateur de infra/.env. Tout se fait en une seule transaction :
// à la moindre ligne refusée, rien n'est importé et le script indique le fichier et la ligne.
// Les données importées utilisent des identifiants >= 1001 ; les comptes de démo ne sont pas touchés.

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const { Client } = require('pg');

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith('--'));
const remplacer = args.includes('--remplacer');
const dossierArg = args.find((a) => a.startsWith('--dossier='));
const dossier = dossierArg ? path.resolve(dossierArg.split('=')[1]) : path.join(__dirname, '..', 'data', 'csv');

function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}
if (!['docmadi_test', 'docmadi'].includes(base)) arreter('indiquez la base cible : docmadi_test ou docmadi.');
if (base === 'docmadi' && !args.includes('--confirmer-prod')) arreter('pour la production, ajoutez --confirmer-prod.');
if (!fs.existsSync(dossier)) arreter(`dossier introuvable : ${dossier}`);

// Ordre d'import (une table après celles qu'elle référence) et clé utilisée pour l'identifiant.
const TABLES = [
  ['utilisateur', 'id_user'], ['patient', 'id_patient'], ['medecin', 'id_medecin'],
  ['dossier_medical', 'id_dossier'], ['suivre', null], ['greffe', 'id_greffe'], ['dialyse', 'id_dialyse'],
  ['consultation', 'id_consultation'], ['mesure', 'id_mesure'], ['symptome', 'id_symptome'],
  ['resultat_biologique', 'id_resultat'], ['rendez_vous', 'id_rdv'], ['medicament', 'id_medicament'],
  ['prescription', 'id_prescription'], ['contenir', null], ['alerte', 'id_alerte'],
  ['contenu_educatif', 'id_contenu'], ['diffuser', null], ['message', 'id_message'],
];
// Suppression de l'import précédent (ordre inverse, identifiants >= 1001 uniquement).
const NETTOYAGE = [
  'DELETE FROM message WHERE id_message >= 1001',
  'DELETE FROM diffuser WHERE id_patient >= 1001 OR id_contenu >= 1001',
  'DELETE FROM contenu_educatif WHERE id_contenu >= 1001',
  'DELETE FROM alerte WHERE id_alerte >= 1001',
  'DELETE FROM contenir WHERE id_prescription >= 1001',
  'DELETE FROM prescription WHERE id_prescription >= 1001',
  'DELETE FROM medicament WHERE id_medicament >= 1001 AND id_medicament NOT IN (SELECT id_medicament FROM contenir)',
  'DELETE FROM rendez_vous WHERE id_rdv >= 1001',
  'DELETE FROM resultat_biologique WHERE id_resultat >= 1001',
  'DELETE FROM symptome WHERE id_symptome >= 1001',
  'DELETE FROM mesure WHERE id_mesure >= 1001',
  'DELETE FROM consultation WHERE id_consultation >= 1001',
  'DELETE FROM dialyse WHERE id_dialyse >= 1001',
  'DELETE FROM greffe WHERE id_greffe >= 1001',
  'DELETE FROM suivre WHERE id_patient >= 1001',
  'DELETE FROM dossier_medical WHERE id_dossier >= 1001',
  'DELETE FROM alerte WHERE id_medecin_traitant >= 1001',
  'DELETE FROM medecin WHERE id_medecin >= 1001',
  'DELETE FROM patient WHERE id_patient >= 1001',
  'DELETE FROM journal_acces WHERE id_user >= 1001',
  "DELETE FROM utilisateur WHERE id_user >= 1001 AND email LIKE '%@exemple.test'",
];
const TAILLE_LOT = 500;

function fichierDe(table) {
  const f = fs.readdirSync(dossier).find((n) => n.replace(/^\d+_/, '') === `${table}.csv`);
  return f ? path.join(dossier, f) : null;
}

(async () => {
  const client = new Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: base,
    ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: true },
  });
  let enCours = '';
  try {
    await client.connect();
    console.log(`Connecté à "${base}". Dossier : ${dossier}`);
    await client.query('BEGIN');

    const deja = await client.query('SELECT 1 FROM patient WHERE id_patient >= 1001 LIMIT 1');
    if (deja.rowCount && !remplacer) {
      throw new Error('des données importées existent déjà. Relancez avec --remplacer pour les remplacer');
    }
    if (remplacer) {
      for (const q of NETTOYAGE) await client.query(q);
      console.log('Import précédent supprimé.');
    }

    let total = 0;
    for (const [table, cle] of TABLES) {
      const fichier = fichierDe(table);
      if (!fichier) continue;
      const lignes = parse(fs.readFileSync(fichier, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
      if (!lignes.length) continue;
      const colonnes = Object.keys(lignes[0]);
      for (let i = 0; i < lignes.length; i += TAILLE_LOT) {
        const lot = lignes.slice(i, i + TAILLE_LOT);
        enCours = `${path.basename(fichier)}, lignes ${i + 2} à ${i + 1 + lot.length}`;
        const valeurs = [];
        const tuples = lot.map((ligne) => {
          const marques = colonnes.map((c) => {
            let v = ligne[c] === '' ? null : ligne[c];
            if (table === 'utilisateur' && c === 'password_hash' && v === null) v = '!compte-importe-sans-mot-de-passe';
            valeurs.push(v);
            return `$${valeurs.length}`;
          });
          return `(${marques.join(',')})`;
        });
        await client.query(`INSERT INTO ${table} (${colonnes.join(',')}) VALUES ${tuples.join(',')}`, valeurs);
      }
      // Les prochains identifiants créés par l'application partiront après les données importées.
      if (cle) {
        await client.query(
          `SELECT setval(pg_get_serial_sequence('${table}', '${cle}'), GREATEST((SELECT max(${cle}) FROM ${table}), 1))`
        );
      }
      console.log(`  ${table.padEnd(20)} ${String(lignes.length).padStart(6)} lignes`);
      total += lignes.length;
    }
    enCours = '';

    // Pour la démo : le soignant de démo suit tous les patients importés.
    const demo = await client.query(
      `INSERT INTO suivre (id_patient, id_medecin)
       SELECT p.id_patient, m.id_medecin FROM patient p
       CROSS JOIN medecin m JOIN utilisateur u ON u.id_user = m.id_user
       WHERE u.email = 'soignant.demo@exemple.test' AND p.id_patient >= 1001
       ON CONFLICT DO NOTHING`
    );
    if (demo.rowCount) console.log(`  Soignant de démo rattaché à ${demo.rowCount} patients.`);

    await client.query('COMMIT');
    console.log(`Import terminé : ${total} lignes dans "${base}".`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    arreter(`${enCours ? `${enCours} : ` : ''}${err.message}${err.detail ? ` (${err.detail})` : ''}. Rien n'a été importé.`);
  } finally {
    await client.end().catch(() => {});
  }
})();
