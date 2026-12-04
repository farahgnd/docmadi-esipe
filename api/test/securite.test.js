// Contrôles d'accès communs : sans jeton, mauvais rôle, jeton falsifié, routes techniques.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { api, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

test('santé : la base répond', async () => {
  const r = await api().get('/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { status: 'ok', database: 'ok' });
});

test('sans jeton : 401 sur les espaces protégés', async () => {
  for (const url of ['/api/auth/me', '/api/soignant/patients', '/api/patient/rendez-vous', '/api/admin/utilisateurs']) {
    const r = await api().get(url);
    assert.equal(r.status, 401, url);
  }
});

test('jeton signé avec une autre clé : 401', async () => {
  const faux = jwt.sign({ sub: String(j.admin.idUser), role: 'admin' }, 'une-autre-cle-de-32-caracteres-minimum!!');
  const r = await api().get('/api/admin/utilisateurs').set('Authorization', `Bearer ${faux}`);
  assert.equal(r.status, 401);
});

test('mauvais rôle : 403', async () => {
  const cas = [
    ['/api/admin/utilisateurs', j.medecin.jeton],
    ['/api/admin/utilisateurs', j.patient.jeton],
    ['/api/soignant/patients', j.patient.jeton],
    ['/api/patient/rendez-vous', j.medecin.jeton],
  ];
  for (const [url, t] of cas) {
    const r = await api().get(url).set('Authorization', `Bearer ${t}`);
    assert.equal(r.status, 403, url);
  }
});

test("un soignant n'ouvre pas le dossier d'un patient qu'il ne suit pas", async () => {
  const r = await api().get(`/api/soignant/patients/${j.autrePatient.idPatient}`)
    .set('Authorization', `Bearer ${j.medecin.jeton}`);
  assert.equal(r.status, 404);
  const ok = await api().get(`/api/soignant/patients/${j.patient.idPatient}`)
    .set('Authorization', `Bearer ${j.medecin.jeton}`);
  assert.equal(ok.status, 200);
});

test('route inconnue : 404 sans détail technique', async () => {
  const r = await api().get('/api/nexiste-pas');
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: 'Route inconnue.' });
});
