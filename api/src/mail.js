// Envoi d'e-mails avec Azure Communication Services.
// Variables : ACS_CONNECTION_STRING (secret) et MAIL_FROM (ex. DoNotReply@xxxx.azurecomm.net).
// Sans ces variables (tests en local), aucun e-mail ne part : la fonction renvoie false.
const { EmailClient } = require('@azure/communication-email');

let client = null;
function lireClient() {
  if (!process.env.ACS_CONNECTION_STRING || !process.env.MAIL_FROM) return null;
  if (!client) client = new EmailClient(process.env.ACS_CONNECTION_STRING);
  return client;
}

const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Renvoie true si Azure a accepté et envoyé l'e-mail.
async function envoyerEmail({ a, sujet, texte, html }) {
  try {
    const c = lireClient();
    if (!c) return false;
    const poller = await c.beginSend({
      senderAddress: process.env.MAIL_FROM,
      content: { subject: sujet, plainText: texte, html },
      recipients: { to: [{ address: a }] },
    });
    const resultat = await poller.pollUntilDone();
    return resultat.status === 'Succeeded';
  } catch (err) {
    console.error('Envoi e-mail :', err.message); // jamais le contenu ni le lien dans les journaux
    return false;
  }
}

// E-mail d'activation de compte (lien valable 7 jours, une seule fois).
function envoyerInvitation({ email, prenom, role, lien }) {
  const quoi = role === 'medecin' ? 'soignant' : 'patient';
  const texte = [
    `Bonjour ${prenom},`,
    '',
    `Un compte ${quoi} a été créé pour vous sur Docmadi, la plateforme de suivi des patients greffés du rein.`,
    'Pour l\'activer, ouvrez ce lien et choisissez votre mot de passe (valable 7 jours, une seule fois) :',
    lien,
    '',
    'Si vous n\'êtes pas concerné(e), ignorez simplement ce message.',
    '',
    'Projet étudiant ESIPE : toutes les données sont fictives.',
  ].join('\n');
  const html = `<p>Bonjour ${echapper(prenom)},</p>
<p>Un compte ${quoi} a été créé pour vous sur <b>Docmadi</b>, la plateforme de suivi des patients greffés du rein.</p>
<p><a href="${echapper(lien)}" style="display:inline-block;padding:12px 20px;background:#14213d;color:#ffffff;text-decoration:none;border-radius:8px">Activer mon compte</a></p>
<p>Le lien est valable 7 jours et ne sert qu'une fois. Si vous n'êtes pas concerné(e), ignorez ce message.</p>
<p style="color:#666;font-size:12px">Projet étudiant ESIPE : toutes les données sont fictives.</p>`;
  return envoyerEmail({ a: email, sujet: 'Activez votre compte Docmadi', texte, html });
}

const PIED = 'Projet étudiant ESIPE : toutes les données sont fictives.';

// Lien de réinitialisation du mot de passe (AU6, valable 30 min, une seule fois).
function envoyerLienReinitialisation({ email, lien }) {
  const texte = [
    'Bonjour,',
    '',
    'Vous avez demandé à changer votre mot de passe Docmadi. Ouvrez ce lien (valable 30 minutes, une seule fois) :',
    lien,
    '',
    "Si vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.",
    '',
    PIED,
  ].join('\n');
  const html = `<p>Bonjour,</p>
<p>Vous avez demandé à changer votre mot de passe <b>Docmadi</b>.</p>
<p><a href="${echapper(lien)}" style="display:inline-block;padding:12px 20px;background:#14213d;color:#ffffff;text-decoration:none;border-radius:8px">Choisir un nouveau mot de passe</a></p>
<p>Le lien est valable 30 minutes et ne sert qu'une fois. Si vous n'avez rien demandé, ignorez ce message.</p>
<p style="color:#666;font-size:12px">${PIED}</p>`;
  return envoyerEmail({ a: email, sujet: 'Réinitialisation de votre mot de passe Docmadi', texte, html });
}

// Code de vérification à 6 chiffres (AU7/AU9, valable 10 min).
function envoyerCode({ email, code }) {
  const texte = [
    `Votre code de vérification Docmadi : ${code}`,
    '',
    'Il est valable 10 minutes. Ne le communiquez à personne.',
    '',
    PIED,
  ].join('\n');
  const html = `<p>Votre code de vérification <b>Docmadi</b> :</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:bold">${echapper(code)}</p>
<p>Il est valable 10 minutes. Ne le communiquez à personne.</p>
<p style="color:#666;font-size:12px">${PIED}</p>`;
  return envoyerEmail({ a: email, sujet: `Votre code Docmadi : ${code}`, texte, html });
}

// E-mail du code de connexion (double authentification).
function envoyerCodeConnexion({ email, code, minutes }) {
  const texte = [
    'Bonjour,',
    '',
    `Votre code de connexion Docmadi : ${code}`,
    '',
    `Il est valable ${minutes} minutes et ne sert qu'une seule fois.`,
    "Si vous n'êtes pas à l'origine de cette connexion, ignorez ce message et changez votre mot de passe.",
    '',
    'Projet étudiant ESIPE : toutes les données sont fictives.',
  ].join('\n');
  const html = `<p>Bonjour,</p>
<p>Votre code de connexion <b>Docmadi</b> :</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#14213d">${echapper(code)}</p>
<p>Il est valable ${minutes} minutes et ne sert qu'une seule fois.</p>
<p>Si vous n'êtes pas à l'origine de cette connexion, ignorez ce message et changez votre mot de passe.</p>
<p style="color:#666;font-size:12px">Projet étudiant ESIPE : toutes les données sont fictives.</p>`;
  return envoyerEmail({ a: email, sujet: 'Votre code de connexion Docmadi', texte, html });
}

module.exports = { envoyerEmail, envoyerInvitation, envoyerLienReinitialisation, envoyerCode, envoyerCodeConnexion };
