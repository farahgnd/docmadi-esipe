// Contenus éducatifs pour les patients et les soignants (C6, contrat E1 à E7) : fiches, quiz, FAQ.
// Seuls les contenus PUBLIÉS sont visibles. La bonne réponse d'un quiz n'est jamais envoyée avant la correction.
const express = require('express');
const db = require('./db');
const { exigerConnexion, exigerRole } = require('./auth');

const router = express.Router();
router.use(exigerConnexion, exigerRole('patient', 'soignant'));

// Pour un patient : son identifiant (lecture des fiches, scores des quiz).
router.use(async (req, res, next) => {
  if (req.utilisateur.role !== 'patient') return next();
  try {
    const { rows } = await db.query('SELECT id_patient FROM patient WHERE id_user = $1', [Number(req.utilisateur.sub)]);
    if (!rows[0]) return res.status(403).json({ error: 'Profil patient introuvable.' });
    req.idPatient = rows[0].id_patient;
    return next();
  } catch (err) {
    return next(err);
  }
});

const CATEGORIES = ['traitement', 'alimentation', 'activite', 'symptomes', 'vie_quotidienne'];
const lireId = (v) => (/^[1-9]\d{0,9}$/.test(String(v)) ? Number(v) : null);
const jourIso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const ARTICLE = `type_contenu IN ('article', 'fiche') AND statut = 'publie'`;

const versArticle = (r) => ({
  id: r.id_contenu, titre: r.titre, categorie: r.categorie, resume: r.resume, publieLe: jourIso(r.date_publication),
  ...(r.lu === undefined ? {} : { lu: r.lu }),
});

// E1 — GET /api/education/articles?q&categorie
router.get('/articles', async (req, res, next) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const categorie = req.query.categorie;
  if (q.length > 100) return res.status(400).json({ error: 'Recherche trop longue (100 caractères au plus).' });
  if (categorie !== undefined && !CATEGORIES.includes(categorie)) return res.status(400).json({ error: 'Catégorie inconnue.' });
  try {
    const motif = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const { rows } = await db.query(
      `SELECT c.id_contenu, c.titre, c.categorie, c.resume, c.date_publication,
              ${req.idPatient ? 'EXISTS (SELECT 1 FROM diffuser d WHERE d.id_contenu = c.id_contenu AND d.id_patient = $3 AND d.date_consultation IS NOT NULL)' : 'NULL'} AS lu
       FROM contenu_educatif c
       WHERE ${ARTICLE}
         AND ($1::text IS NULL OR c.titre ILIKE $1 OR c.resume ILIKE $1)
         AND ($2::text IS NULL OR c.categorie = $2)
       ORDER BY c.date_publication DESC, c.id_contenu`,
      req.idPatient ? [motif, categorie || null, req.idPatient] : [motif, categorie || null]);
    return res.json(rows.map((r) => versArticle(req.idPatient ? r : { ...r, lu: undefined })));
  } catch (err) {
    return next(err);
  }
});

// E2 — GET /api/education/articles/:id (la lecture d'un patient est notée dans diffuser)
router.get('/articles/:id', async (req, res, next) => {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Article introuvable.' });
  try {
    const { rows } = await db.query(
      `SELECT id_contenu, titre, categorie, resume, contenu, date_publication FROM contenu_educatif c WHERE id_contenu = $1 AND ${ARTICLE}`, [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Article introuvable.' });
    if (req.idPatient) {
      await db.query(
        `INSERT INTO diffuser (id_patient, id_contenu, date_consultation) VALUES ($1, $2, now())
         ON CONFLICT (id_patient, id_contenu) DO UPDATE SET date_consultation = now()`, [req.idPatient, id]);
    }
    return res.json({ ...versArticle(rows[0]), contenu: rows[0].contenu || '' });
  } catch (err) {
    return next(err);
  }
});

// E3 — GET /api/education/quiz
router.get('/quiz', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT c.id_contenu, c.titre, count(q.id_question)::int AS nb,
              d.score, d.sur, d.date_passage
       FROM contenu_educatif c
       JOIN quiz_question q ON q.id_contenu = c.id_contenu
       LEFT JOIN LATERAL (SELECT score, sur, date_passage FROM quiz_resultat r
                          WHERE r.id_contenu = c.id_contenu AND r.id_patient = $1
                          ORDER BY date_passage DESC LIMIT 1) d ON true
       WHERE c.type_contenu = 'quiz' AND c.statut = 'publie'
       GROUP BY c.id_contenu, d.score, d.sur, d.date_passage
       ORDER BY c.date_publication DESC, c.id_contenu`,
      [req.idPatient || null]);
    return res.json(rows.map((r) => ({
      id: r.id_contenu, titre: r.titre, nbQuestions: r.nb,
      dernierScore: r.date_passage ? { score: r.score, sur: r.sur, date: r.date_passage } : null,
    })));
  } catch (err) {
    return next(err);
  }
});

// E6 — GET /api/education/quiz/resultats (patient ; avant /quiz/:id)
router.get('/quiz/resultats', exigerRole('patient'), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT r.id_contenu, c.titre, r.score, r.sur, r.date_passage
       FROM quiz_resultat r JOIN contenu_educatif c ON c.id_contenu = r.id_contenu
       WHERE r.id_patient = $1 ORDER BY r.date_passage DESC LIMIT 50`, [req.idPatient]);
    return res.json(rows.map((r) => ({ quizId: r.id_contenu, titre: r.titre, score: r.score, sur: r.sur, date: r.date_passage })));
  } catch (err) {
    return next(err);
  }
});

async function lireQuiz(id) {
  const { rows } = await db.query(
    `SELECT c.titre, q.id_question, q.enonce, q.choix, q.bonne_reponse, q.explication
     FROM contenu_educatif c JOIN quiz_question q ON q.id_contenu = c.id_contenu
     WHERE c.id_contenu = $1 AND c.type_contenu = 'quiz' AND c.statut = 'publie'
     ORDER BY q.ordre`, [id]);
  return rows.length ? { titre: rows[0].titre, questions: rows } : null;
}

// E4 — GET /api/education/quiz/:id (sans les bonnes réponses)
router.get('/quiz/:id', async (req, res, next) => {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Quiz introuvable.' });
  try {
    const quiz = await lireQuiz(id);
    if (!quiz) return res.status(404).json({ error: 'Quiz introuvable.' });
    return res.json({
      id, titre: quiz.titre,
      questions: quiz.questions.map((q) => ({ id: q.id_question, enonce: q.enonce, choix: q.choix })),
    });
  } catch (err) {
    return next(err);
  }
});

// E5 — POST /api/education/quiz/:id/reponses { reponses: [{ questionId, choix }] } (patient)
router.post('/quiz/:id/reponses', exigerRole('patient'), async (req, res, next) => {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Quiz introuvable.' });
  try {
    const quiz = await lireQuiz(id);
    if (!quiz) return res.status(404).json({ error: 'Quiz introuvable.' });
    const reponses = Array.isArray(req.body?.reponses) ? req.body.reponses : null;
    const parQuestion = new Map();
    for (const r of reponses || []) {
      if (!r || !Number.isInteger(r.questionId) || !Number.isInteger(r.choix) || parQuestion.has(r.questionId)) {
        return res.status(400).json({ error: 'Réponses invalides.' });
      }
      parQuestion.set(r.questionId, r.choix);
    }
    if (parQuestion.size !== quiz.questions.length || !quiz.questions.every((q) => parQuestion.has(q.id_question))) {
      return res.status(400).json({ error: 'Répondez à toutes les questions.' });
    }
    const correction = quiz.questions.map((q) => {
      const choix = parQuestion.get(q.id_question);
      if (choix < 0 || choix >= q.choix.length) return null;
      return { questionId: q.id_question, bonneReponse: q.bonne_reponse, correct: choix === q.bonne_reponse, explication: q.explication };
    });
    if (correction.includes(null)) return res.status(400).json({ error: 'Réponses invalides.' });
    const score = correction.filter((c) => c.correct).length;
    const sur = correction.length;
    await db.query('INSERT INTO quiz_resultat (id_patient, id_contenu, score, sur) VALUES ($1, $2, $3, $4)',
      [req.idPatient, id, score, sur]);
    return res.status(201).json({ score, sur, correction });
  } catch (err) {
    return next(err);
  }
});

// E7 — GET /api/education/faq
router.get('/faq', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id_contenu, titre, contenu, ordre FROM contenu_educatif
       WHERE type_contenu = 'faq' AND statut = 'publie'
       ORDER BY ordre NULLS LAST, id_contenu`);
    return res.json(rows.map((r) => ({ id: r.id_contenu, question: r.titre, reponse: r.contenu || '', ordre: r.ordre })));
  } catch (err) {
    return next(err);
  }
});

module.exports = { router, CATEGORIES };
