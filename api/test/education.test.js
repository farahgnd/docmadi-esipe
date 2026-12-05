// Contenus éducatifs : espace patient/soignant (E1 à E7) et back-office admin (AD17 à AD23).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, db, creerJeuDeTest, nettoyer, fermer } = require('./helpers');

let j;
const auth = (u) => ({ Authorization: `Bearer ${u.jeton}` });
const adm = () => ({
  get: (url) => api().get(`/api/admin${url}`).set(auth(j.admin)),
  post: (url, body) => api().post(`/api/admin${url}`).set(auth(j.admin)).send(body),
  put: (url, body) => api().put(`/api/admin${url}`).set(auth(j.admin)).send(body),
  del: (url) => api().delete(`/api/admin${url}`).set(auth(j.admin)),
});
const edu = (url, u = j.patient) => api().get(`/api/education${url}`).set(auth(u));

const ARTICLE = {
  type: 'article', titre: 'Test fiche reins', categorie: 'traitement', resume: 'Résumé test',
  contenu: '## Titre\n\nUn paragraphe **important**.',
};
const QUIZ = {
  type: 'quiz', titre: 'Test quiz',
  questions: [
    { enonce: 'Q1 ?', choix: ['A', 'B'], bonneReponse: 1, explication: 'Parce que B.' },
    { enonce: 'Q2 ?', choix: ['A', 'B', 'C'], bonneReponse: 0 },
  ],
};

before(async () => {
  await nettoyer();
  j = await creerJeuDeTest();
});
after(async () => { await nettoyer(); await fermer(); });

test('accès : 401 sans jeton, 403 pour un admin côté éducation, 403 pour un patient côté back-office', async () => {
  assert.equal((await api().get('/api/education/articles')).status, 401);
  assert.equal((await edu('/articles', j.admin)).status, 403);
  assert.equal((await api().get('/api/admin/contenus').set(auth(j.patient))).status, 403);
  assert.equal((await api().get('/api/admin/contenus').set(auth(j.medecin))).status, 403);
});

test('admin : validation des champs (400)', async () => {
  assert.equal((await adm().post('/contenus', { type: 'video', titre: 'x' })).status, 400);
  assert.equal((await adm().post('/contenus', { ...ARTICLE, categorie: 'autre' })).status, 400);
  assert.equal((await adm().post('/contenus', { ...ARTICLE, contenu: '' })).status, 400);
  assert.equal((await adm().post('/contenus', { ...QUIZ, questions: [] })).status, 400);
  const mauvais = await adm().post('/contenus', { ...QUIZ, questions: [{ enonce: 'Q', choix: ['A', 'B'], bonneReponse: 2 }] });
  assert.equal(mauvais.status, 400);
  assert.match(mauvais.body.error, /Question 1/);
  assert.equal((await adm().post('/contenus', { type: 'faq', titre: 'Q ?', reponse: '', ordre: 1 })).status, 400);
});

test('article : brouillon invisible, publié visible, lecture notée, dépublier puis suppression refusée', async () => {
  const cree = await adm().post('/contenus', ARTICLE);
  assert.equal(cree.status, 201, JSON.stringify(cree.body));
  assert.equal(cree.body.statut, 'brouillon');
  assert.equal(cree.body.type, 'article');
  assert.equal(cree.body.auteur, 'Administrateur');
  const id = cree.body.id;

  // Brouillon : absent de la bibliothèque et 404 en lecture.
  assert.ok(!(await edu('/articles')).body.some((a) => a.id === id));
  assert.equal((await edu(`/articles/${id}`)).status, 404);

  const modifie = await adm().put(`/contenus/${id}`, { ...ARTICLE, titre: 'Test fiche reins (v2)' });
  assert.equal(modifie.status, 200);
  assert.equal(modifie.body.titre, 'Test fiche reins (v2)');
  assert.equal((await adm().put(`/contenus/${id}`, { ...ARTICLE, type: 'faq' })).status, 400);

  assert.deepEqual((await adm().post(`/contenus/${id}/publier`)).body, { id, statut: 'publie' });
  assert.equal((await adm().post(`/contenus/${id}/publier`)).status, 409);
  assert.equal((await adm().del(`/contenus/${id}`)).status, 409);

  // Côté patient : liste, recherche, filtre, lecture.
  const liste = await edu('/articles?q=fiche%20reins&categorie=traitement');
  assert.equal(liste.status, 200);
  const ligne = liste.body.find((a) => a.id === id);
  assert.ok(ligne);
  assert.equal(ligne.lu, false);
  assert.equal(ligne.contenu, undefined, 'la liste ne contient pas le texte');
  assert.ok(!(await edu('/articles?categorie=alimentation')).body.some((a) => a.id === id));
  assert.equal((await edu('/articles?categorie=xx')).status, 400);

  const lu = await edu(`/articles/${id}`);
  assert.equal(lu.status, 200);
  assert.match(lu.body.contenu, /important/);
  const { rows } = await db.query('SELECT date_consultation FROM diffuser WHERE id_patient = $1 AND id_contenu = $2',
    [j.patient.idPatient, id]);
  assert.ok(rows[0]?.date_consultation, 'lecture notée dans diffuser');
  assert.equal((await edu('/articles')).body.find((a) => a.id === id).lu, true);

  // Un soignant lit sans que rien ne soit noté.
  assert.equal((await edu(`/articles/${id}`, j.medecin)).status, 200);
  assert.equal((await edu('/articles', j.medecin)).body.find((a) => a.id === id).lu, undefined);

  assert.deepEqual((await adm().post(`/contenus/${id}/depublier`)).body, { id, statut: 'brouillon' });
  assert.equal((await adm().post(`/contenus/${id}/depublier`)).status, 409);
  assert.equal((await edu(`/articles/${id}`)).status, 404);
  // Déjà publié une fois : on ne le supprime plus.
  assert.equal((await adm().del(`/contenus/${id}`)).status, 409);
});

test('quiz : questions sans la bonne réponse, correction, score et historique', async () => {
  const cree = await adm().post('/contenus', QUIZ);
  assert.equal(cree.status, 201, JSON.stringify(cree.body));
  const id = cree.body.id;
  assert.equal(cree.body.questions[0].bonneReponse, 1, 'l’admin voit la bonne réponse');
  assert.equal((await edu(`/quiz/${id}`)).status, 404, 'brouillon invisible');
  await adm().post(`/contenus/${id}/publier`);

  const liste = await edu('/quiz');
  const ligne = liste.body.find((q) => q.id === id);
  assert.deepEqual({ nb: ligne.nbQuestions, score: ligne.dernierScore }, { nb: 2, score: null });

  const quiz = await edu(`/quiz/${id}`);
  assert.equal(quiz.status, 200);
  assert.equal(quiz.body.questions.length, 2);
  assert.ok(quiz.body.questions.every((q) => q.bonneReponse === undefined && q.explication === undefined),
    'aucune bonne réponse avant correction');
  const [q1, q2] = quiz.body.questions;

  const poster = (body, u = j.patient) => api().post(`/api/education/quiz/${id}/reponses`).set(auth(u)).send(body);
  assert.equal((await poster({ reponses: [{ questionId: q1.id, choix: 1 }] })).status, 400);
  assert.equal((await poster({ reponses: [{ questionId: q1.id, choix: 5 }, { questionId: q2.id, choix: 0 }] })).status, 400);
  assert.equal((await poster({ reponses: [{ questionId: q1.id, choix: 1 }, { questionId: q2.id, choix: 0 }] }, j.medecin)).status, 403);

  const corrige = await poster({ reponses: [{ questionId: q1.id, choix: 1 }, { questionId: q2.id, choix: 2 }] });
  assert.equal(corrige.status, 201, JSON.stringify(corrige.body));
  assert.equal(corrige.body.score, 1);
  assert.equal(corrige.body.sur, 2);
  assert.deepEqual(corrige.body.correction.map((c) => c.correct), [true, false]);
  assert.equal(corrige.body.correction[0].explication, 'Parce que B.');
  assert.equal(corrige.body.correction[1].bonneReponse, 0);

  assert.deepEqual((await edu('/quiz')).body.find((q) => q.id === id).dernierScore.score, 1);
  assert.equal((await edu('/quiz', j.medecin)).body.find((q) => q.id === id).dernierScore, null);
  const resultats = await edu('/quiz/resultats');
  assert.equal(resultats.status, 200);
  assert.equal(resultats.body[0].quizId, id);
  assert.equal((await edu('/quiz/resultats', j.medecin)).status, 403);
  assert.equal((await edu('/quiz/resultats', j.autrePatient)).body.length, 0, 'chacun ses résultats');

  // Modification des questions par l'admin.
  const modifie = await adm().put(`/contenus/${id}`, { titre: 'Test quiz', questions: [QUIZ.questions[0]] });
  assert.equal(modifie.status, 200);
  assert.equal(modifie.body.questions.length, 1);
});

test('FAQ : ordre, brouillon supprimable, 404', async () => {
  const a = await adm().post('/contenus', { type: 'faq', titre: 'Test question B ?', reponse: 'Réponse B.', ordre: 9002 });
  const b = await adm().post('/contenus', { type: 'faq', titre: 'Test question A ?', reponse: 'Réponse A.', ordre: 9001 });
  assert.equal(a.status, 201);
  await adm().post(`/contenus/${a.body.id}/publier`);
  await adm().post(`/contenus/${b.body.id}/publier`);
  const faq = await edu('/faq');
  assert.equal(faq.status, 200);
  const ids = faq.body.map((f) => f.id);
  assert.ok(ids.indexOf(b.body.id) < ids.indexOf(a.body.id), 'triée par ordre');
  assert.equal(faq.body.find((f) => f.id === a.body.id).reponse, 'Réponse B.');

  const liste = await adm().get('/contenus?type=faq');
  assert.ok(liste.body.every((c) => c.type === 'faq'));
  assert.equal((await adm().get('/contenus?type=xx')).status, 400);

  const brouillon = await adm().post('/contenus', { type: 'faq', titre: 'Test à supprimer ?', reponse: 'Oui.' });
  assert.equal((await adm().del(`/contenus/${brouillon.body.id}`)).status, 204);
  assert.equal((await adm().get(`/contenus/${brouillon.body.id}`)).status, 404);
  assert.equal((await adm().get('/contenus/abc')).status, 404);
  assert.equal((await edu('/articles/999999999')).status, 404);
});
