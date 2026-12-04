// Accueil du patient (P1) et courbes de mesures (P5).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });

before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

test('accueil sans données : état inconnu, listes vides', async () => {
  const r = await api().get('/api/patient/tableau-de-bord').set(auth(j.patient));
  assert.equal(r.status, 200);
  assert.equal(r.body.prenom, 'Patient');
  assert.equal(r.body.etatDuJour.niveau, 'inconnu');
  assert.equal(r.body.saisieDuJour, false);
  assert.deepEqual(r.body.prochainsRdv, []);
  assert.deepEqual(r.body.alertes, []);
  assert.equal(r.body.messagesNonLus, 0);
});

test('accueil après une saisie et une alerte critique du jour', async () => {
  await api().post('/api/patient/saisies').set(auth(j.patient)).send({ mesures: { temperature: 39.2 } });
  await db.query(
    `INSERT INTO alerte (id_patient, id_medecin_traitant, type_alerte, message, niveau) VALUES ($1, $2, 'seuil', 'Température > 38,5 °C', 'critique')`,
    [j.patient.idPatient, j.medecin.idMedecin]);
  const r = await api().get('/api/patient/tableau-de-bord').set(auth(j.patient));
  assert.equal(r.body.saisieDuJour, true);
  assert.equal(r.body.etatDuJour.niveau, 'alerte');
  assert.equal(r.body.alertes.length, 1);
  assert.doesNotMatch(r.body.alertes[0].message, /38,5/); // pas le message technique du soignant

  // L'autre patient ne voit rien de tout ça.
  const autre = await api().get('/api/patient/tableau-de-bord').set(auth(j.autrePatient));
  assert.deepEqual(autre.body.alertes, []);
});

test('courbes : poids et tension regroupée, ordre chronologique', async () => {
  for (const [jours, poids, sys, dia] of [[2, 70.5, 130, 80], [1, 70.9, 128, 79]]) {
    await db.query(
      `INSERT INTO mesure (id_patient, type_mesure, valeur, unite, date_mesure)
       SELECT $1, t, v, u, now() - make_interval(days => $2)
       FROM (VALUES ('poids', $3::numeric, 'kg'), ('pression_systolique', $4::numeric, 'mmHg'), ('pression_diastolique', $5::numeric, 'mmHg')) x(t, v, u)`,
      [j.patient.idPatient, jours, poids, sys, dia]);
  }
  const p = await api().get('/api/patient/mesures?type=poids').set(auth(j.patient));
  assert.equal(p.status, 200);
  assert.equal(p.body.unite, 'kg');
  assert.deepEqual(p.body.points.map((x) => x.valeur), [70.5, 70.9]);

  const t = await api().get('/api/patient/mesures?type=tension').set(auth(j.patient));
  assert.deepEqual(t.body.points.map((x) => [x.systolique, x.diastolique]), [[130, 80], [128, 79]]);

  const autre = await api().get('/api/patient/mesures?type=poids').set(auth(j.autrePatient));
  assert.deepEqual(autre.body.points, []);
});

test('courbes : type ou période invalides -> 400', async () => {
  for (const q of ['type=sucre', '', 'type=poids&du=2026-12-10&au=2026-12-01', 'type=poids&du=2024-01-01&au=2026-01-01']) {
    const r = await api().get(`/api/patient/mesures?${q}`).set(auth(j.patient));
    assert.equal(r.status, 400, q);
  }
});
