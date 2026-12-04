// Messagerie patient ↔ soignant (UC18, UC37) — contrat P15 à P17 et S13 à S15.
// Un patient n'échange qu'avec les médecins qui le suivent, et un soignant qu'avec ses patients (table suivre).
// Monté par patient.js et soignant.js, après leurs middlewares (req.idPatient / req.idMedecin déjà posés).
// Ce n'est pas un canal d'urgence : le front rappelle le 15.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { journaliser } = require('./auth');
const { notifier } = require('./notifications');

const MAX_CONTENU = 2000;
const PAR_PAGE = 50;
const EXTRAIT = 80;

// 30 messages par 15 minutes et par compte (contrat : limiteEnvoi).
const limiteEnvoi = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `message|${req.utilisateur.sub}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de messages envoyés. Réessayez dans quelques minutes.' },
});

// Les deux côtés de la conversation, vus depuis le compte connecté.
const COTES = {
  patient: {
    moi: (req) => req.idPatient,
    suivreMoi: 's.id_patient',
    table: 'medecin', cle: 'id_medecin', suivreAutre: 's.id_medecin',
    champId: 'soignantId', champNom: 'soignant',
    nom: (r) => `Dr ${r.prenom} ${r.nom}`.trim(),
    avecSpecialite: true,
    seulementAvecMessages: false, // le patient voit tous ses médecins, même sans message
  },
  soignant: {
    moi: (req) => req.idMedecin,
    suivreMoi: 's.id_medecin',
    table: 'patient', cle: 'id_patient', suivreAutre: 's.id_patient',
    champId: 'patientId', champNom: 'patient',
    nom: (r) => `${r.prenom} ${r.nom}`.trim(),
    avecSpecialite: false,
    seulementAvecMessages: true, // le soignant ne voit que les conversations commencées
  },
};

const idValide = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);
const extrait = (t) => (t.length > EXTRAIT ? `${t.slice(0, EXTRAIT - 1)}…` : t);
const versMessage = (r, monId) => ({
  id: r.id_message,
  deMoi: r.id_expediteur === monId,
  contenu: r.contenu,
  date: r.date_envoi,
  lu: r.date_lecture !== null,
});

function creerRouteur(nomCote) {
  const c = COTES[nomCote];
  const router = express.Router();

  // L'interlocuteur, seulement s'il est lié au compte connecté par la table suivre.
  async function interlocuteur(req, id) {
    const { rows } = await db.query(
      `SELECT a.${c.cle} AS id, a.id_user, a.prenom, a.nom
       FROM suivre s JOIN ${c.table} a ON a.${c.cle} = ${c.suivreAutre}
       WHERE ${c.suivreMoi} = $1 AND a.${c.cle} = $2`,
      [c.moi(req), id]);
    return rows[0] || null;
  }

  // GET / : liste des conversations (P15, S13)
  router.get('/', async (req, res, next) => {
    const monId = Number(req.utilisateur.sub);
    let q = '';
    if (nomCote === 'soignant' && req.query.q !== undefined) {
      q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (q.length > 100) return res.status(400).json({ error: 'Recherche limitée à 100 caractères.' });
    }
    try {
      const params = [c.moi(req), monId];
      let filtre = '';
      if (q) {
        params.push(`%${q.replace(/[\\%_]/g, (x) => `\\${x}`)}%`);
        filtre = `AND concat_ws(' ', a.prenom, a.nom) ILIKE $3`;
      }
      const { rows } = await db.query(
        `SELECT * FROM (SELECT a.${c.cle} AS id, a.prenom, a.nom${c.avecSpecialite ? ', a.specialite' : ''},
                dm.contenu, dm.date_envoi, dm.id_expediteur,
                (SELECT count(*) FROM message x
                  WHERE x.id_expediteur = a.id_user AND x.id_destinataire = $2 AND x.date_lecture IS NULL)::int AS non_lus
         FROM suivre s
         JOIN ${c.table} a ON a.${c.cle} = ${c.suivreAutre}
         LEFT JOIN LATERAL (
           SELECT contenu, date_envoi, id_expediteur FROM message x
           WHERE (x.id_expediteur = $2 AND x.id_destinataire = a.id_user)
              OR (x.id_expediteur = a.id_user AND x.id_destinataire = $2)
           ORDER BY x.date_envoi DESC, x.id_message DESC LIMIT 1) dm ON true
         WHERE ${c.suivreMoi} = $1 AND a.id_user IS NOT NULL ${filtre}
           ${c.seulementAvecMessages ? 'AND dm.date_envoi IS NOT NULL' : ''}) conv
         ORDER BY (non_lus > 0) DESC, date_envoi DESC NULLS LAST, nom, prenom`,
        params);
      return res.json(rows.map((r) => ({
        [c.champId]: r.id,
        [c.champNom]: c.nom(r),
        ...(c.avecSpecialite ? { specialite: r.specialite || null } : {}),
        dernierMessage: r.date_envoi
          ? { extrait: extrait(r.contenu), date: r.date_envoi, deMoi: r.id_expediteur === monId }
          : null,
        nonLus: r.non_lus,
      })));
    } catch (err) {
      return next(err);
    }
  });

  // GET /:id : fil de la conversation, 50 messages par page (P16, S14). Marque les messages reçus comme lus.
  router.get('/:id', async (req, res, next) => {
    const id = idValide(req.params.id);
    let avant = null;
    if (req.query.avant !== undefined) {
      avant = new Date(String(req.query.avant));
      if (Number.isNaN(avant.getTime())) return res.status(400).json({ error: 'avant : date ISO attendue.' });
    }
    try {
      const a = id && (await interlocuteur(req, id));
      if (!a || !a.id_user) return res.status(404).json({ error: 'Conversation introuvable.' });
      const monId = Number(req.utilisateur.sub);
      await db.query(
        `UPDATE message SET date_lecture = now()
         WHERE id_expediteur = $1 AND id_destinataire = $2 AND date_lecture IS NULL`,
        [a.id_user, monId]);
      const { rows } = await db.query(
        `SELECT id_message, id_expediteur, contenu, date_envoi, date_lecture FROM message
         WHERE ((id_expediteur = $1 AND id_destinataire = $2) OR (id_expediteur = $2 AND id_destinataire = $1))
           AND ($3::timestamptz IS NULL OR date_envoi < $3)
         ORDER BY date_envoi DESC, id_message DESC LIMIT ${PAR_PAGE + 1}`,
        [monId, a.id_user, avant]);
      const plusAnciens = rows.length > PAR_PAGE;
      return res.json({
        [c.champNom]: { id: a.id, nom: c.nom(a) },
        messages: rows.slice(0, PAR_PAGE).reverse().map((r) => versMessage(r, monId)),
        plusAnciens,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST / { soignantId | patientId, contenu } : envoi (P17, S15)
  router.post('/', limiteEnvoi, async (req, res, next) => {
    const id = idValide(req.body?.[c.champId]);
    const contenu = typeof req.body?.contenu === 'string' ? req.body.contenu.trim() : '';
    if (!contenu) return res.status(400).json({ error: 'Message vide.' });
    if (contenu.length > MAX_CONTENU) return res.status(400).json({ error: `Message trop long (${MAX_CONTENU} caractères maximum).` });
    try {
      const a = id && (await interlocuteur(req, id));
      if (!a) return res.status(404).json({ error: 'Conversation introuvable.' });
      if (!a.id_user) return res.status(409).json({ error: "Ce patient n'a pas encore activé son compte." });
      const monId = Number(req.utilisateur.sub);
      const { rows } = await db.query(
        `INSERT INTO message (id_expediteur, id_destinataire, contenu) VALUES ($1, $2, $3)
         RETURNING id_message, id_expediteur, contenu, date_envoi, date_lecture`,
        [monId, a.id_user, contenu]);
      await journaliser(req, monId, 'envoi_message', 'succes');
      // Le patient est prévenu d'un message de son médecin (une notification non lue par médecin à la fois).
      if (nomCote === 'soignant') {
        const { rows: [m] } = await db.query('SELECT prenom, nom FROM medecin WHERE id_medecin = $1', [req.idMedecin]);
        await db.query(
          `DELETE FROM notification WHERE cle = $1 AND date_lecture IS NOT NULL`, [`message-${a.id_user}-${req.idMedecin}`]);
        await notifier(a.id_user, {
          titre: `Nouveau message de Dr ${m.prenom} ${m.nom}`.trim(), texte: extrait(contenu),
          lien: '/patient/messagerie', cle: `message-${a.id_user}-${req.idMedecin}`,
        });
      }
      return res.status(201).json(versMessage(rows[0], monId));
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { patient: creerRouteur('patient'), soignant: creerRouteur('soignant') };
