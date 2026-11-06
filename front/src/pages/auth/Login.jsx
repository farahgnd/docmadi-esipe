import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Mail, Lock, Stethoscope, User, ShieldCheck, Clock } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { Field, PasswordField } from "../../components/Field.jsx";
import { login, HOME_BY_ROLE } from "../../auth/session.js";

/**
 * CONNEXION (UC02 patient / UC30 soignant / admin)
 * API : POST /api/auth/login { identifiant, password } -> rôle (patient | soignant | admin)
 * En production, le rôle vient de l'API : le sélecteur ci-dessous sert uniquement à la démo.
 */
export default function Login() {
  const [role, setRole] = useState("patient");
  const [id, setId] = useState("");
  const [pwd, setPwd] = useState("");
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const submit = (e) => {
    e.preventDefault();
    login(role);
    navigate(HOME_BY_ROLE[role], { replace: true });
  };

  return (
    <AuthLayout title="Connexion" subtitle="Accédez à votre espace sécurisé.">
      {params.get("expire") && (
        <div className="notice"><Clock size={18} className="icon" /> Session expirée après inactivité. Reconnectez-vous.</div>
      )}
      <div className="segmented">
        <button type="button" className={role === "patient" ? "active" : ""} onClick={() => setRole("patient")}>
          <User size={18} className="icon" /> Patient
        </button>
        <button type="button" className={role === "soignant" ? "active" : ""} onClick={() => setRole("soignant")}>
          <Stethoscope size={18} className="icon" /> Soignant
        </button>
        <button type="button" className={role === "admin" ? "active" : ""} onClick={() => setRole("admin")}>
          <ShieldCheck size={18} className="icon" /> Admin
        </button>
      </div>
      <form onSubmit={submit}>
        <Field label="Adresse e-mail" icon={Mail} type="email" placeholder="nom@exemple.fr" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" />
        <PasswordField label="Mot de passe" icon={Lock} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="current-password" />
        <button className="btn btn-primary btn-block">Se connecter</button>
      </form>
      <div className="auth-links">
        <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
      </div>
      <p className="hint" style={{ marginTop: 16, textAlign: "center" }}>
        L'inscription se fait uniquement via le lien reçu par e-mail ou SMS de votre équipe soignante.
      </p>
    </AuthLayout>
  );
}
