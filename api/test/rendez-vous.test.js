// Parcours de rendez-vous (PR #10) : le soignant ouvre un créneau, le patient le demande,
// le soignant accepte ou refuse, le patient peut annuler.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const dansJours = (n, heure = 10) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  d.setUTCHours(heure, 0, 0, 0);
  return d.toISOString();
};

before(async () => { await nettoyer(); j = await creerJeuDeTest(); });
after(async () => { await nettoyer(); await fermer(); });

async function ouvrirCreneau(jour, heure) {
  const r = await api().post('/api/soignant/creneaux').set(auth(j.medecin))
    .send({ debut: dansJours(jour, heure), dureeMin: 30, lieu: 'Salle 3' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}

test('créneau : refusé dans le passé, refusé s’il chevauche', async () => {
  const passe = await api().post('/api/soignant/creneaux').set(auth(j.medecin)).send({ debut: dansJours(-1) });
  assert.equal(passe.status, 400);
  await ouvrirCreneau(3, 9);
  const chevauche = await api().post('/api/soignant/creneaux').set(auth(j.medecin))
    .send({ debut: dansJours(3, 9), dureeMin: 30 });
  assert.equal(chevauche.status, 409);
});

test('demande, acceptation, puis annulation par le patient', async () => {
  const creneau = await ouvrirCreneau(5, 14);

  const libres = await api().get('/api/patient/creneaux').set(auth(j.patient));
  assert.equal(libres.status, 200);
  assert.ok(libres.body.some((c) => c.id === creneau));

  const demande = await api().post('/api/patient/rendez-vous').set(auth(j.patient))
    .send({ creneauId: creneau, motif: 'Suivi' });
  assert.equal(demande.status, 201);
  assert.equal(demande.body.statut, 'demande');

  // Le créneau n'est plus proposé, et un second patient ne peut pas le prendre.
  const apres = await api().get('/api/patient/creneaux').set(auth(j.patient));
  assert.ok(!apres.body.some((c) => c.id === creneau));

  const accepte = await api().post(`/api/soignant/rendez-vous/${demande.body.id}/accepter`).set(auth(j.medecin));
  assert.equal(accepte.status, 200);
  assert.equal(accepte.body.statut, 'prevu');

  const deuxFois = await api().post(`/api/soignant/rendez-vous/${demande.body.id}/accepter`).set(auth(j.medecin));
  assert.equal(deuxFois.status, 404);

  const annule = await api().post(`/api/patient/rendez-vous/${demande.body.id}/annuler`).set(auth(j.patient));
  assert.equal(annule.status, 200);
  assert.equal(annule.body.statut, 'annule');
});

test('refus : le créneau redevient libre', async () => {
  const creneau = await ouvrirCreneau(6, 11);
  const demande = await api().post('/api/patient/rendez-vous').set(auth(j.patient)).send({ creneauId: creneau });
  const refus = await api().post(`/api/soignant/rendez-vous/${demande.body.id}/refuser`).set(auth(j.medecin));
  assert.equal(refus.body.statut, 'refuse');
  const libres = await api().get('/api/patient/creneaux').set(auth(j.patient));
  assert.ok(libres.body.some((c) => c.id === creneau));
});

test("cloisonnement : un patient ne voit pas les créneaux d'un médecin qui ne le suit pas", async () => {
  const creneau = await ouvrirCreneau(7, 8);
  const autre = await api().get('/api/patient/creneaux').set(auth(j.autrePatient));
  assert.ok(!autre.body.some((c) => c.id === creneau));
  const vol = await api().post('/api/patient/rendez-vous').set(auth(j.autrePatient)).send({ creneauId: creneau });
  assert.equal(vol.status, 409);
});

test("un autre soignant ne peut ni accepter ni supprimer", async () => {
  const creneau = await ouvrirCreneau(8, 15);
  const demande = await api().post('/api/patient/rendez-vous').set(auth(j.patient)).send({ creneauId: creneau });
  const r = await api().post(`/api/soignant/rendez-vous/${demande.body.id}/accepter`).set(auth(j.autreMedecin));
  assert.equal(r.status, 404);
  const d = await api().delete(`/api/soignant/creneaux/${creneau}`).set(auth(j.autreMedecin));
  assert.equal(d.status, 409);
});

test('entrées invalides : 400 ou 404', async () => {
  const sansCreneau = await api().post('/api/patient/rendez-vous').set(auth(j.patient)).send({});
  assert.equal(sansCreneau.status, 400);
  const idPiege = await api().post('/api/patient/rendez-vous/1%20OR%201=1/annuler').set(auth(j.patient));
  assert.equal(idPiege.status, 404);
});
