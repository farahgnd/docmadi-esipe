// Outils communs aux tests de l'API.
// Les tests tournent UNIQUEMENT sur une base locale (docker compose / CI) : voir verifierBaseLocale().
// Chaque fichier de test crée ses propres comptes fictifs (e-mails @test.local) puis les supprime.
process.env.JWT_SECRET ||= 'secret-de-test-uniquement-0123456789-abcdefghij';
process.env.PGSSL ||= 'off';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/index');
const db = require('../src/db');

function verifierBaseLocale() {
  if (!['127.0.0.1', 'localhost'].includes(process.env.PGHOST)) {
    throw new Error('Tests refusés : PGHOST doit être une base locale (127.0.0.1).');
  }
}

// Jeton de session comme celui délivré par POST /api/auth/login.
const jeton = (idUser, role) =>
  jwt.sign({ sub: String(idUser), role }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '15m' });

const suffixe = () => crypto.randomBytes(4).toString('hex');
const rpps = () => String(crypto.randomInt(10 ** 10, 10 ** 11 - 1)).padStart(11, '0');

async function creerUtilisateur(role, extra = {}) {
  const s = suffixe();
  const { rows } = await db.query(
    `INSERT INTO utilisateur (username, email, password_hash, role, statut_compte)
     VALUES ($1, $2, $3, $4, $5) RETURNING id_user`,
    [`test.${role}.${s}`, `test.${role}.${s}@test.local`, extra.hash || 'x', role, extra.statut || 'actif']
  );
  return { idUser: rows[0].id_user, email: `test.${role}.${s}@test.local` };
}

// Crée un médecin, un patient qu'il suit, un patient d'un autre médecin et un admin.
async function creerJeuDeTest() {
  verifierBaseLocale();
  const m = await creerUtilisateur('medecin');
  const { rows: [med] } = await db.query(
    `INSERT INTO medecin (id_user, nom, prenom, numero_rpps, specialite)
     VALUES ($1, 'Testeur', 'Medecin', $2, 'nephrologie') RETURNING id_medecin`, [m.idUser, rpps()]);
  const m2 = await creerUtilisateur('medecin');
  const { rows: [med2] } = await db.query(
    `INSERT INTO medecin (id_user, nom, prenom, numero_rpps) VALUES ($1, 'Autre', 'Medecin', $2) RETURNING id_medecin`,
    [m2.idUser, rpps()]);

  const creerPatient = async (idMedecin) => {
    const u = await creerUtilisateur('patient');
    const { rows: [p] } = await db.query(
      `INSERT INTO patient (id_user, nom, prenom, date_naissance) VALUES ($1, 'Testeur', 'Patient', '1980-01-01')
       RETURNING id_patient`, [u.idUser]);
    await db.query('INSERT INTO suivre (id_patient, id_medecin) VALUES ($1, $2)', [p.id_patient, idMedecin]);
    return { ...u, idPatient: p.id_patient };
  };
  const patient = await creerPatient(med.id_medecin);
  const autrePatient = await creerPatient(med2.id_medecin);

  const a = await creerUtilisateur('admin');
  await db.query('INSERT INTO administrateur (id_user) VALUES ($1)', [a.idUser]);

  return {
    medecin: { ...m, idMedecin: med.id_medecin, jeton: jeton(m.idUser, 'soignant') },
    autreMedecin: { ...m2, idMedecin: med2.id_medecin, jeton: jeton(m2.idUser, 'soignant') },
    patient: { ...patient, jeton: jeton(patient.idUser, 'patient') },
    autrePatient: { ...autrePatient, jeton: jeton(autrePatient.idUser, 'patient') },
    admin: { ...a, jeton: jeton(a.idUser, 'admin') },
  };
}

// Supprime tout ce que les tests ont créé (comptes @test.local et données liées).
async function nettoyer() {
  verifierBaseLocale();
  const ids = `(SELECT id_user FROM utilisateur WHERE email LIKE '%@test.local')`;
  const pats = `(SELECT id_patient FROM patient WHERE id_user IN ${ids})`;
  const meds = `(SELECT id_medecin FROM medecin WHERE id_user IN ${ids})`;
  const requetes = [
    `DELETE FROM prise_medicament WHERE id_patient IN ${pats}`,
    `DELETE FROM prescription WHERE id_patient IN ${pats} OR id_medecin IN ${meds}`,
    `DELETE FROM medicament WHERE nom LIKE 'Test %'`,
    `DELETE FROM rendez_vous WHERE id_patient IN ${pats} OR id_medecin IN ${meds}`,
    `DELETE FROM creneau WHERE id_medecin IN ${meds}`,
    `DELETE FROM alerte WHERE id_patient IN ${pats} OR id_medecin_traitant IN ${meds}`,
    `DELETE FROM mesure WHERE id_patient IN ${pats}`,
    `DELETE FROM symptome WHERE id_patient IN ${pats}`,
    `DELETE FROM suivre WHERE id_patient IN ${pats} OR id_medecin IN ${meds}`,
    `DELETE FROM dossier_medical WHERE id_patient IN ${pats}`,
    `DELETE FROM invitation WHERE id_medecin IN ${meds} OR id_admin IN (SELECT id_admin FROM administrateur WHERE id_user IN ${ids})`,
    `DELETE FROM message WHERE id_expediteur IN ${ids} OR id_destinataire IN ${ids}`,
    `DELETE FROM quiz_resultat WHERE id_patient IN ${pats}`,
    `DELETE FROM diffuser WHERE id_patient IN ${pats}`,
    `DELETE FROM contenu_educatif WHERE id_medecin IN ${meds}
       OR id_admin IN (SELECT id_admin FROM administrateur WHERE id_user IN ${ids})`,
    `DELETE FROM journal_acces WHERE id_user IN ${ids}`,
    // Événements anonymes laissés par les tests (identifiant inconnu) : adresses de documentation et boucle locale.
    `DELETE FROM journal_acces WHERE id_user IS NULL
       AND (adresse_ip <<= '203.0.113.0/24' OR adresse_ip <<= '127.0.0.0/8' OR adresse_ip <<= '::ffff:127.0.0.0/104' OR adresse_ip = '::1')`,
    `DELETE FROM patient WHERE id_user IN ${ids}`,
    `DELETE FROM medecin WHERE id_user IN ${ids}`,
    `DELETE FROM administrateur WHERE id_user IN ${ids}`,
    `DELETE FROM utilisateur WHERE email LIKE '%@test.local'`,
  ];
  for (const q of requetes) {
    // Certaines tables n'existent qu'après une migration : on ignore « table inconnue ».
    await db.query(q).catch((err) => { if (err.code !== '42P01') throw err; });
  }
}

const api = () => request(app);
const fermer = () => db.pool.end();

module.exports = { api, db, jeton, creerUtilisateur, creerJeuDeTest, nettoyer, fermer };
