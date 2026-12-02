import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Lock, Check, X, CircleCheck, ShieldCheck, KeyRound } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { PasswordField } from "../../components/Field.jsx";
import OtpInput from "../../components/OtpInput.jsx";

/**
 * INSCRIPTION = RÉINITIALISATION DU MOT DE PASSE (UC01)
 * Le patient (invité par son soignant) ou le soignant (créé par l'admin) reçoit
 * un lien STRICTEMENT par e-mail ou SMS. Ce lien ouvre cette page : /inscription/:token
 *
 * Le compte existe déjà (créé par le soignant / l'admin) : l'utilisateur voit l'interface
 * « Réinitialiser votre mot de passe ». Définir ce mot de passe = finaliser l'inscription.
 *
 *  Étape 1 : réinitialiser le mot de passe
 *            API : GET  /api/invitations/:token            -> lien valide / expiré (+ nom, rôle)
 *                  POST /api/invitations/:token/password    { password } -> envoie un code (e-mail / SMS)
 *  Étape 2 : saisir le code reçu (double authentification)
 *            API : POST /api/invitations/:token/verify-code { code }
 *  Étape 3 : inscription terminée
 */
export const passwordRules = [
  { label: "12 caractères minimum", test: (p) => p.length >= 12 },
  { label: "Une majuscule", test: (p) => /[A-Z]/.test(p) },
  { label: "Un chiffre", test: (p) => /\d/.test(p) },
  { label: "Un caractère spécial", test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export function RulesList({ password }) {
  return (
    <ul className="rules">
      {passwordRules.map((r) => {
        const ok = r.test(password);
        return (
          <li key={r.label} className={ok ? "ok" : ""}>
            {ok ? <Check size={16} className="icon" /> : <X size={16} className="icon" />}
            {r.label}
          </li>
        );
      })}
    </ul>
  );
}

export default function Register() {
  const { token } = useParams(); // jeton contenu dans le lien reçu par e-mail / SMS
  const [step, setStep] = useState(1);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");

  const valid = passwordRules.every((r) => r.test(password)) && password === confirm;

  if (step === 3) {
    return (
      <AuthLayout title="Inscription terminée">
        <div className="success-box">
          <CircleCheck size={56} className="big" />
          <p>Votre mot de passe est enregistré et votre compte est activé. Vous pouvez maintenant vous connecter.</p>
          <Link to="/connexion" className="btn btn-primary btn-block">Se connecter</Link>
        </div>
      </AuthLayout>
    );
  }

  if (step === 2) {
    return (
      <AuthLayout title="Double authentification" subtitle="Saisissez le code à 6 chiffres que vous venez de recevoir par e-mail ou SMS.">
        <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) setStep(3); }}>
          <OtpInput value={code} onChange={setCode} />
          <button className="btn btn-primary btn-block" disabled={code.length < 6} style={{ opacity: code.length === 6 ? 1 : 0.5 }}>
            <ShieldCheck size={18} /> Vérifier le code
          </button>
        </form>
        <div className="auth-links">
          {/* API : POST /api/invitations/:token/resend-code */}
          <button type="button" className="btn-link">Renvoyer le code</button>
          <button type="button" className="btn-link" onClick={() => setStep(1)}>Retour</button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Réinitialiser votre mot de passe"
      subtitle="Vous avez été invité sur Néfralia. Choisissez votre mot de passe pour activer votre compte."
    >
      {/* DONNÉES : afficher ici le nom de l'utilisateur et le soignant / service qui l'a invité */}
      <form onSubmit={(e) => { e.preventDefault(); if (valid) setStep(2); }}>
        <PasswordField label="Nouveau mot de passe" icon={Lock} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <RulesList password={password} />
        <PasswordField label="Confirmer le mot de passe" icon={Lock} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        {confirm && password !== confirm && <p className="hint">Les mots de passe ne correspondent pas.</p>}
        <button className="btn btn-primary btn-block" disabled={!valid} style={{ opacity: valid ? 1 : 0.5 }}>
          <KeyRound size={18} /> Réinitialiser et activer mon compte
        </button>
      </form>
    </AuthLayout>
  );
}
