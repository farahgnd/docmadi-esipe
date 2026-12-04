// Saisie du jour du patient (P2 à P4) : validation, une saisie par jour, cloisonnement.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const jour = (decalage) => {
  const d = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + decalage);
  return d.toISOString().slice(0, 10);
};

before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

test('référentiel : codes du moteur de risque', async () => {
  const r = await api().get('/api/patient/referentiel').set(auth(j.patient));
  assert.equal(r.status, 200);
  assert.equal(r.body.symptomes.length, 16);
  assert.ok(r.body.symptomes.some((s) => s.code === 'douleur_site_greffon'));
  assert.deepEqual(r.body.mesures.map((m) => m.code), ['poids', 'temperature', 'pression_systolique', 'pression_diastolique', 'diurese']);
  const soignant = await api().get('/api/patient/referentiel').set(auth(j.medecin));
  assert.equal(soignant.status, 403);
});

test('saisie complète, puis second envoi du jour qui remplace', async () => {
  const r = await api().post('/api/patient/saisies').set(auth(j.patient)).send({
    symptomes: { codes: ['fievre', 'fatigue'], intensite: 6, precisions: 'Depuis hier soir.' },
    mesures: { poids: 72.4, temperature: 38.6, pression_systolique: 135, pression_diastolique: 85 },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.enregistre, { symptomes: 2, mesures: 4 });
  assert.equal(r.body.date, jour(0));

  const r2 = await api().post('/api/patient/saisies').set(auth(j.patient)).send({
    symptomes: { codes: ['toux'], intensite: 2 }, mesures: { temperature: 37.2 },
  });
  assert.equal(r2.status, 201);

  const h = await api().get('/api/patient/saisies').set(auth(j.patient));
  assert.equal(h.status, 200);
  assert.equal(h.body[0].date, jour(0));
  assert.deepEqual(h.body[0].symptomes, { codes: ['toux'], intensite: 2, precisions: null });
  // La température est remplacée, le poids est gardé.
  assert.equal(h.body[0].mesures.temperature, 37.2);
  assert.equal(h.body[0].mesures.poids, 72.4);
});

test('saisie d’un jour passé, « aucun symptôme » accepté', async () => {
  const r = await api().post('/api/patient/saisies').set(auth(j.patient))
    .send({ date: jour(-3), symptomes: { codes: [] }, mesures: { poids: 71.9, diurese: '' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.enregistre, { symptomes: 0, mesures: 1 });
  const h = await api().get(`/api/patient/saisies?du=${jour(-3)}&au=${jour(-3)}`).set(auth(j.patient));
  assert.equal(h.body.length, 1);
  assert.equal(h.body[0].mesures.poids, 71.9);
});

test('entrées invalides : 400', async () => {
  const cas = [
    [{}, 'Renseignez au moins un symptôme ou une mesure.'],
    [{ symptomes: { codes: ['inconnu'], intensite: 1 } }, 'Symptôme inconnu : inconnu.'],
    [{ symptomes: { codes: ['fievre'] } }, "Indiquez l'intensité de vos symptômes."],
    [{ symptomes: { codes: ['fievre', 'fievre'], intensite: 2 } }, 'Symptômes invalides.'],
    [{ mesures: { poids: 500 } }, 'Poids : valeur entre 20 et 300 kg.'],
    [{ mesures: { temperature: '38' } }, 'Température : valeur entre 34 et 43 °C.'],
    [{ mesures: { pression_systolique: 80, pression_diastolique: 90 } }, 'La tension systolique doit être supérieure à la diastolique.'],
    [{ date: jour(1), mesures: { poids: 70 } }, 'Date invalide.'],
    [{ date: jour(-8), mesures: { poids: 70 } }, 'Date invalide.'],
    [{ date: '2026-02-31', mesures: { poids: 70 } }, 'Date invalide.'],
  ];
  for (const [body, message] of cas) {
    const r = await api().post('/api/patient/saisies').set(auth(j.patient)).send(body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error, message);
  }
  const periode = await api().get('/api/patient/saisies?du=2026-12-10&au=2026-12-01').set(auth(j.patient));
  assert.equal(periode.status, 400);
});

test('cloisonnement : un patient ne voit pas les saisies d’un autre', async () => {
  const h = await api().get('/api/patient/saisies').set(auth(j.autrePatient));
  assert.equal(h.status, 200);
  assert.deepEqual(h.body, []);
});
