// Notifications du patient (P12 à P14), rappels créés une seule fois, notification d'un message du soignant.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const get = (url, u = j.patient) => api().get(`/api/patient${url}`).set(auth(u));
const post = (url, u = j.patient) => api().post(`/api/patient${url}`).set(auth(u));

before(async () => {
  await nettoyer();
  j = await creerJeuDeTest();
  // Une alerte ouverte d'hier et un rendez-vous confirmé dans 20 h.
  await db.query(
    `INSERT INTO alerte (id_patient, id_medecin_traitant, type_alerte, message, niveau, date_creation)
     VALUES ($1, $2, 'Rejet', 'Rejet humoral (texte soignant)', 'critique', now() - interval '1 day')`,
    [j.patient.idPatient, j.medecin.idMedecin]);
  await db.query(
    `INSERT INTO rendez_vous (id_patient, id_medecin, date_heure, motif, statut) VALUES ($1, $2, now() + interval '20 hours', 'Bilan', 'prevu')`,
    [j.patient.idPatient, j.medecin.idMedecin]);
});
after(async () => { await nettoyer(); await fermer(); });

test('alerte et rappel de rendez-vous créés une seule fois, texte adapté au patient', async () => {
  const r = await get('/notifications');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const alerte = r.body.find((n) => n.type === 'alerte');
  assert.ok(alerte, JSON.stringify(r.body));
  assert.equal(alerte.titre, 'Valeur importante signalée');
  assert.ok(!alerte.texte.includes('humoral'), 'le texte destiné aux soignants n’est pas montré');
  const rdv = r.body.find((n) => n.titre.startsWith('Rendez-vous le '));
  assert.ok(rdv);
  assert.equal(rdv.lien, '/patient/rendez-vous');

  const encore = await get('/notifications');
  assert.equal(encore.body.length, r.body.length, 'pas de doublon au deuxième appel');

  const accueil = await get('/tableau-de-bord');
  assert.equal(accueil.body.notificationsNonLues, r.body.length);
});

test('lecture : une notification, puis toutes ; cloisonnement', async () => {
  const [premiere] = (await get('/notifications')).body;
  assert.equal((await post(`/notifications/${premiere.id}/lue`, j.autrePatient)).status, 404);
  const lue = await post(`/notifications/${premiere.id}/lue`);
  assert.deepEqual(lue.body, { id: premiere.id, lu: true });
  assert.ok(!(await get('/notifications?nonLues=true')).body.some((n) => n.id === premiere.id));

  const tout = await post('/notifications/tout-lire');
  assert.ok(tout.body.marquees >= 1);
  assert.deepEqual((await get('/notifications?nonLues=true')).body, []);
  assert.equal((await post('/notifications/abc/lue')).status, 404);
  assert.deepEqual((await get('/notifications', j.autrePatient)).body, []);
});

test('un message du soignant crée une notification (une seule tant qu’elle n’est pas lue)', async () => {
  const envoi = (contenu) => api().post('/api/soignant/messages').set(auth(j.medecin)).send({ patientId: j.patient.idPatient, contenu });
  assert.equal((await envoi('Premier message')).status, 201);
  assert.equal((await envoi('Deuxième message')).status, 201);
  const messages = (await get('/notifications?nonLues=true')).body.filter((n) => n.lien === '/patient/messagerie');
  assert.equal(messages.length, 1);
  assert.match(messages[0].titre, /^Nouveau message de Dr /);

  await post('/notifications/tout-lire');
  await envoi('Troisième message');
  assert.equal((await get('/notifications?nonLues=true')).body.filter((n) => n.lien === '/patient/messagerie').length, 1);
});

test('bouton urgence : journalisé, réservé au patient', async () => {
  assert.equal((await post('/urgence')).status, 204);
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM journal_acces WHERE id_user = $1 AND type_action = 'appel_urgence'`, [j.patient.idUser]);
  assert.equal(rows[0].n, 1);
  assert.equal((await post('/urgence', j.medecin)).status, 403);
});
