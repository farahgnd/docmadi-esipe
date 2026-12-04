// Journal des accès (AD10, AD11) et tableau de bord admin (AD12).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const get = (url, u = j.admin) => api().get(`/api/admin${url}`).set(auth(u));

before(async () => {
  await nettoyer();
  j = await creerJeuDeTest();
  // Quelques événements datés : aujourd'hui, et il y a 20 jours (hors de la période par défaut de 7 jours).
  await db.query(
    `INSERT INTO journal_acces (id_user, date_heure, type_action, statut, adresse_ip, ressource) VALUES
       ($1, now(), 'connexion', 'succes', '203.0.113.7', '/api/auth/verifier-code'),
       ($2, now(), 'consultation_dossier', 'succes', '203.0.113.8', '/api/soignant/patients/1'),
       (NULL, now(), 'connexion', 'echec', '203.0.113.9', '/api/auth/login'),
       ($1, now() - interval '20 days', 'saisie_patient', 'succes', '203.0.113.7', '=cmd|calc')`,
    [j.patient.idUser, j.medecin.idUser]);
});
after(async () => { await nettoyer(); await fermer(); });

test('journaux : réservé à l’admin, filtres par type, recherche et période', async () => {
  assert.equal((await get('/journaux', j.medecin)).status, 403);
  assert.equal((await api().get('/api/admin/journaux')).status, 401);

  const tout = await get('/journaux?parPage=200');
  assert.equal(tout.status, 200, JSON.stringify(tout.body));
  const ips = tout.body.elements.map((e) => e.ip);
  assert.ok(ips.includes('203.0.113.7') && ips.includes('203.0.113.9'));
  assert.ok(!tout.body.elements.some((e) => e.cible === '=cmd|calc'), 'hors période par défaut');

  const echec = await get('/journaux?type=echec_connexion&q=203.0.113.9');
  assert.equal(echec.body.total, 1);
  assert.equal(echec.body.elements[0].utilisateur, null);

  const dossier = await get(`/journaux?type=consultation_dossier&q=${encodeURIComponent(j.medecin.email)}`);
  assert.equal(dossier.body.total, 1);
  assert.equal(dossier.body.elements[0].role, 'soignant');

  const ancien = await get('/journaux?type=modification&q=203.0.113.7&du=2000-01-01&au=2000-01-02');
  assert.equal(ancien.body.total, 0);

  for (const q of ['du=2026-02-31', 'type=autre', 'parPage=5', 'du=2020-01-01&au=2026-01-01', 'du=2026-02-02&au=2026-02-01']) {
    assert.equal((await get(`/journaux?${q}`)).status, 400, q);
  }
});

test('export CSV : BOM, séparateur, formules neutralisées, export journalisé', async () => {
  const du = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const r = await get(`/journaux/export.csv?du=${du}&q=203.0.113.7`);
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/csv/);
  assert.match(r.headers['content-disposition'], /attachment; filename="journaux-\d{4}-\d{2}-\d{2}\.csv"/);
  assert.ok(r.text.startsWith('﻿date;utilisateur;email;role;action;statut;cible;ip'));
  assert.ok(r.text.includes(";'=cmd|calc;"), 'une cellule qui commence par = est neutralisée');

  const exp = await get('/journaux?type=export');
  assert.ok(exp.body.total >= 1);
});

test('stats : compteurs et séries de 30 jours', async () => {
  const r = await get('/stats');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const k of ['patients', 'soignants', 'actifs7j', 'saisies7j', 'alertesOuvertes', 'invitationsEnAttente']) {
    assert.equal(typeof r.body[k], 'number', k);
  }
  assert.ok(r.body.actifs7j >= 1);
  assert.equal(r.body.connexionsParJour.length, 30);
  assert.equal(r.body.saisiesParJour.length, 30);
  const dates = r.body.connexionsParJour.map((p) => p.date);
  assert.deepEqual([...dates].sort(), dates);
  assert.ok(r.body.connexionsParJour.at(-1).connexions >= 1);
  assert.equal(r.body.derniersEvenements.length, 5);
  assert.equal((await get('/stats', j.patient)).status, 403);
});
