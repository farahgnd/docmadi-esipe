import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Lock, ShieldCheck, CircleCheck } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { PasswordField } from "../../components/Field.jsx";
import OtpInput from "../../components/OtpInput.jsx";
import { RulesList, passwordRules } from "./Register.jsx";

/**
 * RÉINITIALISATION DU MOT DE PASSE + DOUBLE AUTHENTIFICATION
 * Page ouverte depuis le lien reçu par e-mail / SMS : /reinitialiser/:token
 *  Étape 1 : choisir un nouveau mot de passe
 *            API : POST /api/auth/reset-password { token, password } -> envoie un AUTRE code (e-mail / SMS)
 *  Étape 2 : saisir ce code (double authentification)
 *            API : POST /api/auth/verify-code { token, code }
 *  Étape 3 : confirmation
 */
export default function ResetPassword() {
  const { token } = useParams();
  const [step, setStep] = useState(1);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");

  const valid = passwordRules.every((r) => r.test(password)) && password === confirm;

  if (step === 3) {
    return (
      <AuthLayout title="Mot de passe modifié">
        <div className="success-box">
          <CircleCheck size={56} className="big" />
          <p>Votre mot de passe a bien été réinitialisé.</p>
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
          {/* API : POST /api/auth/resend-code */}
          <button type="button" className="btn-link">Renvoyer le code</button>
          <button type="button" className="btn-link" onClick={() => setStep(1)}>Retour</button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Nouveau mot de passe" subtitle="Choisissez un mot de passe sécurisé.">
      <form onSubmit={(e) => { e.preventDefault(); if (valid) setStep(2); }}>
        <PasswordField label="Nouveau mot de passe" icon={Lock} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <RulesList password={password} />
        <PasswordField label="Confirmer le mot de passe" icon={Lock} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        <button className="btn btn-primary btn-block" disabled={!valid} style={{ opacity: valid ? 1 : 0.5 }}>
          Continuer
        </button>
      </form>
    </AuthLayout>
  );
}
