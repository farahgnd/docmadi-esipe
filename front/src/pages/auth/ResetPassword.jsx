import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Lock, ShieldCheck, CircleCheck, TriangleAlert } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { PasswordField } from "../../components/Field.jsx";
import OtpInput from "../../components/OtpInput.jsx";
import { RulesList, passwordRules } from "./Register.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * RÉINITIALISATION DU MOT DE PASSE + DOUBLE AUTHENTIFICATION
 * Page ouverte depuis le lien reçu par e-mail : /reinitialiser/:token
 *  Étape 1 : choisir un nouveau mot de passe
 *            API : POST /api/auth/reset-password { token, password } -> envoie un code par e-mail
 *  Étape 2 : saisir ce code     API : POST /api/auth/verify-code { token, code }
 *            renvoyer le code   API : POST /api/auth/resend-code { token }
 *  Étape 3 : confirmation
 */
export default function ResetPassword() {
  const { token } = useParams();
  const [step, setStep] = useState(1);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [lienMort, setLienMort] = useState(false);
  const [loading, setLoading] = useState(false);

  const valid = passwordRules.every((r) => r.test(password)) && password === confirm;

  // Appelle l'API et gère les erreurs communes (404 = lien expiré ou déjà utilisé).
  const appeler = async (path, body, ok) => {
    setError("");
    setInfo("");
    setLoading(true);
    try {
      ok(await apiFetch(path, { method: "POST", auth: false, body: { token, ...body } }));
    } catch (err) {
      if (err.status === 404) setLienMort(true);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const alerte = error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>;

  if (lienMort) {
    return (
      <AuthLayout title="Lien expiré" showBack={false}>
        {alerte}
        <Link to="/mot-de-passe-oublie" className="btn btn-primary btn-block">Demander un nouveau lien</Link>
      </AuthLayout>
    );
  }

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
    const verifier = (e) => {
      e.preventDefault();
      if (code.length === 6) appeler("/api/auth/verify-code", { code }, () => setStep(3));
    };
    return (
      <AuthLayout title="Double authentification" subtitle={`Saisissez le code à 6 chiffres envoyé à ${email || "votre adresse e-mail"}. Il est valable 10 minutes.`}>
        {alerte}
        {info && <div className="notice" role="status">{info}</div>}
        <form onSubmit={verifier}>
          <OtpInput value={code} onChange={setCode} />
          <button className="btn btn-primary btn-block" disabled={loading || code.length < 6} style={{ opacity: code.length === 6 ? 1 : 0.5 }}>
            <ShieldCheck size={18} /> {loading ? "Vérification…" : "Vérifier le code"}
          </button>
        </form>
        <div className="auth-links">
          <button type="button" className="btn-link" disabled={loading}
            onClick={() => appeler("/api/auth/resend-code", {}, (d) => { setCode(""); setInfo(d.message); })}>
            Renvoyer le code
          </button>
          <button type="button" className="btn-link" onClick={() => { setError(""); setStep(1); }}>Retour</button>
        </div>
      </AuthLayout>
    );
  }

  const choisir = (e) => {
    e.preventDefault();
    if (valid) appeler("/api/auth/reset-password", { password }, (d) => { setEmail(d.email); setCode(""); setStep(2); });
  };

  return (
    <AuthLayout title="Nouveau mot de passe" subtitle="Choisissez un mot de passe sécurisé.">
      {alerte}
      <form onSubmit={choisir}>
        <PasswordField label="Nouveau mot de passe" icon={Lock} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <RulesList password={password} />
        <PasswordField label="Confirmer le mot de passe" icon={Lock} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        <button className="btn btn-primary btn-block" disabled={!valid || loading} style={{ opacity: valid ? 1 : 0.5 }}>
          {loading ? "Envoi…" : "Continuer"}
        </button>
      </form>
    </AuthLayout>
  );
}
