// Double authentification par e-mail (branche etape5 d'Abdel-Aziz) : les tests décrits dans
// GUIDE-ETAPE5-DOUBLE-AUTHENTIFICATION.md, automatisés.
const crypto = require('crypto');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { api, db, creerUtilisateur, nettoyer, fermer } = require('./helpers');

const MDP = 'Mot-de-passe-2026!';
let compte;

// Le code n'est envoyé que par e-mail : le test pose un code connu (même empreinte que mfa.js).
const poserCode = (idUser, code) => db.query(
  'UPDATE code_connexion SET code_hash = $1 WHERE id_user = $2',
  [crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${idUser}:${code}`).digest('hex'), idUser]);
const connexion = () => api().post('/api/auth/login').send({ identifiant: compte.email, password: MDP });

before(async () => {
  await nettoyer();
  compte = await creerUtilisateur('medecin', { hash: await bcrypt.hash(MDP, 4) });
});
after(async () => { await nettoyer(); await fermer(); });

test('bon mot de passe : code demandé, aucune session', async () => {
  const mauvais = await api().post('/api/auth/login').send({ identifiant: compte.email, password: 'faux' });
  assert.equal(mauvais.status, 401);
  const r = await connexion();
  assert.equal(r.status, 200);
  assert.equal(r.body.mfa, true);
  assert.equal(r.body.token, undefined);
  assert.match(r.body.email, /^te\*\*\*@test\.local$/);
  // Le jeton d'étape n'ouvre aucune route protégée.
  for (const url of ['/api/auth/me', '/api/soignant/patients']) {
    const me = await api().get(url).set('Authorization', `Bearer ${r.body.mfaToken}`);
    assert.equal(me.status, 401, url);
  }
});

test('bon code : session ouverte, code inutilisable une seconde fois', async () => {
  const { body } = await connexion();
  await poserCode(compte.idUser, '12345');
  const faux = await api().post('/api/auth/verifier-code').send({ mfaToken: body.mfaToken, code: '00000' });
  assert.equal(faux.status, 401);
  assert.match(faux.body.error, /Il vous reste 4 essai/);

  const ok = await api().post('/api/auth/verifier-code').send({ mfaToken: body.mfaToken, code: '12345' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.role, 'soignant');
  const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${ok.body.token}`);
  assert.equal(me.status, 200);

  const encore = await api().post('/api/auth/verifier-code').send({ mfaToken: body.mfaToken, code: '12345' });
  assert.equal(encore.status, 401);
});

test('5 échecs : même le bon code est refusé', async () => {
  const { body } = await connexion();
  await poserCode(compte.idUser, '54321');
  for (let i = 0; i < 5; i += 1) {
    await api().post('/api/auth/verifier-code').send({ mfaToken: body.mfaToken, code: '11111' });
  }
  const r = await api().post('/api/auth/verifier-code').send({ mfaToken: body.mfaToken, code: '54321' });
  assert.equal(r.status, 401);
});

test('renvoi refusé avant une minute, format du code et jeton vérifiés', async () => {
  const { body } = await connexion();
  const tot = await api().post('/api/auth/renvoyer-code').send({ mfaToken: body.mfaToken });
  assert.equal(tot.status, 429);
  const format = await api().post('/api/auth/verifier-code').send({ mfaToken: body.mfaToken, code: '12a' });
  assert.equal(format.status, 400);
  const sansJeton = await api().post('/api/auth/verifier-code').send({ mfaToken: 'nimporte', code: '12345' });
  assert.equal(sansJeton.status, 401);
});
