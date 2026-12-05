// Espace administrateur : comptes utilisateurs (UC45).
const express = require('express');
const db = require('./db');
const { exigerConnexion, exigerRole, journaliser } = require('./auth');
const { lireNouveauCompte, creerCompteInvite, renouvelerInvitation } = require('./invitations');
const { creerLienReinitialisation } = require('./motdepasse');
const { texte, emailValide } = require('./validation');

const router = express.Router();
router.use(exigerConnexion, exigerRole('admin'));

// L'administrateur correspondant au compte connecté.
router.use(async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT id_admin FROM administrateur WHERE id_user = $1', [Number(req.utilisateur.sub)]);
    if (!rows[0]) return res.status(403).json({ error: 'Profil administrateur introuvable.' });
    req.idAdmin = rows[0].id_admin;
    return next();
  } catch (err) {
    return next(err);
  }
});

// Journal des accès et tableau de bord (A5, A6).
router.use(require('./journaux'));
// Contenus éducatifs (C6).
router.use(require('./contenus'));

const ROLE_FRONT = { patient: 'patient', medecin: 'soignant', admin: 'admin' };

// GET /api/admin/utilisateurs -> [{ id, nom, prenom, email, role, service, statut, derniereConnexion }]
// statut : actif | invite (lien pas encore utilisé) | suspendu | inactif
router.get('/utilisateurs', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id_user, u.email, u.role, u.statut_compte, u.date_creation,
              COALESCE(m.nom, p.nom, 'Administrateur') AS nom, COALESCE(m.prenom, p.prenom, '') AS prenom,
              m.specialite,
              EXISTS (SELECT 1 FROM invitation i WHERE i.id_user_active = u.id_user AND i.statut = 'envoyee') AS invite,
              (SELECT max(date_heure) FROM journal_acces j
                WHERE j.id_user = u.id_user AND j.type_action = 'connexion' AND j.statut = 'succes') AS derniere
       FROM utilisateur u
       LEFT JOIN medecin m ON m.id_user = u.id_user
       LEFT JOIN patient p ON p.id_user = u.id_user
       ORDER BY u.date_creation DESC, u.id_user DESC`
    );
    res.json(rows.map((r) => ({
      id: r.id_user,
      nom: r.nom,
      prenom: r.prenom,
      email: r.email,
      role: ROLE_FRONT[r.role],
      service: r.specialite,
      statut: r.statut_compte === 'inactif' && r.invite ? 'invite' : r.statut_compte,
      creation: r.date_creation,
      derniereConnexion: r.derniere,
    })));
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/medecins -> liste pour rattacher un patient à son médecin
router.get('/medecins', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT m.id_medecin AS id, m.nom, m.prenom, m.specialite
       FROM medecin m JOIN utilisateur u ON u.id_user = m.id_user
       WHERE u.statut_compte IN ('actif', 'inactif')
       ORDER BY m.nom, m.prenom`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/utilisateurs { role: "medecin"|"patient", prenom, nom, email, telephone?,
//                               rpps?, specialite? (médecin), dateNaissance?, idMedecin (patient) }
// -> crée le compte inactif et envoie le lien d'activation par e-mail.
// GET /api/admin/patients -> [{ id, nom, prenom, nbMedecins }] : choix des patients d'un médecin (option A).
router.get('/patients', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT p.id_patient AS id, p.nom, p.prenom, count(s.id_medecin)::int AS "nbMedecins"
       FROM patient p LEFT JOIN suivre s ON s.id_patient = p.id_patient
       GROUP BY p.id_patient ORDER BY p.nom, p.prenom, p.id_patient`);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const MAX_MEDECINS = 5; // un patient est suivi par 1 à 5 médecins

// Liste d'identifiants de patients envoyée par le front : [] accepté, doublons et valeurs invalides refusés.
function lirePatientIds(v) {
  if (!Array.isArray(v) || v.length > 2000) return null;
  const ids = v.map((x) => (/^\d{1,9}$/.test(String(x)) ? Number(x) : null));
  return ids.includes(null) || new Set(ids).size !== ids.length ? null : ids;
}

// Remplace la liste des patients suivis par un médecin, dans la transaction de client.
// Refuse si un patient retiré n'aurait plus de médecin, ou si un patient ajouté en a déjà 5.
// Renvoie null (succès) ou un message d'erreur.
async function appliquerPatients(client, idMedecin, ids) {
  const existants = await client.query('SELECT id_patient FROM patient WHERE id_patient = ANY($1::int[])', [ids]);
  if (existants.rowCount !== ids.length) return 'Patient introuvable.';
  const { rows: seuls } = await client.query(
    `SELECT p.prenom, p.nom FROM suivre s JOIN patient p ON p.id_patient = s.id_patient
     WHERE s.id_medecin = $1 AND NOT (s.id_patient = ANY($2::int[]))
       AND NOT EXISTS (SELECT 1 FROM suivre s2 WHERE s2.id_patient = s.id_patient AND s2.id_medecin <> $1)
     LIMIT 3`, [idMedecin, ids]);
  if (seuls.length) {
    return `Impossible de retirer ${seuls.map((x) => `${x.prenom} ${x.nom}`).join(', ')} : ce médecin est son seul médecin.`;
  }
  const { rows: pleins } = await client.query(
    `SELECT p.prenom, p.nom FROM patient p
     WHERE p.id_patient = ANY($2::int[])
       AND NOT EXISTS (SELECT 1 FROM suivre s WHERE s.id_patient = p.id_patient AND s.id_medecin = $1)
       AND (SELECT count(*) FROM suivre s WHERE s.id_patient = p.id_patient) >= ${MAX_MEDECINS}
     LIMIT 3`, [idMedecin, ids]);
  if (pleins.length) {
    return `${pleins.map((x) => `${x.prenom} ${x.nom}`).join(', ')} : déjà suivi(e) par ${MAX_MEDECINS} médecins.`;
  }
  await client.query('DELETE FROM suivre WHERE id_medecin = $1 AND NOT (id_patient = ANY($2::int[]))', [idMedecin, ids]);
  await client.query(
    'INSERT INTO suivre (id_patient, id_medecin) SELECT unnest($2::int[]), $1 ON CONFLICT DO NOTHING', [idMedecin, ids]);
  return null;
}

router.post('/utilisateurs', async (req, res, next) => {
  try {
    const body = { ...req.body, role: req.body?.role === 'soignant' ? 'medecin' : req.body?.role };
    const { erreur, donnees } = lireNouveauCompte(body);
    if (erreur) return res.status(400).json({ error: erreur });
    let patientIds = [];
    if (donnees.role === 'medecin' && req.body?.patientIds !== undefined) {
      patientIds = lirePatientIds(req.body.patientIds);
      if (!patientIds) return res.status(400).json({ error: 'Liste de patients invalide.' });
    }
    const r = await creerCompteInvite(req, donnees, { idAdmin: req.idAdmin });
    if (r.status === 201 && patientIds.length) {
      // Le compte existe : on rattache ses patients (une erreur ici n'annule pas la création, elle est signalée).
      const client = await db.pool.connect();
      try {
        await client.query('BEGIN');
        const { rows: [m] } = await client.query('SELECT id_medecin FROM medecin WHERE id_user = $1', [r.body.id]);
        const erreur = await appliquerPatients(client, m.id_medecin, patientIds);
        await client.query(erreur ? 'ROLLBACK' : 'COMMIT');
        r.body.patientsSuivis = erreur ? 0 : patientIds.length;
        if (erreur) r.body.avertissement = `Compte créé, mais patients non rattachés : ${erreur}`;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }
    return res.status(r.status).json(r.body);
  } catch (err) {
    return next(err);
  }
});

// --- Gestion d'un compte (AD4 à AD9) -------------------------------------------------
const idValide = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);

// AD4 — fiche complète d'un compte, ou null s'il n'existe pas.
async function lireCompte(idUser) {
  const { rows } = await db.query(
    `SELECT u.id_user, u.email, u.role, u.statut_compte, u.date_creation,
            m.id_medecin, m.nom AS m_nom, m.prenom AS m_prenom, m.numero_rpps, m.specialite,
            p.id_patient, p.nom AS p_nom, p.prenom AS p_prenom, p.telephone,
            to_char(p.date_naissance, 'YYYY-MM-DD') AS date_naissance,
            i.statut AS inv_statut, i.date_envoi AS inv_envoi, i.date_expiration AS inv_expiration,
            (SELECT max(date_heure) FROM journal_acces j
              WHERE j.id_user = u.id_user AND j.type_action = 'connexion' AND j.statut = 'succes') AS derniere
     FROM utilisateur u
     LEFT JOIN medecin m ON m.id_user = u.id_user
     LEFT JOIN patient p ON p.id_user = u.id_user
     LEFT JOIN invitation i ON i.id_user_active = u.id_user
     WHERE u.id_user = $1`, [idUser]);
  const r = rows[0];
  if (!r) return null;
  const compte = {
    id: r.id_user,
    role: ROLE_FRONT[r.role],
    nom: r.m_nom || r.p_nom || 'Administrateur',
    prenom: r.m_prenom || r.p_prenom || '',
    email: r.email,
    telephone: r.telephone || null,
    statut: r.statut_compte === 'inactif' && r.inv_statut === 'envoyee' ? 'invite' : r.statut_compte,
    creation: r.date_creation,
    derniereConnexion: r.derniere,
    invitation: r.inv_statut ? { statut: r.inv_statut, envoi: r.inv_envoi, expiration: r.inv_expiration } : null,
    patient: null,
    soignant: null,
  };
  if (r.id_patient) {
    const med = await db.query(
      `SELECT m.id_medecin AS id, m.nom, m.prenom FROM suivre s JOIN medecin m ON m.id_medecin = s.id_medecin
       WHERE s.id_patient = $1 ORDER BY m.nom, m.prenom`, [r.id_patient]);
    compte.patient = { dateNaissance: r.date_naissance, medecins: med.rows };
  }
  if (r.id_medecin) {
    const n = await db.query('SELECT count(*)::int AS n FROM suivre WHERE id_medecin = $1', [r.id_medecin]);
    const ids = await db.query('SELECT id_patient FROM suivre WHERE id_medecin = $1 ORDER BY id_patient', [r.id_medecin]);
    compte.soignant = {
      rpps: r.numero_rpps ? r.numero_rpps.trim() : null, specialite: r.specialite, nbPatients: n.rows[0].n,
      patientIds: ids.rows.map((x) => x.id_patient),
    };
  }
  return compte;
}

// Middleware : :id valide et compte existant -> req.compte
async function chargerCompte(req, res, next) {
  try {
    const id = idValide(req.params.id);
    req.compte = id && await lireCompte(id);
    return req.compte ? next() : res.status(404).json({ error: 'Utilisateur introuvable.' });
  } catch (err) {
    return next(err);
  }
}

router.get('/utilisateurs/:id', chargerCompte, (req, res) => res.json(req.compte));

// Vérifie le corps de AD5. Renvoie { erreur, status? } ou { maj } (seulement les champs envoyés).
function lireModification(body, compte) {
  const b = body || {};
  const maj = {};
  const permis = { soignant: ['rpps', 'specialite', 'patientIds'], patient: ['telephone', 'dateNaissance', 'medecinIds'], admin: [] }[compte.role];
  for (const champ of ['rpps', 'specialite', 'telephone', 'dateNaissance', 'medecinIds', 'patientIds']) {
    if (b[champ] !== undefined && !permis.includes(champ)) return { erreur: `Champ non modifiable pour ce rôle : ${champ}.` };
  }
  if (b.role !== undefined) return { erreur: 'Le rôle ne se modifie pas : créez un autre compte.' };
  if (compte.role === 'admin' && (b.prenom !== undefined || b.nom !== undefined)) return { erreur: 'Champ non modifiable pour ce rôle : nom.' };
  for (const champ of ['prenom', 'nom']) {
    if (b[champ] === undefined) continue;
    const v = texte(b[champ], 100);
    if (v.length < 1 || v.length > 100) return { erreur: 'Nom et prénom obligatoires.' };
    maj[champ] = v;
  }
  if (b.email !== undefined) {
    const email = texte(b.email, 255).toLowerCase();
    if (!emailValide(email)) return { erreur: 'Adresse e-mail invalide.' };
    if (email !== compte.email && !['invite', 'inactif'].includes(compte.statut)) {
      return { status: 409, erreur: "L'e-mail d'un compte activé ne peut pas être modifié." };
    }
    maj.email = email;
  }
  if (b.telephone !== undefined) {
    const t = b.telephone === null ? '' : texte(b.telephone, 20);
    if (t.length > 20) return { erreur: 'Numéro de téléphone trop long.' };
    maj.telephone = t || null;
  }
  if (b.rpps !== undefined) {
    const r = b.rpps === null ? '' : texte(b.rpps, 11);
    if (r && !/^\d{11}$/.test(r)) return { erreur: 'Le numéro RPPS doit contenir 11 chiffres.' };
    maj.rpps = r || null;
  }
  if (b.specialite !== undefined) maj.specialite = (b.specialite === null ? '' : texte(b.specialite, 100)) || null;
  if (b.dateNaissance !== undefined) {
    const d = b.dateNaissance === null ? '' : texte(b.dateNaissance, 10);
    if (d) {
      const n = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`) : null;
      if (!n || Number.isNaN(n.getTime()) || n.toISOString().slice(0, 10) !== d || n < new Date('1900-01-02') || n > new Date()) {
        return { erreur: 'Date de naissance invalide.' };
      }
    }
    maj.dateNaissance = d || null;
  }
  if (b.patientIds !== undefined) {
    maj.patientIds = lirePatientIds(b.patientIds);
    if (!maj.patientIds) return { erreur: 'Liste de patients invalide.' };
  }
  if (b.medecinIds !== undefined) {
    const ids = Array.isArray(b.medecinIds) ? b.medecinIds.map(idValide) : [];
    if (!ids.length || ids.length > 5 || ids.includes(null) || new Set(ids).size !== ids.length) {
      return { erreur: 'Choisissez de 1 à 5 médecins pour ce patient.' };
    }
    maj.medecinIds = ids;
  }
  return { maj };
}

// AD5 — PUT /api/admin/utilisateurs/:id
router.put('/utilisateurs/:id', chargerCompte, async (req, res, next) => {
  const c = req.compte;
  const { erreur, status, maj } = lireModification(req.body, c);
  if (erreur) return res.status(status || 400).json({ error: erreur });
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    if (maj.email !== undefined) {
      const deja = await client.query('SELECT 1 FROM utilisateur WHERE lower(email) = $1 AND id_user <> $2', [maj.email, c.id]);
      if (deja.rowCount) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
      }
      await client.query('UPDATE utilisateur SET email = $1 WHERE id_user = $2', [maj.email, c.id]);
      await client.query('UPDATE invitation SET email_destinataire = $1 WHERE id_user_active = $2', [maj.email, c.id]);
    }
    // COALESCE garde l'ancienne valeur quand le champ n'est pas envoyé (paramètre null + drapeau).
    if (c.role === 'soignant') {
      await client.query(
        `UPDATE medecin SET nom = COALESCE($1, nom), prenom = COALESCE($2, prenom),
                numero_rpps = CASE WHEN $3 THEN $4 ELSE numero_rpps END,
                specialite = CASE WHEN $5 THEN $6 ELSE specialite END
         WHERE id_user = $7`,
        [maj.nom ?? null, maj.prenom ?? null, 'rpps' in maj, maj.rpps ?? null, 'specialite' in maj, maj.specialite ?? null, c.id]);
      if (maj.patientIds) {
        const { rows: [m] } = await client.query('SELECT id_medecin FROM medecin WHERE id_user = $1', [c.id]);
        const erreur = await appliquerPatients(client, m.id_medecin, maj.patientIds);
        if (erreur) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: erreur });
        }
      }
    }
    if (c.role === 'patient') {
      const { rows: [p] } = await client.query(
        `UPDATE patient SET nom = COALESCE($1, nom), prenom = COALESCE($2, prenom),
                telephone = CASE WHEN $3 THEN $4 ELSE telephone END,
                date_naissance = CASE WHEN $5 THEN $6::date ELSE date_naissance END
         WHERE id_user = $7 RETURNING id_patient`,
        [maj.nom ?? null, maj.prenom ?? null, 'telephone' in maj, maj.telephone ?? null,
          'dateNaissance' in maj, maj.dateNaissance ?? null, c.id]);
      if (maj.medecinIds) {
        const existants = await client.query('SELECT id_medecin FROM medecin WHERE id_medecin = ANY($1)', [maj.medecinIds]);
        if (existants.rowCount !== maj.medecinIds.length) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Médecin introuvable.' });
        }
        await client.query('DELETE FROM suivre WHERE id_patient = $1 AND NOT (id_medecin = ANY($2))', [p.id_patient, maj.medecinIds]);
        await client.query(
          `INSERT INTO suivre (id_patient, id_medecin) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
          [p.id_patient, maj.medecinIds]);
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return res.status(409).json({ error: 'E-mail ou RPPS déjà utilisé.' });
    return next(err);
  } finally {
    client.release();
  }
  await journaliser(req, Number(req.utilisateur.sub), 'modification_compte', 'succes');
  try {
    return res.json(await lireCompte(c.id));
  } catch (err) {
    return next(err);
  }
});

// AD6 — POST /api/admin/utilisateurs/:id/suspendre { motif? }
router.post('/utilisateurs/:id/suspendre', chargerCompte, async (req, res, next) => {
  const c = req.compte;
  if (c.id === Number(req.utilisateur.sub)) return res.status(409).json({ error: 'Vous ne pouvez pas suspendre votre propre compte.' });
  if (c.statut === 'suspendu') return res.status(409).json({ error: 'Ce compte est déjà suspendu.' });
  try {
    await db.query(`UPDATE utilisateur SET statut_compte = 'suspendu' WHERE id_user = $1`, [c.id]);
    await db.query(`UPDATE invitation SET statut = 'revoquee' WHERE id_user_active = $1 AND statut = 'envoyee'`, [c.id]);
    await journaliser(req, Number(req.utilisateur.sub), 'suspension_compte', 'succes');
    return res.json({ id: c.id, statut: 'suspendu' });
  } catch (err) {
    return next(err);
  }
});

// AD7 — POST /api/admin/utilisateurs/:id/reactiver
router.post('/utilisateurs/:id/reactiver', chargerCompte, async (req, res, next) => {
  const c = req.compte;
  if (c.statut !== 'suspendu') return res.status(409).json({ error: "Ce compte n'est pas suspendu." });
  try {
    // Jamais activé (invitation jamais acceptée) : il redevient inactif, l'admin renverra un lien (AD8).
    const statut = c.invitation && c.invitation.statut !== 'acceptee' ? 'inactif' : 'actif';
    await db.query('UPDATE utilisateur SET statut_compte = $1 WHERE id_user = $2', [statut, c.id]);
    await journaliser(req, Number(req.utilisateur.sub), 'reactivation_compte', 'succes');
    return res.json({ id: c.id, statut });
  } catch (err) {
    return next(err);
  }
});

// AD8 — POST /api/admin/utilisateurs/:id/renvoyer-invitation
router.post('/utilisateurs/:id/renvoyer-invitation', chargerCompte, async (req, res, next) => {
  try {
    const r = await renouvelerInvitation(req, req.compte.id, { idAdmin: req.idAdmin });
    return res.status(r.status).json(r.body);
  } catch (err) {
    return next(err);
  }
});

// AD9 — POST /api/admin/utilisateurs/:id/reinitialiser-mot-de-passe
// L'admin ne voit ni ne choisit le mot de passe : la personne reçoit un lien (même parcours qu'AU6).
router.post('/utilisateurs/:id/reinitialiser-mot-de-passe', chargerCompte, async (req, res, next) => {
  const c = req.compte;
  if (c.statut !== 'actif') return res.status(409).json({ error: "Ce compte n'est pas actif." });
  try {
    const emailEnvoye = await creerLienReinitialisation(req, c.id, c.email);
    await journaliser(req, Number(req.utilisateur.sub), 'reinitialisation_mdp_admin', 'succes');
    return res.json({ id: c.id, emailEnvoye });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
