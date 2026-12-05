// Moteur de risque après une saisie (P3 + M1) : alerte créée ou mise à jour, saisie jamais bloquée.
// Le vrai moteur Python est remplacé par un faux serveur HTTP local qui renvoie la réponse voulue.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

const CLE = 'cle-moteur-de-test-0123456789abcdef';
let j;
let moteur;
let reponse = { status: 200, corps: {} };
const appels = [];
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const saisir = (u, mesures, symptomes) => api().post('/api/patient/saisies').set(auth(u))
  .send({ mesures, ...(symptomes ? { symptomes: { codes: symptomes, intensite: 5 } } : {}) });
const alertesMoteur = (idPatient) => db.query(
  `SELECT niveau, type_alerte, message, score_risque::float AS score, motifs, cle, statut, id_medecin_traitant
   FROM alerte WHERE id_patient = $1 AND source = 'moteur'`, [idPatient]).then((r) => r.rows);

const resultat = (idPatient, niveau, alerte) => ({
  id_patient: idPatient, date: '2026-12-05', score_risque: alerte ? alerte.score_risque : 1, niveau_risque: niveau,
  motifs: alerte ? alerte.motifs : [], anomalies: [], alerte: alerte || null,
});

before(async () => {
  await nettoyer();
  j = await creerJeuDeTest();
  moteur = http.createServer((req, res) => {
    let corps = '';
    req.on('data', (c) => { corps += c; });
    req.on('end', () => {
      appels.push({ url: req.url, cle: req.headers['x-cle-interne'], corps: JSON.parse(corps || '{}') });
      res.writeHead(reponse.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reponse.corps));
    });
  });
  await new Promise((ok) => moteur.listen(0, '127.0.0.1', ok));
  process.env.RISK_ENGINE_URL = `http://127.0.0.1:${moteur.address().port}`;
  process.env.MOTEUR_CLE = CLE;
});
after(async () => {
  delete process.env.RISK_ENGINE_URL;
  delete process.env.MOTEUR_CLE;
  moteur.close();
  await nettoyer();
  await fermer();
});

test('fièvre : le moteur est appelé avec la clé, l’alerte est créée, le patient voit une phrase simple', async () => {
  const idp = j.patient.idPatient;
  const cle = `AL-${idp}-20261205`;
  reponse = { status: 200, corps: resultat(idp, 'modere', {
    id_alerte: cle, niveau_risque: 'modere', score_risque: 4.5, categories: ['infection'],
    motifs: ['temperature élevé : 38.4 (> 38)'], action_suggeree: 'Surveillance rapprochée',
  }) };
  const r = await saisir(j.patient, { temperature: 38.4 }, ['fievre']);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.analyse, {
    niveau: 'a_surveiller',
    message: 'Certaines valeurs sont à surveiller. Votre équipe a été prévenue.',
    conseil: 'En cas de symptôme grave, appelez le 15.',
  });
  assert.ok(!JSON.stringify(r.body).includes('38.4 (> 38)'), 'les motifs restent réservés aux soignants');

  const dernier = appels.at(-1);
  assert.equal(dernier.url, '/analyse');
  assert.equal(dernier.cle, CLE);
  assert.equal(dernier.corps.id_patient, idp);
  assert.match(dernier.corps.date, /^\d{4}-\d{2}-\d{2}$/);

  const [a] = await alertesMoteur(idp);
  assert.equal(a.niveau, 'attention');
  assert.equal(a.type_alerte, 'infection');
  assert.equal(a.score, 4.5);
  assert.deepEqual(a.motifs, ['temperature élevé : 38.4 (> 38)']);
  assert.equal(a.cle, cle);
  assert.equal(a.id_medecin_traitant, j.medecin.idMedecin);

  // Le soignant la voit dans sa liste, et l'accueil du patient passe « à surveiller ».
  const liste = await api().get('/api/soignant/alertes').set(auth(j.medecin));
  assert.ok(liste.body.some((x) => x.patientId === idp && x.type === 'infection'));
  const accueil = await api().get('/api/patient/tableau-de-bord').set(auth(j.patient));
  assert.equal(accueil.body.etatDuJour.niveau, 'a_surveiller');
});

test('seconde saisie le même jour : la même alerte est mise à jour (pas de doublon), puis respectée une fois traitée', async () => {
  const idp = j.patient.idPatient;
  const cle = `AL-${idp}-20261205`;
  reponse = { status: 200, corps: resultat(idp, 'critique', {
    id_alerte: cle, niveau_risque: 'critique', score_risque: 15, categories: ['infection', 'rejet'],
    motifs: ['temperature élevé : 39.6 (> 38)'], action_suggeree: 'Contact immédiat',
  }) };
  assert.equal((await saisir(j.patient, { temperature: 39.6 })).body.analyse.niveau, 'alerte');
  let alertes = await alertesMoteur(idp);
  assert.equal(alertes.length, 1);
  assert.equal(alertes[0].niveau, 'critique');
  assert.equal(alertes[0].type_alerte, 'infection, rejet');

  // Une alerte traitée par le soignant n'est pas modifiée par une nouvelle saisie.
  await db.query(`UPDATE alerte SET statut = 'traitee' WHERE cle = $1`, [cle]);
  reponse.corps.alerte.niveau_risque = 'modere';
  await saisir(j.patient, { temperature: 38.2 });
  alertes = await alertesMoteur(idp);
  assert.equal(alertes.length, 1);
  assert.equal(alertes[0].niveau, 'critique');
  assert.equal(alertes[0].statut, 'traitee');
});

test('journée normale : pas d’alerte, le patient voit « ok »', async () => {
  reponse = { status: 200, corps: resultat(j.autrePatient.idPatient, 'faible', null) };
  const r = await saisir(j.autrePatient, { poids: 70 });
  assert.equal(r.body.analyse.niveau, 'ok');
  assert.equal((await alertesMoteur(j.autrePatient.idPatient)).length, 0);
});

test('moteur en panne ou absent : la saisie est enregistrée, analyse vaut null', async () => {
  reponse = { status: 500, corps: { detail: 'panne' } };
  const panne = await saisir(j.autrePatient, { poids: 70.5 });
  assert.equal(panne.status, 201);
  assert.equal(panne.body.analyse, null);

  const url = process.env.RISK_ENGINE_URL;
  delete process.env.RISK_ENGINE_URL;
  const avant = appels.length;
  const sans = await saisir(j.autrePatient, { poids: 70.6 });
  process.env.RISK_ENGINE_URL = url;
  assert.equal(sans.status, 201);
  assert.equal(sans.body.analyse, null);
  assert.equal(appels.length, avant, 'aucun appel sans RISK_ENGINE_URL');

  // Réponse incohérente du moteur : ignorée sans erreur.
  reponse = { status: 200, corps: { niveau_risque: 'inconnu', alerte: { id_alerte: 42 } } };
  const bizarre = await saisir(j.autrePatient, { poids: 70.7 });
  assert.equal(bizarre.status, 201);
  assert.equal(bizarre.body.analyse.niveau, 'inconnu');
});
