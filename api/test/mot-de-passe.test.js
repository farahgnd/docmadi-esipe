// Mot de passe oublié (AU6 à AU9) : lien à usage unique, code à 6 chiffres, essais limités.
// Les e-mails ne partent pas en test : on remplace l'empreinte du jeton et du code par des valeurs connues.
const crypto = require('crypto');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { api, db, creerUtilisateur, nettoyer, fermer } = require('./helpers');
const { empreinteJeton } = require('../src/validation');
const { empreinteCode } = require('../src/motdepasse');

const NOUVEAU_MDP = 'Nouveau-mdp-2026!';
let compte;

before(async () => {
  await nettoyer();
  compte = await creerUtilisateur('patient', { hash: await bcrypt.hash('Ancien-mdp-2026!', 4) });
});
after(async () => { await nettoyer(); await fermer(); });

// Demande un lien, puis remplace son empreinte par celle d'un jeton connu du test.
async function demanderLien(email) {
  const r = await api().post('/api/auth/forgot-password').send({ email });
  assert.equal(r.status, 200);
  const token = crypto.randomBytes(32).toString('base64url');
  const maj = await db.query(
    `UPDATE jeton_usage_unique SET token_hash = $1
     WHERE id_jeton = (SELECT max(id_jeton) FROM jeton_usage_unique j JOIN utilisateur u USING (id_user) WHERE u.email = $2)`,
    [empreinteJeton(token), email]);
  assert.equal(maj.rowCount, 1);
  return token;
}
const fixerCode = (token, code) =>
  db.query('UPDATE jeton_usage_unique SET code_hash = $1 WHERE token_hash = $2', [empreinteCode(code), empreinteJeton(token)]);

test('même réponse que le compte existe ou non, e-mail invalide refusé', async () => {
  const connu = await api().post('/api/auth/forgot-password').send({ email: compte.email });
  const inconnu = await api().post('/api/auth/forgot-password').send({ email: 'personne@test.local' });
  assert.equal(connu.status, 200);
  assert.deepEqual(connu.body, inconnu.body);
  const invalide = await api().post('/api/auth/forgot-password').send({ email: 'pas-un-email' });
  assert.equal(invalide.status, 400);
});

test('parcours complet : lien, nouveau mot de passe, code, puis connexion', async () => {
  const token = await demanderLien(compte.email);

  const faible = await api().post('/api/auth/reset-password').send({ token, password: 'court' });
  assert.equal(faible.status, 400);

  const etape1 = await api().post('/api/auth/reset-password').send({ token, password: NOUVEAU_MDP });
  assert.equal(etape1.status, 200, JSON.stringify(etape1.body));
  assert.equal(etape1.body.expiresIn, 600);
  assert.match(etape1.body.email, /^t\*\*\*@test\.local$/);

  await fixerCode(token, '123456');
  const faux = await api().post('/api/auth/verify-code').send({ token, code: '000000' });
  assert.equal(faux.status, 400);
  assert.equal(faux.body.error, 'Code incorrect.');

  const ok = await api().post('/api/auth/verify-code').send({ token, code: '123456' });
  assert.equal(ok.status, 200);

  // Le lien ne sert qu'une fois.
  const encore = await api().post('/api/auth/verify-code').send({ token, code: '123456' });
  assert.equal(encore.status, 404);

  const login = await api().post('/api/auth/login').send({ identifiant: compte.email, password: NOUVEAU_MDP });
  assert.equal(login.status, 200, JSON.stringify(login.body));
});

test('une nouvelle demande révoque le lien précédent', async () => {
  const ancien = await demanderLien(compte.email);
  await demanderLien(compte.email);
  const r = await api().post('/api/auth/reset-password').send({ token: ancien, password: NOUVEAU_MDP });
  assert.equal(r.status, 404);
});

test('5 codes faux : le lien est invalidé', async () => {
  const autre = await creerUtilisateur('patient');
  const token = await demanderLien(autre.email);
  await api().post('/api/auth/reset-password').send({ token, password: NOUVEAU_MDP });
  await fixerCode(token, '654321');
  const statuts = [];
  for (let i = 0; i < 3; i += 1) {
    statuts.push((await api().post('/api/auth/verify-code').send({ token, code: '111111' })).status);
  }
  assert.deepEqual(statuts, [400, 400, 400]);
  // Le limiteur (5 requêtes par jeton) passe avant : on simule le 4e échec en base, puis le 5e.
  const cinquieme = await db.query('UPDATE jeton_usage_unique SET essais = 4 WHERE token_hash = $1', [empreinteJeton(token)]);
  assert.equal(cinquieme.rowCount, 1);
  const bloque = await api().post('/api/auth/verify-code').send({ token, code: '111111' });
  assert.equal(bloque.status, 404);
  const { rows } = await db.query('SELECT revoque_le FROM jeton_usage_unique WHERE token_hash = $1', [empreinteJeton(token)]);
  assert.ok(rows[0].revoque_le);
});

test('renvoi du code : refusé avant 60 s, jeton inconnu 404, format du code vérifié', async () => {
  const autre = await creerUtilisateur('patient');
  const token = await demanderLien(autre.email);
  await api().post('/api/auth/reset-password').send({ token, password: NOUVEAU_MDP });
  const tropTot = await api().post('/api/auth/resend-code').send({ token });
  assert.equal(tropTot.status, 429);
  await db.query(`UPDATE jeton_usage_unique SET code_envoye_le = now() - interval '2 minutes' WHERE token_hash = $1`, [empreinteJeton(token)]);
  const renvoi = await api().post('/api/auth/resend-code').send({ token });
  assert.equal(renvoi.status, 200);

  const inconnu = await api().post('/api/auth/resend-code').send({ token: 'x'.repeat(43) });
  assert.equal(inconnu.status, 404);
  const format = await api().post('/api/auth/verify-code').send({ token, code: '12ab' });
  assert.equal(format.status, 400);
});

test('compte suspendu : aucun lien utilisable', async () => {
  const suspendu = await creerUtilisateur('patient', { statut: 'suspendu' });
  await api().post('/api/auth/forgot-password').send({ email: suspendu.email });
  const { rowCount } = await db.query('SELECT 1 FROM jeton_usage_unique WHERE id_user = $1', [suspendu.idUser]);
  assert.equal(rowCount, 0);
});
