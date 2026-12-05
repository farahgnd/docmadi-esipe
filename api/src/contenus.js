// Back-office des contenus éducatifs (C6, contrat AD17 à AD23) : fiches, quiz, FAQ.
// Monté dans le routeur admin (connexion + rôle admin déjà vérifiés, req.idAdmin connu).
const express = require('express');
const db = require('./db');
const { journaliser } = require('./auth');
const { CATEGORIES } = require('./education');

const router = express.Router();

const TYPES = ['article', 'quiz', 'faq'];
const lireId = (v) => (/^[1-9]\d{0,9}$/.test(String(v)) ? Number(v) : null);
// Types de la base -> type affiché (les anciennes « fiches » sont des articles).
const TYPE_FRONT = { article: 'article', fiche: 'article', quiz: 'quiz', faq: 'faq' };
const typesBase = (t) => (t === 'article' ? ['article', 'fiche'] : [t]);
const chaine = (v) => (typeof v === 'string' ? v.trim() : '');

// Vérifie le corps d'AD19 / AD20 pour un type donné. Renvoie { erreur } ou { champs }.
function lireCorps(body, type) {
  const b = body || {};
  const titre = chaine(b.titre);
  if (!titre || titre.length > 200) return { erreur: type === 'faq' ? 'La question doit faire de 1 à 200 caractères.' : 'Le titre doit faire de 1 à 200 caractères.' };
  if (type === 'article') {
    if (!CATEGORIES.includes(b.categorie)) return { erreur: 'Catégorie inconnue.' };
    const resume = chaine(b.resume);
    if (resume.length > 500) return { erreur: 'Le résumé fait 500 caractères au plus.' };
    const contenu = typeof b.contenu === 'string' ? b.contenu.replace(/\r\n/g, '\n').trim() : '';
    if (!contenu || contenu.length > 50000) return { erreur: 'Le contenu doit faire de 1 à 50 000 caractères.' };
    return { champs: { titre, categorie: b.categorie, resume: resume || null, contenu } };
  }
  if (type === 'faq') {
    const reponse = chaine(b.reponse);
    if (!reponse || reponse.length > 5000) return { erreur: 'La réponse doit faire de 1 à 5 000 caractères.' };
    if (b.ordre !== undefined && b.ordre !== null && !(Number.isInteger(b.ordre) && b.ordre >= 1 && b.ordre <= 10000)) {
      return { erreur: "L'ordre doit être un entier positif." };
    }
    return { champs: { titre, contenu: reponse, ordre: b.ordre ?? null } };
  }
  // quiz
  if (!Array.isArray(b.questions) || b.questions.length < 1 || b.questions.length > 20) {
    return { erreur: 'Un quiz compte de 1 à 20 questions.' };
  }
  const questions = [];
  for (const [i, q] of b.questions.entries()) {
    const n = i + 1;
    const enonce = chaine(q?.enonce);
    if (!enonce || enonce.length > 500) return { erreur: `Question ${n} : l'énoncé doit faire de 1 à 500 caractères.` };
    if (!Array.isArray(q.choix) || q.choix.length < 2 || q.choix.length > 6) return { erreur: `Question ${n} : de 2 à 6 choix.` };
    const choix = q.choix.map(chaine);
    if (choix.some((c) => !c || c.length > 200)) return { erreur: `Question ${n} : chaque choix fait de 1 à 200 caractères.` };
    if (!Number.isInteger(q.bonneReponse) || q.bonneReponse < 0 || q.bonneReponse >= choix.length) {
      return { erreur: `Question ${n} : indiquez la bonne réponse.` };
    }
    const explication = chaine(q.explication);
    if (explication.length > 1000) return { erreur: `Question ${n} : l'explication fait 1 000 caractères au plus.` };
    questions.push({ enonce, choix, bonneReponse: q.bonneReponse, explication: explication || null });
  }
  return { champs: { titre, questions } };
}

const SELECT = `
  SELECT c.id_contenu, c.titre, c.type_contenu, c.statut, c.deja_publie, c.date_maj, c.categorie, c.resume, c.contenu, c.ordre,
         CASE WHEN m.id_medecin IS NOT NULL THEN 'Dr ' || m.prenom || ' ' || m.nom ELSE 'Administrateur' END AS auteur
  FROM contenu_educatif c LEFT JOIN medecin m ON m.id_medecin = c.id_medecin`;

const versResume = (r) => ({
  id: r.id_contenu, titre: r.titre, type: TYPE_FRONT[r.type_contenu], auteur: r.auteur, statut: r.statut, dejaPublie: r.deja_publie, majLe: r.date_maj,
});

// Objet complet (AD18), ou null si le contenu n'existe pas (ou est une vidéo, non gérée ici).
async function lireComplet(id, client = db) {
  const { rows } = await client.query(`${SELECT} WHERE c.id_contenu = $1 AND c.type_contenu <> 'video'`, [id]);
  const r = rows[0];
  if (!r) return null;
  const base = versResume(r);
  if (base.type === 'article') return { ...base, categorie: r.categorie, resume: r.resume, contenu: r.contenu || '' };
  if (base.type === 'faq') return { ...base, reponse: r.contenu || '', ordre: r.ordre };
  const q = await client.query(
    'SELECT id_question, enonce, choix, bonne_reponse, explication FROM quiz_question WHERE id_contenu = $1 ORDER BY ordre', [id]);
  return {
    ...base,
    questions: q.rows.map((x) => ({ id: x.id_question, enonce: x.enonce, choix: x.choix, bonneReponse: x.bonne_reponse, explication: x.explication })),
  };
}

// Écrit les champs propres au type, en transaction (questions d'un quiz remplacées en bloc).
async function ecrire(client, id, type, champs) {
  if (type === 'article') {
    await client.query(
      `UPDATE contenu_educatif SET titre = $2, categorie = $3, resume = $4::text, description = $4::text, contenu = $5, date_maj = now()
       WHERE id_contenu = $1`, [id, champs.titre, champs.categorie, champs.resume, champs.contenu]);
  } else if (type === 'faq') {
    await client.query('UPDATE contenu_educatif SET titre = $2, contenu = $3, ordre = $4, date_maj = now() WHERE id_contenu = $1',
      [id, champs.titre, champs.contenu, champs.ordre]);
  } else {
    await client.query('UPDATE contenu_educatif SET titre = $2, date_maj = now() WHERE id_contenu = $1', [id, champs.titre]);
    await client.query('DELETE FROM quiz_question WHERE id_contenu = $1', [id]);
    for (const [i, q] of champs.questions.entries()) {
      await client.query(
        `INSERT INTO quiz_question (id_contenu, ordre, enonce, choix, bonne_reponse, explication)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6)`, [id, i + 1, q.enonce, JSON.stringify(q.choix), q.bonneReponse, q.explication]);
    }
  }
}

async function enTransaction(fn) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const resultat = await fn(client);
    await client.query('COMMIT');
    return resultat;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// AD17 — GET /api/admin/contenus?type
router.get('/contenus', async (req, res, next) => {
  const { type } = req.query;
  if (type !== undefined && !TYPES.includes(type)) return res.status(400).json({ error: 'Type inconnu.' });
  try {
    const { rows } = await db.query(
      `${SELECT} WHERE c.type_contenu = ANY($1::text[]) ORDER BY c.type_contenu, c.ordre NULLS LAST, c.date_maj DESC, c.id_contenu`,
      [type ? typesBase(type) : ['article', 'fiche', 'quiz', 'faq']]);
    return res.json(rows.map(versResume));
  } catch (err) {
    return next(err);
  }
});

// AD18 — GET /api/admin/contenus/:id
router.get('/contenus/:id', async (req, res, next) => {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Contenu introuvable.' });
  try {
    const contenu = await lireComplet(id);
    return contenu ? res.json(contenu) : res.status(404).json({ error: 'Contenu introuvable.' });
  } catch (err) {
    return next(err);
  }
});

// AD19 — POST /api/admin/contenus (crée un brouillon)
router.post('/contenus', async (req, res, next) => {
  const type = req.body?.type;
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'Type inconnu (article, quiz ou faq).' });
  const { erreur, champs } = lireCorps(req.body, type);
  if (erreur) return res.status(400).json({ error: erreur });
  try {
    const contenu = await enTransaction(async (client) => {
      const r = await client.query(
        `INSERT INTO contenu_educatif (id_admin, titre, type_contenu, statut) VALUES ($1, $2, $3, 'brouillon') RETURNING id_contenu`,
        [req.idAdmin, champs.titre, type]);
      const id = r.rows[0].id_contenu;
      await ecrire(client, id, type, champs);
      return lireComplet(id, client);
    });
    await journaliser(req, Number(req.utilisateur.sub), 'creation_contenu', 'succes');
    return res.status(201).json(contenu);
  } catch (err) {
    return next(err);
  }
});

// AD20 — PUT /api/admin/contenus/:id (le type ne change pas)
router.put('/contenus/:id', async (req, res, next) => {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Contenu introuvable.' });
  try {
    const actuel = await lireComplet(id);
    if (!actuel) return res.status(404).json({ error: 'Contenu introuvable.' });
    if (req.body?.type !== undefined && req.body.type !== actuel.type) {
      return res.status(400).json({ error: 'Le type d\'un contenu ne se modifie pas.' });
    }
    const { erreur, champs } = lireCorps(req.body, actuel.type);
    if (erreur) return res.status(400).json({ error: erreur });
    const contenu = await enTransaction(async (client) => {
      await ecrire(client, id, actuel.type, champs);
      return lireComplet(id, client);
    });
    await journaliser(req, Number(req.utilisateur.sub), 'modification_contenu', 'succes');
    return res.json(contenu);
  } catch (err) {
    return next(err);
  }
});

// AD21 / AD22 — publier, dépublier
async function changerStatut(req, res, next, publier) {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Contenu introuvable.' });
  try {
    const existe = await db.query(`SELECT statut FROM contenu_educatif WHERE id_contenu = $1 AND type_contenu <> 'video'`, [id]);
    if (!existe.rows[0]) return res.status(404).json({ error: 'Contenu introuvable.' });
    const cible = publier ? 'publie' : 'brouillon';
    if (existe.rows[0].statut === cible) {
      return res.status(409).json({ error: publier ? 'Ce contenu est déjà publié.' : "Ce contenu n'est pas publié." });
    }
    await db.query(
      `UPDATE contenu_educatif SET statut = $2, date_maj = now()
         ${publier ? ', deja_publie = true, date_publication = CURRENT_DATE' : ''}
       WHERE id_contenu = $1`, [id, cible]);
    await journaliser(req, Number(req.utilisateur.sub), 'publication_contenu', 'succes');
    return res.json({ id, statut: cible });
  } catch (err) {
    return next(err);
  }
}
router.post('/contenus/:id/publier', (req, res, next) => changerStatut(req, res, next, true));
router.post('/contenus/:id/depublier', (req, res, next) => changerStatut(req, res, next, false));

// AD23 — DELETE /api/admin/contenus/:id (brouillon jamais publié seulement)
router.delete('/contenus/:id', async (req, res, next) => {
  const id = lireId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Contenu introuvable.' });
  try {
    const existe = await db.query(`SELECT statut, deja_publie FROM contenu_educatif WHERE id_contenu = $1 AND type_contenu <> 'video'`, [id]);
    if (!existe.rows[0]) return res.status(404).json({ error: 'Contenu introuvable.' });
    if (existe.rows[0].statut !== 'brouillon') return res.status(409).json({ error: 'Dépubliez ce contenu avant de le supprimer.' });
    if (existe.rows[0].deja_publie) {
      return res.status(409).json({ error: 'Ce contenu a déjà été publié : gardez-le en brouillon plutôt que de le supprimer.' });
    }
    await db.query('DELETE FROM contenu_educatif WHERE id_contenu = $1', [id]);
    await journaliser(req, Number(req.utilisateur.sub), 'suppression_contenu', 'succes');
    return res.status(204).end();
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
