// Profil du patient (P18, P19).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const profil = (m) => api()[m]('/api/patient/profil').set(auth(j.patient));

before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

test('lecture du profil : identité, médecins, pas de greffe ni de contact', async () => {
  const r = await profil('get');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.identite.email, j.patient.email);
  assert.equal(r.body.identite.dateNaissance, '1980-01-01');
  assert.equal(r.body.greffe, null);
  assert.equal(r.body.contactConfiance, null);
  assert.deepEqual(r.body.soignants.map((s) => s.id), [j.medecin.idMedecin]);
  assert.equal((await api().get('/api/patient/profil').set(auth(j.medecin))).status, 403);
});

test('modification des coordonnées seulement, avec validation', async () => {
  const r = await profil('put').send({ telephone: '06 12 34 56 78', contactConfiance: { nom: ' Marc Testeur ', telephone: '+33611111111' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.identite.telephone, '06 12 34 56 78');
  assert.deepEqual(r.body.contactConfiance, { nom: 'Marc Testeur', telephone: '+33611111111' });

  // Champs absents = inchangés ; null = suppression.
  const sansContact = await profil('put').send({ contactConfiance: null });
  assert.equal(sansContact.body.contactConfiance, null);
  assert.equal(sansContact.body.identite.telephone, '06 12 34 56 78');

  assert.equal((await profil('put').send({ nom: 'Pirate' })).status, 400);
  assert.equal((await profil('put').send({ telephone: 'abc' })).status, 400);
  assert.equal((await profil('put').send({ contactConfiance: { nom: '', telephone: '0600000000' } })).status, 400);
  assert.equal((await profil('put').send({ contactConfiance: { nom: 'Marc' } })).status, 400);
});
