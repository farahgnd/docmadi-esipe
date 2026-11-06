// Étape 4 : vérifie que chaque rôle a exactement les accès prévus.
// Pour chaque test, affiche le résultat réel :
//   OK      = PostgreSQL accepte l'action
//   REFUSÉ  = PostgreSQL refuse l'action (droits insuffisants)
//   ERREUR  = problème technique (mot de passe, réseau, etc.), ce n'est pas un refus de droits
// Puis indique si ce résultat est conforme à ce qui est attendu. Aucun mot de passe n'est affiché.
// La table de test est créée par farah_admin dans docmadi_test, puis supprimée à la fin.
// Usage : npm run verifier-acces
const { Client } = require('pg');
const { getConfig, getRoleConfig, explainError, ROLES, checkRolePasswords } = require('./db-config');

const DB_PROD = 'docmadi';
const DB_TEST = 'docmadi_test';
const TABLE_TEST = 'verif_acces_tmp';
const CODE_REFUS = '42501'; // insufficient_privilege : PostgreSQL refuse l'accès
const CODE_MOT_DE_PASSE = '28P01'; // password authentication failed

const ROLE_PAR_NOM = Object.fromEntries(ROLES.map((r) => [r.name, r]));
const bilan = { total: 0, ecarts: 0 };

function classer(err) {
  if (err.code === CODE_REFUS) return { etat: 'REFUSÉ' };
  if (err.code === CODE_MOT_DE_PASSE) {
    return { etat: 'ERREUR', detail: 'Mot de passe du rôle incorrect : vérifiez la variable correspondante dans .env.' };
  }
  return { etat: 'ERREUR', detail: explainError(err) };
}

// Ouvre une connexion avec le rôle et la base demandés, exécute `action`, puis referme la connexion.
// Si `annuler` est vrai, l'action est faite dans une transaction annulée : rien n'est conservé.
async function essayer(roleName, dbName, action, annuler = false) {
  let client;
  try {
    client = new Client(getRoleConfig(ROLE_PAR_NOM[roleName], dbName));
    await client.connect();
  } catch (err) {
    return classer(err);
  }
  try {
    if (annuler) await client.query('BEGIN');
    await action(client);
    if (annuler) await client.query('ROLLBACK');
    return { etat: 'OK' };
  } catch (err) {
    if (annuler) await client.query('ROLLBACK').catch(() => {});
    return classer(err);
  } finally {
    await client.end().catch(() => {});
  }
}

function afficher(titre, attendu, resultat) {
  bilan.total++;
  const conforme = resultat.etat === attendu;
  if (!conforme) bilan.ecarts++;
  const marque = conforme ? '[CONFORME]' : '[ÉCART]   ';
  console.log(`${marque} ${titre.padEnd(56)} ${resultat.etat.padEnd(8)} (attendu : ${attendu})`);
  if (!conforme && resultat.detail) console.log(`             → ${resultat.detail}`);
}

const connexion = (c) => c.query('SELECT 1');
const T = `public.${TABLE_TEST}`;

const testsConnexion = [
  { titre: 'api_prod      → docmadi       (connexion)', attendu: 'OK', role: 'api_prod', base: DB_PROD },
  { titre: 'api_prod      → docmadi_test  (connexion)', attendu: 'REFUSÉ', role: 'api_prod', base: DB_TEST },
  { titre: 'api_test      → docmadi_test  (connexion)', attendu: 'OK', role: 'api_test', base: DB_TEST },
  { titre: 'api_test      → docmadi       (connexion)', attendu: 'REFUSÉ', role: 'api_test', base: DB_PROD },
  { titre: 'data_lecture  → docmadi       (connexion)', attendu: 'OK', role: 'data_lecture', base: DB_PROD },
  { titre: 'data_lecture  → docmadi_test  (connexion)', attendu: 'OK', role: 'data_lecture', base: DB_TEST },
];

const testsDroits = [
  { titre: 'data_lecture : lire (SELECT) la table de test', attendu: 'OK', role: 'data_lecture', base: DB_TEST,
    action: (c) => c.query(`SELECT * FROM ${T}`) },
  { titre: 'data_lecture : écrire (INSERT) dans la table de test', attendu: 'REFUSÉ', role: 'data_lecture', base: DB_TEST, annuler: true,
    action: (c) => c.query(`INSERT INTO ${T} (note) VALUES ('test')`) },
  { titre: 'data_lecture : supprimer (DELETE) dans la table de test', attendu: 'REFUSÉ', role: 'data_lecture', base: DB_TEST, annuler: true,
    action: (c) => c.query(`DELETE FROM ${T}`) },
  { titre: 'api_test : écrire (INSERT) dans la table de test', attendu: 'OK', role: 'api_test', base: DB_TEST,
    action: (c) => c.query(`INSERT INTO ${T} (note) VALUES ('test')`) },
  { titre: 'api_test : supprimer (DELETE) dans la table de test', attendu: 'OK', role: 'api_test', base: DB_TEST,
    action: (c) => c.query(`DELETE FROM ${T}`) },
];

// Création de tables : doit être refusée. Si elle réussissait par erreur, la transaction est annulée.
const testsCreation = [
  { titre: 'api_prod      : créer une table (docmadi)', attendu: 'REFUSÉ', role: 'api_prod', base: DB_PROD },
  { titre: 'api_test      : créer une table (docmadi_test)', attendu: 'REFUSÉ', role: 'api_test', base: DB_TEST },
  { titre: 'data_lecture  : créer une table (docmadi_test)', attendu: 'REFUSÉ', role: 'data_lecture', base: DB_TEST },
];

async function main() {
  // Vérifie les mots de passe AVANT de se connecter
  checkRolePasswords();

  let admin;
  let tableCreee = false;
  let connecte = false;
  try {
    admin = new Client(getConfig(DB_TEST));
    await admin.connect();
    connecte = true;

    // Préparation : table de test créée par farah_admin (les droits viennent des privilèges par défaut)
    await admin.query(`DROP TABLE IF EXISTS ${T}`);
    await admin.query(`CREATE TABLE ${T} (id integer GENERATED BY DEFAULT AS IDENTITY, note text)`);
    tableCreee = true;

    console.log('== Connexions (chaque rôle n\'accède qu\'à ses bases)');
    for (const t of testsConnexion) {
      afficher(t.titre, t.attendu, await essayer(t.role, t.base, connexion));
    }

    console.log('');
    console.log('== Droits sur les tables');
    for (const t of testsDroits) {
      afficher(t.titre, t.attendu, await essayer(t.role, t.base, t.action, t.annuler));
    }

    console.log('');
    console.log('== Création de tables / de bases (doit être refusée)');
    const creer = (c) => c.query(`CREATE TABLE public.verif_creation_refusee (id integer)`);
    for (const t of testsCreation) {
      afficher(t.titre, t.attendu, await essayer(t.role, t.base, creer, true));
    }

    console.log('');
    console.log('== Attributs des rôles (pas de superutilisateur, pas de CREATEDB, pas de CREATEROLE)');
    const { rows } = await admin.query(
      'SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = ANY($1)',
      [ROLES.map((r) => r.name)]
    );
    for (const role of ROLES) {
      const r = rows.find((x) => x.rolname === role.name);
      const conforme = Boolean(r && r.rolcanlogin && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole);
      afficher(`${role.name} : LOGIN, sans SUPERUSER / CREATEDB / CREATEROLE`, 'OK', {
        etat: conforme ? 'OK' : 'ÉCART',
        detail: r ? 'Attributs du rôle différents de ceux attendus : relancez npm run setup-env.' : 'Rôle introuvable : relancez npm run setup-env.',
      });
    }
  } catch (err) {
    console.error('Échec de la vérification :', err.code || '', err.message);
    console.error(explainError(err));
    bilan.ecarts++;
  } finally {
    if (connecte && tableCreee) {
      try {
        await admin.query(`DROP TABLE IF EXISTS ${T}`);
        console.log('');
        console.log(`Table de test "${TABLE_TEST}" supprimée (${DB_TEST}).`);
      } catch (err) {
        console.error(`Impossible de supprimer la table de test "${TABLE_TEST}" : ${err.message}`);
        bilan.ecarts++;
      }
    }
    if (connecte) await admin.end().catch(() => {});
  }

  console.log('');
  if (bilan.ecarts === 0) {
    console.log(`Bilan : ${bilan.total} contrôles, tous conformes.`);
  } else {
    console.log(`Bilan : ${bilan.ecarts} écart(s) sur ${bilan.total} contrôles. Voir les lignes [ÉCART] ci-dessus.`);
    process.exitCode = 1;
  }
}

main();
