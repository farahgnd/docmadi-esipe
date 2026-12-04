import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail, ArrowLeft, Send, TriangleAlert } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { Field } from "../../components/Field.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * MOT DE PASSE OUBLIÉ (UC03)
 * Le lien de réinitialisation est envoyé par e-mail (SMS abandonné pour le MVP).
 * API : POST /api/auth/forgot-password { email } -> toujours la même réponse,
 * que le compte existe ou non. Le lien reçu ouvre /reinitialiser/:token
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/forgot-password", { method: "POST", auth: false, body: { email: email.trim() } });
      setMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (message) {
    return (
      <AuthLayout title="Lien envoyé" showBack={false}>
        <div className="success-box">
          <Send size={56} className="big" />
          <p>{message}</p>
          <p>Pensez à vérifier vos courriers indésirables. Le lien est valable 30 minutes.</p>
          <Link to="/connexion" className="btn btn-secondary btn-block">Retour à la connexion</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Mot de passe oublié" subtitle="Recevez par e-mail un lien pour en choisir un nouveau." showBack={false}>
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <form onSubmit={submit}>
        <Field label="Adresse e-mail" icon={Mail} type="email" placeholder="nom@exemple.fr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn btn-primary btn-block" disabled={loading || !email}>
          {loading ? "Envoi…" : "Envoyer le lien"}
        </button>
      </form>
      <div className="auth-links">
        <Link to="/connexion"><ArrowLeft size={14} className="icon" /> Retour</Link>
      </div>
    </AuthLayout>
  );
}
