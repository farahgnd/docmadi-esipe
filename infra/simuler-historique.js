// Donne au compte de démo patient.demo un historique FICTIF récent, pour que la démo ait du contenu :
// saisies des 30 derniers jours, greffe, ordonnance avec horaires, prises confirmées, un rendez-vous à venir
// (avec son créneau), un échange de messages et une alerte ouverte. Le soignant de démo suit ce patient.
//
// Usage (depuis le dossier infra/, avec le compte administrateur de infra/.env) :
//   node simuler-historique.js docmadi_test
//   node simuler-historique.js docmadi --confirmer-prod
//
// Relançable : il ne complète que ce qui manque (jours sans saisie, ordonnance absente, etc.)
// et ne touche qu'aux comptes patient.demo et soignant.demo. Tout se fait en une transaction.
// Prérequis : comptes de démo créés (creer-comptes-demo.js) et migrations à jour (appliquer-schema.js).

require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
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
    console.error(`Erreur : la variable ${v} est vide dans infra/.env.`);
    process.exit(1);
  }
}

const JOURS = 30;
const PATIENT = 'patient.demo@exemple.test';
const SOIGNANT = 'soignant.demo@exemple.test';
const FUSEAU = 'Europe/Paris';

// Valeurs pseudo-aléatoires mais reproductibles (même historique à chaque lancement).
let graine = 42;
const aleatoire = () => { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };
const autour = (centre, ecart, decimales = 1) => Number((centre + (aleatoire() * 2 - 1) * ecart).toFixed(decimales));

// Traitement type d'un greffé rénal (médicaments du jeu fictif, retrouvés par leur nom).
const TRAITEMENT = [
  { nom: 'Tacrolimus', posologie: '2 mg', horaires: '08:00,20:00' },
  { nom: 'Mycophénolate mofétil', posologie: '1 g', horaires: '08:00,20:00' },
  { nom: 'Prednisone', posologie: '5 mg', horaires: '08:00' },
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
  const bilan = [];
  const q = (sql, params) => client.query(sql, params);
  try {
    await client.connect();
    await q('BEGIN');

    const { rows: [p] } = await q(
      `SELECT p.id_patient, u.id_user FROM patient p JOIN utilisateur u ON u.id_user = p.id_user WHERE u.email = $1`, [PATIENT]);
    const { rows: [m] } = await q(
      `SELECT m.id_medecin, u.id_user FROM medecin m JOIN utilisateur u ON u.id_user = m.id_user WHERE u.email = $1`, [SOIGNANT]);
    if (!p || !m) throw new Error('comptes de démo introuvables : lancez d\'abord creer-comptes-demo.js.');

    // Le soignant de démo suit le patient de démo.
    await q('INSERT INTO suivre (id_patient, id_medecin) VALUES ($1, $2) ON CONFLICT DO NOTHING', [p.id_patient, m.id_medecin]);

    // Dossier et greffe (si absents).
    const dossier = await q(
      `INSERT INTO dossier_medical (id_patient, sexe, taille_cm, statut_parcours, centre_hospitalier, cause_insuffisance_renale, allergies)
       VALUES ($1, 'F', 165, 'greffe', 'Hôpital fictif Les Cèdres', 'Polykystose rénale', 'Aucune')
       ON CONFLICT (id_patient) DO NOTHING`, [p.id_patient]);
    if (dossier.rowCount) bilan.push('dossier médical créé');
    const { rows: [g] } = await q('SELECT 1 FROM greffe WHERE id_patient = $1', [p.id_patient]);
    if (!g) {
      await q(
        `INSERT INTO greffe (id_patient, date_greffe, type_donneur, etablissement, mismatches_hla)
         VALUES ($1, CURRENT_DATE - 240, 'decede', 'Hôpital fictif Les Cèdres', 2)`, [p.id_patient]);
      bilan.push('greffe ajoutée (il y a 8 mois)');
    }

    // Saisies des 30 derniers jours (aujourd'hui exclu : le patient fera la sienne pendant la démo).
    let jours = 0;
    for (let d = JOURS; d >= 1; d -= 1) {
      const { rows: [deja] } = await q(
        `SELECT 1 FROM mesure WHERE id_patient = $1
           AND (date_mesure AT TIME ZONE '${FUSEAU}')::date = (now() AT TIME ZONE '${FUSEAU}')::date - $2::int`,
        [p.id_patient, d]);
      if (deja) continue;
      const fievre = d === 3; // un épisode de fièvre il y a 3 jours
      const valeurs = {
        poids: autour(64.5, 0.6),
        temperature: fievre ? 38.4 : autour(36.7, 0.3),
        pression_systolique: Math.round(autour(124, 7, 0)),
        pression_diastolique: Math.round(autour(78, 5, 0)),
        diurese: Math.round(autour(1900, 250, 0) / 10) * 10,
      };
      const unites = { poids: 'kg', temperature: '°C', pression_systolique: 'mmHg', pression_diastolique: 'mmHg', diurese: 'mL/24 h' };
      for (const [type, valeur] of Object.entries(valeurs)) {
        await q(
          `INSERT INTO mesure (id_patient, type_mesure, valeur, unite, date_mesure)
           VALUES ($1, $2, $3, $4, ((now() AT TIME ZONE '${FUSEAU}')::date - $5::int + time '08:30') AT TIME ZONE '${FUSEAU}')`,
          [p.id_patient, type, valeur, unites[type], d]);
      }
      const symptomes = fievre ? ['fievre', 'fatigue'] : d % 9 === 0 ? ['fatigue'] : [];
      for (const code of symptomes) {
        await q(
          `INSERT INTO symptome (id_patient, nom_symptome, intensite, date_apparition)
           VALUES ($1, $2, $3, (now() AT TIME ZONE '${FUSEAU}')::date - $4::int)`,
          [p.id_patient, code, fievre ? 5 : 3, d]);
      }
      jours += 1;
    }
    if (jours) bilan.push(`${jours} jour(s) de saisies ajoutés`);

    // Ordonnance du soignant de démo, avec horaires (si le patient n'en a aucune).
    let { rows: [presc] } = await q(
      'SELECT id_prescription FROM prescription WHERE id_patient = $1 ORDER BY date_prescription DESC LIMIT 1', [p.id_patient]);
    if (!presc) {
      ({ rows: [presc] } = await q(
        `INSERT INTO prescription (id_patient, id_medecin, date_prescription, observations)
         VALUES ($1, $2, CURRENT_DATE - $3::int, 'Traitement d''entretien (données fictives)') RETURNING id_prescription`,
        [p.id_patient, m.id_medecin, JOURS]));
      for (const t of TRAITEMENT) {
        const r = await q(
          `INSERT INTO contenir (id_prescription, id_medicament, posologie, duree, horaires)
           SELECT $1, id_medicament, $2, 'au long cours', $3 FROM medicament WHERE nom = $4`,
          [presc.id_prescription, t.posologie, t.horaires, t.nom]);
        if (!r.rowCount) throw new Error(`médicament « ${t.nom} » absent : importez d'abord les CSV (importer-csv.js).`);
      }
      bilan.push('ordonnance créée (tacrolimus, mycophénolate, prednisone)');
    }

    // Prises des 14 derniers jours : environ 9 sur 10 confirmées, quelques minutes après l'heure.
    const prises = await q(
      `INSERT INTO prise_medicament (id_patient, id_prescription, id_medicament, heure_prevue, date_prise)
       SELECT $1, c.id_prescription, c.id_medicament, x.heure,
              CASE WHEN (abs(hashtext(c.id_medicament || '-' || x.heure::text)) % 10) = 0 THEN NULL
                   ELSE x.heure + interval '12 minutes' END
       FROM contenir c
       CROSS JOIN generate_series(1, 14) AS j(d)
       CROSS JOIN LATERAL unnest(string_to_array(c.horaires, ',')) AS h
       CROSS JOIN LATERAL (SELECT (((now() AT TIME ZONE '${FUSEAU}')::date - j.d) + h::time) AT TIME ZONE '${FUSEAU}' AS heure) x
       WHERE c.id_prescription = $2 AND c.horaires IS NOT NULL
       ON CONFLICT (id_prescription, id_medicament, heure_prevue) DO NOTHING`,
      [p.id_patient, presc.id_prescription]);
    if (prises.rowCount) bilan.push(`${prises.rowCount} prise(s) de médicament sur 14 jours`);

    // Un rendez-vous confirmé dans 2 jours, sur un créneau du soignant (si aucun rendez-vous à venir).
    const { rows: [rdv] } = await q(
      `SELECT 1 FROM rendez_vous WHERE id_patient = $1 AND date_heure > now() AND statut IN ('prevu', 'demande')`, [p.id_patient]);
    if (!rdv) {
      const { rows: [c] } = await q(
        `INSERT INTO creneau (id_medecin, debut, duree_min, lieu)
         VALUES ($1, ((now() AT TIME ZONE '${FUSEAU}')::date + 2 + time '10:00') AT TIME ZONE '${FUSEAU}', 30, 'Service de néphrologie, bureau 4')
         ON CONFLICT (id_medecin, debut) DO UPDATE SET lieu = EXCLUDED.lieu RETURNING id_creneau, debut`,
        [m.id_medecin]);
      await q(
        `INSERT INTO rendez_vous (id_patient, id_medecin, id_creneau, date_heure, motif, statut)
         VALUES ($1, $2, $3, $4, 'Consultation de suivi', 'prevu')`,
        [p.id_patient, m.id_medecin, c.id_creneau, c.debut]);
      bilan.push('rendez-vous de suivi dans 2 jours');
    }

    // Un échange de messages (si aucun entre eux).
    const { rows: [msg] } = await q(
      `SELECT 1 FROM message WHERE (id_expediteur = $1 AND id_destinataire = $2) OR (id_expediteur = $2 AND id_destinataire = $1)`,
      [p.id_user, m.id_user]);
    if (!msg) {
      await q(
        `INSERT INTO message (id_expediteur, id_destinataire, contenu, date_envoi, date_lecture) VALUES
           ($1, $2, 'Bonjour docteur, j''ai eu 38,4 de fièvre ce matin avec de la fatigue. Dois-je m''inquiéter ?',
            now() - interval '3 days' + interval '1 hour', now() - interval '3 days' + interval '2 hours'),
           ($2, $1, 'Bonjour, merci de m''avoir prévenu. Buvez bien, reprenez votre température ce soir et appelez le service si elle dépasse 38,5.',
            now() - interval '3 days' + interval '2 hours', now() - interval '3 days' + interval '3 hours')`,
        [p.id_user, m.id_user]);
      bilan.push('échange de messages (épisode de fièvre)');
    }

    // Une alerte ouverte liée à l'épisode de fièvre (si le patient n'a aucune alerte ouverte).
    const { rows: [al] } = await q(`SELECT 1 FROM alerte WHERE id_patient = $1 AND statut <> 'traitee'`, [p.id_patient]);
    if (!al) {
      await q(
        `INSERT INTO alerte (id_patient, id_medecin_traitant, type_alerte, message, niveau, date_creation)
         VALUES ($1, $2, 'Infection', 'Température 38,4 °C avec fièvre et fatigue déclarées', 'attention', now() - interval '3 days')`,
        [p.id_patient, m.id_medecin]);
      bilan.push('alerte « à surveiller » ouverte (fièvre)');
    }

    await q('COMMIT');
    console.log(`Historique fictif de ${PATIENT} dans "${base}" :`);
    console.log(bilan.length ? bilan.map((b) => `  - ${b}`).join('\n') : '  rien à ajouter, tout est déjà en place.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    // Message de PostgreSQL seulement, jamais la configuration de connexion.
    console.error(`Erreur : ${err.message}${err.code ? ` (code ${err.code})` : ''}`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
})();
