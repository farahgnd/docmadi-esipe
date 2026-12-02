import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Mail, Lock, Clock, TriangleAlert, CircleCheck } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { Field, PasswordField } from "../../components/Field.jsx";
import { login, HOME_BY_ROLE } from "../../auth/session.js";
import { apiFetch } from "../../api/client.js";

/**
 * CONNEXION (UC02 patient / UC30 soignant / admin)
 * API : POST /api/auth/login { identifiant, password } -> { token, role, expiresIn, utilisateur }
 * Le rôle (patient | soignant | admin) vient de l'API et décide de l'espace ouvert.
 */
export default function Login() {
  const [id, setId] = useState("");
  const [pwd, setPwd] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        auth: false,
        body: { identifiant: id, password: pwd },
      });
      login(data);
      navigate(HOME_BY_ROLE[data.role], { replace: true });
    } catch (err) {
      setError(err.message);
      setPwd("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Connexion" subtitle="Accédez à votre espace sécurisé.">
      {params.get("active") && !error && (
        <div className="notice"><CircleCheck size={18} className="icon" /> Compte activé. Connectez-vous avec votre nouveau mot de passe.</div>
      )}
      {params.get("expire") && !error && (
        <div className="notice"><Clock size={18} className="icon" /> Session expirée après inactivité. Reconnectez-vous.</div>
      )}
      {error && (
        <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>
      )}
      <form onSubmit={submit}>
        <Field label="Adresse e-mail" icon={Mail} type="email" placeholder="nom@exemple.fr" value={id}
          onChange={(e) => setId(e.target.value)} autoComplete="username" required />
        <PasswordField label="Mot de passe" icon={Lock} value={pwd}
          onChange={(e) => setPwd(e.target.value)} autoComplete="current-password" required />
        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? "Connexion…" : "Se connecter"}
        </button>
      </form>
      <div className="auth-links">
        <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
      </div>
      <p className="hint" style={{ marginTop: 16, textAlign: "center" }}>
        Pas encore de compte ? Il est créé par l'administrateur, qui vous envoie un lien d'activation par e-mail.
      </p>
    </AuthLayout>
  );
}
