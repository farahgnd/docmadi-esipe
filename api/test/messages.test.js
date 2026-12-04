// Messagerie patient ↔ soignant (P15 à P17, S13 à S15).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const patient = (m, url = '') => api()[m](`/api/patient/messages${url}`).set(auth(j.patient));
const soignant = (m, url = '', u = j.medecin) => api()[m](`/api/soignant/messages${url}`).set(auth(u));

before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

test('le patient voit ses médecins, même sans message ; le soignant ne voit que les conversations commencées', async () => {
  const p = await patient('get');
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.deepEqual(p.body.map((c) => c.soignantId), [j.medecin.idMedecin]);
  assert.equal(p.body[0].dernierMessage, null);
  assert.equal(p.body[0].nonLus, 0);
  assert.match(p.body[0].soignant, /^Dr /);

  const s = await soignant('get');
  assert.deepEqual(s.body, []);
});

test('échange complet : envoi, non-lus, lecture, ordre chronologique', async () => {
  const envoi = await patient('post').send({ soignantId: j.medecin.idMedecin, contenu: "  Bonjour, j'ai 38 de fièvre.  " });
  assert.equal(envoi.status, 201, JSON.stringify(envoi.body));
  assert.equal(envoi.body.contenu, "Bonjour, j'ai 38 de fièvre.");
  assert.equal(envoi.body.deMoi, true);
  assert.equal(envoi.body.lu, false);

  const liste = await soignant('get');
  assert.equal(liste.body.length, 1);
  assert.equal(liste.body[0].patientId, j.patient.idPatient);
  assert.equal(liste.body[0].nonLus, 1);
  assert.equal(liste.body[0].dernierMessage.deMoi, false);
  assert.equal((await soignant('get', '?q=zzz')).body.length, 0);

  const fil = await soignant('get', `/${j.patient.idPatient}`);
  assert.equal(fil.status, 200);
  assert.equal(fil.body.patient.id, j.patient.idPatient);
  assert.equal(fil.body.messages.length, 1);
  assert.equal(fil.body.messages[0].lu, true, 'lu à l’ouverture du fil');
  assert.equal((await soignant('get')).body[0].nonLus, 0);

  const reponse = await soignant('post').send({ patientId: j.patient.idPatient, contenu: 'Je regarde vos résultats.' });
  assert.equal(reponse.status, 201);

  assert.equal((await patient('get')).body[0].nonLus, 1);
  const filPatient = await patient('get', `/${j.medecin.idMedecin}`);
  assert.deepEqual(filPatient.body.messages.map((m) => m.deMoi), [true, false]);
  assert.equal(filPatient.body.messages[0].lu, true, 'le soignant a lu le message du patient');
  assert.equal(filPatient.body.plusAnciens, false);
});

test('cloisonnement et validation', async () => {
  // Un médecin qui ne suit pas le patient, et un patient d'un autre médecin.
  assert.equal((await patient('post').send({ soignantId: j.autreMedecin.idMedecin, contenu: 'x' })).status, 404);
  assert.equal((await patient('get', `/${j.autreMedecin.idMedecin}`)).status, 404);
  assert.equal((await soignant('get', `/${j.patient.idPatient}`, j.autreMedecin)).status, 404);
  assert.equal((await soignant('post', '', j.autreMedecin).send({ patientId: j.patient.idPatient, contenu: 'x' })).status, 404);
  assert.deepEqual((await soignant('get', '', j.autreMedecin)).body, []);

  assert.equal((await patient('post').send({ soignantId: j.medecin.idMedecin, contenu: '   ' })).status, 400);
  assert.equal((await patient('post').send({ soignantId: j.medecin.idMedecin, contenu: 'a'.repeat(2001) })).status, 400);
  assert.equal((await patient('get', `/${j.medecin.idMedecin}?avant=pas-une-date`)).status, 400);
  assert.equal((await api().get('/api/patient/messages').set(auth(j.medecin))).status, 403);
  assert.equal((await api().get('/api/patient/messages')).status, 401);
});
