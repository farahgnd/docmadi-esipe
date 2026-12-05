// Prépare la base PostgreSQL LOCALE (docker-compose.yml) en une commande :
// remise à zéro, schéma + migrations, import des CSV fictifs, comptes de démo.
//
// Usage (depuis la racine du projet, après "docker compose up -d") :
//   node infra/seed-local.js
//
// Garde-fou : ce script force la connexion sur 127.0.0.1:5433 et refuse toute autre adresse.
// Il ne peut donc jamais toucher aux bases Azure, même si infra/.env pointe dessus
// (dotenv ne remplace pas les variables déjà définies ici).
const { spawnSync } = require('child_process');

const LOCAL = {
  PGHOST: '127.0.0.1',
  PGPORT: '5433',
  PGUSER: 'postgres',
  PGPASSWORD: 'local', // ignoré : authentification "trust" en local
  PGSSL: 'off',
};

if (!['127.0.0.1', 'localhost'].includes(LOCAL.PGHOST)) {
  console.error('Refusé : seed-local ne fonctionne que sur une base locale.');
  process.exit(1);
}

const env = { ...process.env, ...LOCAL };
const etapes = [
  ['Schéma + migrations (remise à zéro)', ['appliquer-schema.js', 'docmadi_test', '--reset']],
  ['Import des CSV fictifs', ['importer-csv.js', 'docmadi_test']],
  ['Comptes de démo', ['creer-comptes-demo.js', 'docmadi_test']],
  ['Historique récent de patient.demo', ['simuler-historique.js', 'docmadi_test']],
  ['Contenus éducatifs (fiches, quiz, FAQ)', ['importer-contenus.js', 'docmadi_test']],
];

for (const [titre, args] of etapes) {
  console.log(`\n== ${titre}`);
  const r = spawnSync(process.execPath, args, { cwd: __dirname, env, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\nÉchec à l'étape « ${titre} ». La base locale est-elle démarrée (docker compose up -d) ?`);
    process.exit(r.status || 1);
  }
}

console.log(`
Base locale prête. Dans api/.env :
  PGHOST=127.0.0.1  PGPORT=5433  PGDATABASE=docmadi_test  PGUSER=api_test  PGSSL=off
(PGPASSWORD peut rester vide en local.)`);
