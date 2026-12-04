// Gestion des comptes par l'administrateur (AD4 à AD9) et coupure immédiate d'un compte suspendu.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const admin = (methode, url) => api()[methode](`/api/admin/utilisateurs${url}`).set(auth(j.admin));

before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

test('fiche d’un patient et d’un soignant, 404 et 403', async () => {
  const p = await admin('get', `/${j.patient.idUser}`);
  assert.equal(p.status, 200);
  assert.equal(p.body.role, 'patient');
  assert.equal(p.body.statut, 'actif');
  assert.deepEqual(p.body.patient.medecins.map((m) => m.id), [j.medecin.idMedecin]);
  assert.equal(p.body.soignant, null);

  const m = await admin('get', `/${j.medecin.idUser}`);
  assert.equal(m.body.soignant.nbPatients, 1);
  assert.match(m.body.soignant.rpps, /^\d{11}$/);

  assert.equal((await admin('get', '/999999999')).status, 404);
  assert.equal((await admin('get', '/abc')).status, 404);
  const soignant = await api().get(`/api/admin/utilisateurs/${j.patient.idUser}`).set(auth(j.medecin));
  assert.equal(soignant.status, 403);
});

test('modification : nom, médecins suivis ; e-mail d’un compte actif refusé', async () => {
  const r = await admin('put', `/${j.patient.idUser}`)
    .send({ prenom: 'Léa', telephone: '0600000000', medecinIds: [j.medecin.idMedecin, j.autreMedecin.idMedecin] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.prenom, 'Léa');
  assert.equal(r.body.telephone, '0600000000');
  assert.equal(r.body.patient.medecins.length, 2);

  // Le patient apparaît maintenant chez l'autre médecin.
  const dossier = await api().get(`/api/soignant/patients/${j.patient.idPatient}`).set(auth(j.autreMedecin));
  assert.equal(dossier.status, 200);

  const email = await admin('put', `/${j.patient.idUser}`).send({ email: 'autre@test.local' });
  assert.equal(email.status, 409);
  const role = await admin('put', `/${j.patient.idUser}`).send({ rpps: '12345678901' });
  assert.equal(role.status, 400);
  const vide = await admin('put', `/${j.patient.idUser}`).send({ medecinIds: [] });
  assert.equal(vide.status, 400);
});

test('suspension : la session en cours est coupée, puis réactivation', async () => {
  const avant = await api().get('/api/patient/saisies').set(auth(j.autrePatient));
  assert.equal(avant.status, 200);

  const s = await admin('post', `/${j.autrePatient.idUser}/suspendre`).send({ motif: 'test' });
  assert.deepEqual(s.body, { id: j.autrePatient.idUser, statut: 'suspendu' });
  const coupe = await api().get('/api/patient/saisies').set(auth(j.autrePatient));
  assert.equal(coupe.status, 401);
  assert.equal((await admin('post', `/${j.autrePatient.idUser}/suspendre`)).status, 409);

  const r = await admin('post', `/${j.autrePatient.idUser}/reactiver`);
  assert.deepEqual(r.body, { id: j.autrePatient.idUser, statut: 'actif' });
  assert.equal((await api().get('/api/patient/saisies').set(auth(j.autrePatient))).status, 200);
  assert.equal((await admin('post', `/${j.autrePatient.idUser}/reactiver`)).status, 409);

  const moi = await admin('post', `/${j.admin.idUser}/suspendre`);
  assert.equal(moi.status, 409);
});

test('renvoi d’invitation : nouveau lien, l’ancien ne marche plus', async () => {
  const cree = await api().post('/api/admin/utilisateurs').set(auth(j.admin)).send({
    role: 'patient', prenom: 'Invité', nom: 'Testeur', email: 'invite.renvoi@test.local', idMedecin: j.medecin.idMedecin,
  });
  assert.equal(cree.status, 201, JSON.stringify(cree.body));
  const ancien = cree.body.lien.split('/').pop();

  const r = await admin('post', `/${cree.body.id}/renvoyer-invitation`);
  assert.equal(r.status, 201);
  const nouveau = r.body.lien.split('/').pop();
  assert.notEqual(nouveau, ancien);
  assert.equal((await api().get(`/api/auth/invitation/${ancien}`)).status, 404);
  assert.equal((await api().get(`/api/auth/invitation/${nouveau}`)).status, 200);

  const fiche = await admin('get', `/${cree.body.id}`);
  assert.equal(fiche.body.statut, 'invite');
  // On peut corriger l'e-mail d'un compte pas encore activé.
  const email = await admin('put', `/${cree.body.id}`).send({ email: 'invite.corrige@test.local' });
  assert.equal(email.status, 200);
  assert.equal(email.body.email, 'invite.corrige@test.local');

  assert.equal((await admin('post', `/${j.patient.idUser}/renvoyer-invitation`)).status, 409);
});

test('réinitialisation du mot de passe par l’admin : un lien est créé, rien n’est montré', async () => {
  const r = await admin('post', `/${j.medecin.idUser}/reinitialiser-mot-de-passe`);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['emailEnvoye', 'id']);
  const { rowCount } = await db.query(
    `SELECT 1 FROM jeton_usage_unique WHERE id_user = $1 AND usage = 'reset' AND revoque_le IS NULL`, [j.medecin.idUser]);
  assert.equal(rowCount, 1);
});
