// Traitement du patient (P6) et confirmation des prises (P7), avec le résumé de l'accueil.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
let idMed;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });

before(async () => {
  await nettoyer();
  j = await creerJeuDeTest();
  const { rows: [m] } = await db.query(
    `INSERT INTO medicament (nom, substance_active, forme) VALUES ('Test Tacrolimus ' || md5(random()::text), 'tacrolimus', 'gélule')
     RETURNING id_medicament`);
  idMed = m.id_medicament;
  const { rows: [p] } = await db.query(
    `INSERT INTO prescription (id_patient, id_medecin, date_prescription) VALUES ($1, $2, CURRENT_DATE - 10) RETURNING id_prescription`,
    [j.patient.idPatient, j.medecin.idMedecin]);
  // 00:00 (déjà passée) et 23:59 (plus de 2 h plus tard, sauf en toute fin de soirée).
  await db.query(
    `INSERT INTO contenir (id_prescription, id_medicament, posologie, horaires) VALUES ($1, $2, '2 gélules', '00:00,23:59')`,
    [p.id_prescription, idMed]);
});
after(async () => { await nettoyer(); await fermer(); });

test('traitement : médicament, fréquence lisible, deux prises du jour créées une seule fois', async () => {
  const r = await api().get('/api/patient/traitements').set(auth(j.patient));
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 1);
  const t = r.body[0];
  assert.equal(t.medicamentId, idMed);
  assert.equal(t.posologie, '2 gélules');
  assert.equal(t.frequence, 'matin et soir');
  assert.equal(t.prescripteur, 'Dr Medecin Testeur');
  assert.equal(t.prisesDuJour.length, 2);
  assert.ok(t.prisesDuJour.every((p) => p.prise === false));

  const encore = await api().get('/api/patient/traitements').set(auth(j.patient));
  assert.deepEqual(encore.body[0].prisesDuJour.map((p) => p.id), t.prisesDuJour.map((p) => p.id));

  const autre = await api().get('/api/patient/traitements').set(auth(j.autrePatient));
  assert.deepEqual(autre.body, []);
});

test('« J’ai pris », annulation, et refus trop tôt', async () => {
  const { body: [t] } = await api().get('/api/patient/traitements').set(auth(j.patient));
  const [minuit, soir] = t.prisesDuJour;

  const ok = await api().post(`/api/patient/prises/${minuit.id}`).set(auth(j.patient)).send({});
  assert.equal(ok.status, 200);
  assert.equal(ok.body.prise, true);
  assert.ok(ok.body.priseLe);

  const accueil = await api().get('/api/patient/tableau-de-bord').set(auth(j.patient));
  assert.deepEqual(accueil.body.prisesDuJour, { prevues: 2, prises: 1 });

  const annule = await api().post(`/api/patient/prises/${minuit.id}`).set(auth(j.patient)).send({ prise: false });
  assert.deepEqual(annule.body, { id: minuit.id, prise: false, priseLe: null });

  if (new Date(soir.heurePrevue).getTime() - Date.now() > 2 * 3600 * 1000) {
    const tot = await api().post(`/api/patient/prises/${soir.id}`).set(auth(j.patient)).send({});
    assert.equal(tot.status, 400);
  }
});

test('prises : cloisonnement et entrées invalides', async () => {
  const { body: [t] } = await api().get('/api/patient/traitements').set(auth(j.patient));
  const vol = await api().post(`/api/patient/prises/${t.prisesDuJour[0].id}`).set(auth(j.autrePatient)).send({});
  assert.equal(vol.status, 404);
  assert.equal((await api().post('/api/patient/prises/abc').set(auth(j.patient)).send({})).status, 404);
  const mauvais = await api().post(`/api/patient/prises/${t.prisesDuJour[0].id}`).set(auth(j.patient)).send({ prise: 'oui' });
  assert.equal(mauvais.status, 400);
});

test('dossier soignant : observance déclarée dans l’application depuis le premier jour d’utilisation', async () => {
  // Une prise confirmée il y a 3 jours à 00:00 (heure de Paris) : le suivi commence ce jour-là.
  const { rows: [p] } = await db.query(
    `SELECT id_prescription FROM contenir WHERE id_medicament = $1`, [idMed]);
  await db.query(
    `INSERT INTO prise_medicament (id_patient, id_prescription, id_medicament, heure_prevue, date_prise)
     VALUES ($1, $2, $3, (CURRENT_DATE - 3 + time '00:00') AT TIME ZONE 'Europe/Paris', now())
     ON CONFLICT DO NOTHING`,
    [j.patient.idPatient, p.id_prescription, idMed]);

  const r = await api().get(`/api/soignant/patients/${j.patient.idPatient}`).set(auth(j.medecin));
  assert.equal(r.status, 200);
  const o = r.body.observanceApp;
  assert.ok(o, JSON.stringify(r.body.observanceApp));
  // 3 jours pleins × 2 prises + la prise de 00:00 aujourd'hui (au moins).
  assert.ok(o.prevues >= 7 && o.prevues <= 8, `prevues=${o.prevues}`);
  assert.ok(o.prises >= 1 && o.prises <= o.prevues);
  assert.equal(o.taux, Math.round((100 * o.prises) / o.prevues));
});
