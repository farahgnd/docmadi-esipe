import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Lock, Check, X, KeyRound, Mail, TriangleAlert } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { Field, PasswordField } from "../../components/Field.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * ACTIVATION DU COMPTE (UC01)
 * L'administrateur (ou le soignant, pour ses patients) a créé le compte. La personne reçoit
 * un lien par e-mail : /inscription/:token. Elle choisit son mot de passe, puis arrive sur la connexion.
 * API : GET  /api/auth/invitation/:token -> { prenom, nom, email, role }
 *       POST /api/auth/activer            { token, password }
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
  const { token } = useParams();
  const navigate = useNavigate();
  const [compte, setCompte] = useState(null);
  const [lienErreur, setLienErreur] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch(`/api/auth/invitation/${encodeURIComponent(token)}`, { auth: false })
      .then(setCompte)
      .catch((e) => setLienErreur(e.message));
  }, [token]);

  const valid = passwordRules.every((r) => r.test(password)) && password === confirm;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return;
    setError("");
    setLoading(true);
    try {
      await apiFetch("/api/auth/activer", { method: "POST", auth: false, body: { token, password } });
      navigate("/connexion?active=1", { replace: true });
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  if (lienErreur) {
    return (
      <AuthLayout title="Lien non valable">
        <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {lienErreur}</div>
        <Link to="/connexion" className="btn btn-secondary btn-block">Aller à la connexion</Link>
      </AuthLayout>
    );
  }

  if (!compte) {
    return <AuthLayout title="Activation du compte"><p className="muted">Vérification du lien…</p></AuthLayout>;
  }

  return (
    <AuthLayout
      title={`Bonjour ${compte.prenom}`}
      subtitle={`Votre compte ${compte.role} a été créé. Choisissez votre mot de passe pour l'activer.`}
    >
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <form onSubmit={submit}>
        <Field label="Adresse e-mail" icon={Mail} value={compte.email} readOnly />
        <PasswordField label="Mot de passe" icon={Lock} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <RulesList password={password} />
        <PasswordField label="Confirmer le mot de passe" icon={Lock} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        {confirm && password !== confirm && <p className="hint">Les mots de passe ne correspondent pas.</p>}
        <button className="btn btn-primary btn-block" disabled={!valid || loading} style={{ opacity: valid ? 1 : 0.5 }}>
          <KeyRound size={18} /> {loading ? "Activation…" : "Activer mon compte"}
        </button>
      </form>
    </AuthLayout>
  );
}
