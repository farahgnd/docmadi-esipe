// Profil du patient (UC04) : contrat P18 et P19. Monté dans le routeur patient (req.idPatient connu).
// Le patient ne modifie que ses coordonnées : l'identité est gérée par l'admin, la greffe par les soignants.
const express = require('express');
const db = require('./db');
const { journaliser } = require('./auth');

const router = express.Router();

const MODIFIABLES = ['telephone', 'contactConfiance'];
const TELEPHONE = /^\+?[\d ]{6,20}$/;

async function lireProfil(idPatient) {
  const [p, greffe, soignants] = await Promise.all([
    db.query(
      `SELECT p.nom, p.prenom, to_char(p.date_naissance, 'YYYY-MM-DD') AS date_naissance, p.telephone,
              p.contact_confiance_nom, p.contact_confiance_telephone, u.email,
              d.statut_parcours, d.centre_hospitalier
       FROM patient p JOIN utilisateur u ON u.id_user = p.id_user
       LEFT JOIN dossier_medical d ON d.id_patient = p.id_patient
       WHERE p.id_patient = $1`, [idPatient]),
    db.query(
      `SELECT to_char(date_greffe, 'YYYY-MM-DD') AS date_greffe, etablissement FROM greffe
       WHERE id_patient = $1 ORDER BY date_greffe DESC LIMIT 1`, [idPatient]),
    db.query(
      `SELECT m.id_medecin, m.prenom, m.nom, m.specialite FROM suivre s JOIN medecin m ON m.id_medecin = s.id_medecin
       WHERE s.id_patient = $1 ORDER BY m.nom, m.prenom`, [idPatient]),
  ]);
  const r = p.rows[0];
  const g = greffe.rows[0];
  return {
    identite: { nom: r.nom, prenom: r.prenom, dateNaissance: r.date_naissance, email: r.email, telephone: r.telephone },
    greffe: g ? { organe: 'rein', dateGreffe: g.date_greffe, centre: g.etablissement || r.centre_hospitalier || null } : null,
    statutParcours: r.statut_parcours || null,
    contactConfiance: r.contact_confiance_nom
      ? { nom: r.contact_confiance_nom, telephone: r.contact_confiance_telephone }
      : null,
    soignants: soignants.rows.map((m) => ({ id: m.id_medecin, nom: `Dr ${m.prenom} ${m.nom}`, specialite: m.specialite || null })),
  };
}

// Téléphone : null/'' = effacer, sinon chiffres, espaces et + (6 à 20 caractères). undefined = invalide.
function lireTelephone(v) {
  if (v === null || v === '') return null;
  if (typeof v !== 'string') return undefined;
  const t = v.trim().replace(/\s+/g, ' ');
  return TELEPHONE.test(t) ? t : undefined;
}

// GET /profil (P18)
router.get('/profil', async (req, res, next) => {
  try {
    return res.json(await lireProfil(req.idPatient));
  } catch (err) {
    return next(err);
  }
});

// PUT /profil { telephone?, contactConfiance? } (P19). Champs absents = inchangés.
router.put('/profil', async (req, res, next) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const interdit = Object.keys(body).find((k) => !MODIFIABLES.includes(k));
  if (interdit) return res.status(400).json({ error: `Champ non modifiable : ${interdit}.` });

  const sets = [];
  const params = [req.idPatient];
  const ajouter = (colonne, valeur) => { params.push(valeur); sets.push(`${colonne} = $${params.length}`); };

  if ('telephone' in body) {
    const t = lireTelephone(body.telephone);
    if (t === undefined) return res.status(400).json({ error: 'Numéro de téléphone invalide.' });
    ajouter('telephone', t);
  }
  if ('contactConfiance' in body) {
    const c = body.contactConfiance;
    if (c === null) {
      ajouter('contact_confiance_nom', null);
      ajouter('contact_confiance_telephone', null);
    } else {
      const nom = typeof c?.nom === 'string' ? c.nom.trim() : '';
      if (!nom || nom.length > 150) return res.status(400).json({ error: 'Nom de la personne de confiance : 1 à 150 caractères.' });
      const t = lireTelephone(c.telephone);
      if (t === undefined || t === null) return res.status(400).json({ error: 'Numéro de téléphone invalide.' });
      ajouter('contact_confiance_nom', nom);
      ajouter('contact_confiance_telephone', t);
    }
  }

  try {
    if (sets.length) {
      await db.query(`UPDATE patient SET ${sets.join(', ')} WHERE id_patient = $1`, params);
      await journaliser(req, Number(req.utilisateur.sub), 'modification_profil', 'succes');
    }
    return res.json(await lireProfil(req.idPatient));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
