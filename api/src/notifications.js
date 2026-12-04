// Notifications du patient (UC15 rappels, UC16 alertes) — contrat P12 à P14, plus le bouton urgence.
// Monté dans le routeur patient (req.idPatient est déjà connu).
//
// Tant que le calcul de nuit (C4) n'existe pas, les rappels sont créés « à la demande » quand le patient
// ouvre l'application (accueil ou notifications). Chaque rappel a une clé unique : il n'est jamais créé deux fois.
const express = require('express');
const db = require('./db');
const { journaliser } = require('./auth');
const { FUSEAU, aujourdhui } = require('./saisies');
const { resumePrisesDuJour } = require('./traitements');

const router = express.Router();

// Les messages d'alerte sont écrits pour les soignants : le patient voit une phrase simple.
const MESSAGE_ALERTE = {
  critique: 'Une valeur importante a été signalée à votre équipe soignante. Elle va vous contacter.',
  attention: 'Une valeur à surveiller a été signalée à votre équipe soignante.',
  info: 'Votre équipe soignante a reçu une information sur votre suivi.',
};
const TITRE_ALERTE = {
  critique: 'Valeur importante signalée',
  attention: 'Valeur à surveiller',
  info: 'Information sur votre suivi',
};
const HEURE_RAPPEL_SAISIE = 18; // après 18 h (Paris), rappel si la saisie du jour manque
const RETARD_PRISE_MIN = 60; // une prise non confirmée 1 h après l'heure prévue déclenche un rappel

// Crée une notification. Avec une clé, ne fait rien si elle existe déjà.
async function notifier(idUser, { type = 'rappel', titre, texte = null, lien = null, cle = null }) {
  await db.query(
    `INSERT INTO notification (id_user, type, titre, texte, lien, cle) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (cle) DO NOTHING`,
    [idUser, type, titre.slice(0, 150), texte, lien, cle]);
}

// Rappels et alertes du patient, créés une seule fois chacun.
async function genererRappels(idPatient, idUser) {
  const jour = aujourdhui();
  const heureParis = Number(new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  const libelles = Object.keys(TITRE_ALERTE);

  await resumePrisesDuJour(idPatient); // crée les prises du jour si besoin
  await Promise.all([
    // Alertes ouvertes de la dernière semaine (UC16), datées de la création de l'alerte.
    db.query(
      `INSERT INTO notification (id_user, type, titre, texte, lien, cle, date_creation)
       SELECT $2, 'alerte',
              (ARRAY[$3::text, $4::text, $5::text])[array_position(ARRAY['critique', 'attention', 'info'], a.niveau)],
              (ARRAY[$6::text, $7::text, $8::text])[array_position(ARRAY['critique', 'attention', 'info'], a.niveau)],
              '/patient/accueil', 'alerte-' || a.id_alerte, a.date_creation
       FROM alerte a
       WHERE a.id_patient = $1 AND a.statut <> 'traitee' AND a.date_creation >= now() - interval '7 days'
       ON CONFLICT (cle) DO NOTHING`,
      [idPatient, idUser, ...libelles.map((n) => TITRE_ALERTE[n]), ...libelles.map((n) => MESSAGE_ALERTE[n])]),
    // Rendez-vous confirmé dans les 36 prochaines heures (rappel « la veille »).
    db.query(
      `INSERT INTO notification (id_user, type, titre, texte, lien, cle)
       SELECT $2, 'rappel',
              'Rendez-vous le ' || to_char(r.date_heure AT TIME ZONE '${FUSEAU}', 'DD/MM à HH24:MI'),
              COALESCE(NULLIF(concat_ws(' · ', r.motif, c.lieu), ''), 'Pensez à votre rendez-vous.'),
              '/patient/rendez-vous', 'rdv-' || r.id_rdv || '-rappel'
       FROM rendez_vous r LEFT JOIN creneau c ON c.id_creneau = r.id_creneau
       WHERE r.id_patient = $1 AND r.statut = 'prevu' AND r.date_heure BETWEEN now() AND now() + interval '36 hours'
       ON CONFLICT (cle) DO NOTHING`,
      [idPatient, idUser]),
    // Prises oubliées aujourd'hui (UC15).
    db.query(
      `INSERT INTO notification (id_user, type, titre, texte, lien, cle)
       SELECT $2, 'rappel',
              'Prise de ' || to_char(pm.heure_prevue AT TIME ZONE '${FUSEAU}', 'HH24:MI') || ' non confirmée',
              md.nom || ' : confirmez-la dans « Mon traitement » si vous l''avez prise.',
              '/patient/traitement', 'prise-' || pm.id_prise
       FROM prise_medicament pm JOIN medicament md ON md.id_medicament = pm.id_medicament
       WHERE pm.id_patient = $1 AND pm.date_prise IS NULL
         AND (pm.heure_prevue AT TIME ZONE '${FUSEAU}')::date = $3::date
         AND pm.heure_prevue < now() - interval '${RETARD_PRISE_MIN} minutes'
       ON CONFLICT (cle) DO NOTHING`,
      [idPatient, idUser, jour]),
  ]);

  // Saisie du jour manquante, en fin de journée.
  if (heureParis >= HEURE_RAPPEL_SAISIE) {
    const { rows } = await db.query(
      `SELECT EXISTS (SELECT 1 FROM mesure WHERE id_patient = $1 AND (date_mesure AT TIME ZONE '${FUSEAU}')::date = $2::date)
           OR EXISTS (SELECT 1 FROM symptome WHERE id_patient = $1 AND date_apparition = $2::date) AS fait`,
      [idPatient, jour]);
    if (!rows[0].fait) {
      await notifier(idUser, {
        titre: 'Pensez à votre saisie du jour', texte: 'Poids, tension, température et symptômes : 2 minutes suffisent.',
        lien: '/patient/saisie', cle: `saisie-${idPatient}-${jour}`,
      });
    }
  }
}

const versNotification = (r) => ({
  id: r.id_notification, type: r.type, titre: r.titre, texte: r.texte,
  date: r.date_creation, lu: r.date_lecture !== null, lien: r.lien,
});

// P12 — GET /notifications?nonLues=true
router.get('/notifications', async (req, res, next) => {
  try {
    const idUser = Number(req.utilisateur.sub);
    await genererRappels(req.idPatient, idUser);
    const { rows } = await db.query(
      `SELECT * FROM notification WHERE id_user = $1 ${req.query.nonLues === 'true' ? 'AND date_lecture IS NULL' : ''}
       ORDER BY date_creation DESC, id_notification DESC LIMIT 100`, [idUser]);
    return res.json(rows.map(versNotification));
  } catch (err) {
    return next(err);
  }
});

// P14 — POST /notifications/tout-lire (déclarée avant /:id pour ne pas être prise pour un identifiant)
router.post('/notifications/tout-lire', async (req, res, next) => {
  try {
    const r = await db.query(
      'UPDATE notification SET date_lecture = now() WHERE id_user = $1 AND date_lecture IS NULL', [Number(req.utilisateur.sub)]);
    return res.json({ marquees: r.rowCount });
  } catch (err) {
    return next(err);
  }
});

// P13 — POST /notifications/:id/lue
router.post('/notifications/:id/lue', async (req, res, next) => {
  if (!/^\d{1,9}$/.test(req.params.id)) return res.status(404).json({ error: 'Notification introuvable.' });
  try {
    const { rows } = await db.query(
      `UPDATE notification SET date_lecture = COALESCE(date_lecture, now())
       WHERE id_notification = $1 AND id_user = $2 RETURNING id_notification`,
      [Number(req.params.id), Number(req.utilisateur.sub)]);
    if (!rows[0]) return res.status(404).json({ error: 'Notification introuvable.' });
    return res.json({ id: rows[0].id_notification, lu: true });
  } catch (err) {
    return next(err);
  }
});

// Bouton urgence : le front affiche le 15 et compose le numéro ; l'API garde seulement une trace.
router.post('/urgence', async (req, res, next) => {
  try {
    await journaliser(req, Number(req.utilisateur.sub), 'appel_urgence', 'succes');
    return res.status(204).end();
  } catch (err) {
    return next(err);
  }
});

module.exports = { router, notifier, genererRappels, MESSAGE_ALERTE };
