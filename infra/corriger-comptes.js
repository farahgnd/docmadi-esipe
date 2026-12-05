// Corrige des comptes de test qui ne doivent pas rester tels quels en production :
//  --email-fictif <ids>  remplace l'adresse par <nom d'utilisateur>@exemple.test (adresse réelle d'un inconnu, par ex.)
//  --suspendre <ids>     suspend le compte (doublon, compte abandonné) ; rien n'est supprimé
// Les identifiants (id_user) sont passés en argument : aucune adresse réelle n'est écrite dans le code.
//
// Usage (depuis le dossier infra/, connecté avec le compte administrateur) :
//   node corriger-comptes.js docmadi --confirmer-prod --email-fictif 1209,1211 --suspendre 1210            (aperçu)
//   node corriger-comptes.js docmadi --confirmer-prod --email-fictif 1209,1211 --suspendre 1210 --appliquer
//
// Sans --appliquer, rien n'est écrit : le script affiche seulement ce qu'il ferait.
// Avec --appliquer, tout se fait en une transaction ; les liens d'activation ou de réinitialisation
// encore valides de ces comptes sont annulés, pour qu'aucun mail ne parte plus vers l'ancienne adresse.

const { Client } = require('pg');

const args = process.argv.slice(2);
const valeur = (option) => { const i = args.indexOf(option); return i >= 0 ? args[i + 1] || '' : ''; };
const base = args.find((a, i) => !a.startsWith('--') && !['--email-fictif', '--suspendre'].includes(args[i - 1]));
const appliquer = args.includes('--appliquer');

function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}
const lireIds = (texte) => (texte ? texte.split(',').map((x) => x.trim()) : []).map((x) => {
  if (!/^[1-9]\d{0,9}$/.test(x)) arreter(`identifiant invalide : « ${x} ».`);
  return Number(x);
});

if (!['docmadi_test', 'docmadi'].includes(base)) arreter('indiquez la base cible : docmadi_test ou docmadi.');
if (base === 'docmadi' && !args.includes('--confirmer-prod')) arreter('pour la production, ajoutez --confirmer-prod.');
const aFictif = lireIds(valeur('--email-fictif'));
const aSuspendre = lireIds(valeur('--suspendre'));
if (!aFictif.length && !aSuspendre.length) arreter('rien à faire : indiquez --email-fictif et/ou --suspendre.');
for (const v of ['PGHOST', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[v]) arreter(`la variable ${v} est vide.`);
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
  await client.connect();
  const lignes = [];
  try {
    await client.query('BEGIN');
    // Annule les liens encore valides d'un compte (la table n'existe qu'après la migration 10).
    const annulerJetons = (id) => client.query(
      'UPDATE jeton_usage_unique SET utilise_le = now() WHERE id_user = $1 AND utilise_le IS NULL', [id])
      .catch((e) => { if (e.code !== '42P01') throw e; return { rowCount: 0 }; });

    for (const id of aFictif) {
      const { rows: [u] } = await client.query('SELECT id_user, username, email, role FROM utilisateur WHERE id_user = $1', [id]);
      if (!u) { lignes.push(`- ${id} : introuvable, ignoré`); continue; }
      if (/@exemple\.test$/i.test(u.email)) { lignes.push(`- ${id} : déjà ${u.email}`); continue; }
      if (u.username.endsWith('.demo')) { lignes.push(`- ${id} : compte de démo, ignoré (voir emails-demo.js)`); continue; }
      const nouvelle = `${u.username.toLowerCase().replace(/[^a-z0-9._-]/g, '')}@exemple.test`;
      const pris = await client.query('SELECT 1 FROM utilisateur WHERE lower(email) = $1 AND id_user <> $2', [nouvelle, id]);
      if (pris.rowCount) { lignes.push(`- ${id} : ${nouvelle} déjà utilisée, ignoré`); continue; }
      lignes.push(`- ${id} (${u.role}) : ${u.email} -> ${nouvelle}`);
      if (appliquer) {
        await client.query('UPDATE utilisateur SET email = $1 WHERE id_user = $2', [nouvelle, id]);
        await client.query(
          'UPDATE invitation SET email_destinataire = $1 WHERE id_user_active = $2 OR lower(email_destinataire) = lower($3)',
          [nouvelle, id, u.email]);
        await annulerJetons(id);
      }
    }
    for (const id of aSuspendre) {
      const { rows: [u] } = await client.query('SELECT id_user, email, role, statut_compte FROM utilisateur WHERE id_user = $1', [id]);
      if (!u) { lignes.push(`- ${id} : introuvable, ignoré`); continue; }
      if (u.statut_compte === 'suspendu') { lignes.push(`- ${id} : déjà suspendu`); continue; }
      lignes.push(`- ${id} (${u.role}, ${u.email}) : ${u.statut_compte} -> suspendu`);
      if (appliquer) {
        await client.query(`UPDATE utilisateur SET statut_compte = 'suspendu' WHERE id_user = $1`, [id]);
        await annulerJetons(id);
      }
    }
    await client.query(appliquer ? 'COMMIT' : 'ROLLBACK');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
  console.log(`${appliquer ? 'Corrections appliquées' : 'APERÇU (rien n\'est écrit ; ajoutez --appliquer)'} dans "${base}" :`);
  console.log(lignes.join('\n'));
})().catch((e) => arreter(e.message || e.code));
