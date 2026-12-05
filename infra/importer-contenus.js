// Importe les contenus éducatifs de départ (data/contenus.json) : fiches, quiz et FAQ, publiés.
//
// Usage (depuis le dossier infra/) :
//   node importer-contenus.js docmadi_test
//   node importer-contenus.js docmadi --confirmer-prod
//
// Relançable : un contenu déjà importé (même « cle ») n'est pas modifié, pour ne pas écraser les
// corrections faites ensuite dans le back-office. Auteur : le premier compte administrateur.
// Nécessite la migration 31 (node appliquer-schema.js …).

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const path = require('path');
const { Client } = require('pg');

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith('--'));
function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}
if (!['docmadi_test', 'docmadi'].includes(base)) arreter('indiquez la base cible : docmadi_test ou docmadi.');
if (base === 'docmadi' && !args.includes('--confirmer-prod')) arreter('pour la production, ajoutez --confirmer-prod.');
for (const v of ['PGHOST', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[v]) arreter(`la variable ${v} est vide (session PowerShell ou infra/.env).`);
}

const donnees = require(path.join(__dirname, '..', 'data', 'contenus.json'));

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
  const bilan = { article: 0, quiz: 0, faq: 0, deja: 0 };
  try {
    await client.query('BEGIN');
    const admin = await client.query('SELECT min(id_admin) AS id FROM administrateur');
    if (!admin.rows[0].id) throw new Error('aucun compte administrateur (auteur des contenus).');
    const idAdmin = admin.rows[0].id;

    // Insère le contenu s'il n'existe pas ; renvoie son id, ou null s'il était déjà là.
    const inserer = async (cle, type, champs) => {
      const r = await client.query(
        `INSERT INTO contenu_educatif (id_admin, titre, description, type_contenu, categorie, resume, contenu, ordre,
                                       statut, deja_publie, date_publication, date_maj, cle_import)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'publie', true, CURRENT_DATE, now(), $9)
         ON CONFLICT (cle_import) DO NOTHING RETURNING id_contenu`,
        [idAdmin, champs.titre, champs.resume || null, type, champs.categorie || null, champs.resume || null,
          champs.contenu || null, champs.ordre || null, cle]);
      if (!r.rows[0]) { bilan.deja += 1; return null; }
      bilan[type] += 1;
      return r.rows[0].id_contenu;
    };

    for (const a of donnees.articles) {
      await inserer(a.cle, 'article', a);
    }
    for (const q of donnees.quiz) {
      const id = await inserer(q.cle, 'quiz', { titre: q.titre });
      if (!id) continue;
      for (const [i, question] of q.questions.entries()) {
        await client.query(
          `INSERT INTO quiz_question (id_contenu, ordre, enonce, choix, bonne_reponse, explication)
           VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
          [id, i + 1, question.enonce, JSON.stringify(question.choix), question.bonneReponse, question.explication || null]);
      }
    }
    for (const [i, f] of donnees.faq.entries()) {
      await inserer(f.cle, 'faq', { titre: f.question, contenu: f.reponse, ordre: i + 1 });
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
  console.log(`Contenus éducatifs dans "${base}" : ${bilan.article} fiche(s), ${bilan.quiz} quiz, `
    + `${bilan.faq} question(s) de FAQ ajoutés ; ${bilan.deja} déjà présent(s), non modifiés.`);
})().catch((e) => arreter(e.message || e.code));
