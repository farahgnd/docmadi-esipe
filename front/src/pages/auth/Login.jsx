import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Mail, Lock, Clock, TriangleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { Field, PasswordField } from "../../components/Field.jsx";
import OtpInput from "../../components/OtpInput.jsx";
import { login, HOME_BY_ROLE } from "../../auth/session.js";
import { apiFetch } from "../../api/client.js";

/**
 * CONNEXION EN DEUX ÉTAPES (UC02 patient / UC30 soignant / admin)
 * 1. POST /api/auth/login { identifiant, password }   -> { mfa: true, mfaToken, email }
 * 2. POST /api/auth/verifier-code { mfaToken, code }  -> { token, role, expiresIn, utilisateur }
 *    POST /api/auth/renvoyer-code { mfaToken }        -> nouveau code par e-mail
 * Le rôle (patient | soignant | admin) vient de l'API et décide de l'espace ouvert.
 */
const LONGUEUR_CODE = 5;

export default function Login() {
  const [id, setId] = useState("");
  const [pwd, setPwd] = useState("");
  const [etape, setEtape] = useState("identifiants"); // "identifiants" | "code"
  const [mfaToken, setMfaToken] = useState("");
  const [emailMasque, setEmailMasque] = useState("");
  const [code, setCode] = useState("");
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const ouvrirSession = (data) => {
    login(data);
    navigate(HOME_BY_ROLE[data.role], { replace: true });
  };

  // Étape 1 : identifiant + mot de passe
  const submitIdentifiants = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        auth: false,
        body: { identifiant: id, password: pwd },
      });
      setPwd("");
      if (data.mfa) {
        setMfaToken(data.mfaToken);
        setEmailMasque(data.email);
        setCode("");
        setInfo("");
        setEtape("code");
      } else {
        ouvrirSession(data); // au cas où l'API n'exigerait pas de code
      }
    } catch (err) {
      setError(err.message);
      setPwd("");
    } finally {
      setLoading(false);
    }
  };

  // Étape 2 : code reçu par e-mail
  const submitCode = async (e) => {
    e.preventDefault();
    if (code.length !== LONGUEUR_CODE) return;
    setError("");
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/verifier-code", {
        method: "POST",
        auth: false,
        body: { mfaToken, code },
      });
      ouvrirSession(data);
    } catch (err) {
      setError(err.message);
      setCode("");
      setLoading(false);
    }
  };

  const renvoyer = async () => {
    setError("");
    setInfo("");
    try {
      const data = await apiFetch("/api/auth/renvoyer-code", { method: "POST", auth: false, body: { mfaToken } });
      setMfaToken(data.mfaToken);
      setInfo("Un nouveau code vient d'être envoyé.");
    } catch (err) {
      setError(err.message);
    }
  };

  const recommencer = () => {
    setEtape("identifiants");
    setMfaToken("");
    setCode("");
    setError("");
    setInfo("");
  };

  if (etape === "code") {
    return (
      <AuthLayout
        title="Vérification en deux étapes"
        subtitle={`Saisissez le code à ${LONGUEUR_CODE} chiffres envoyé à ${emailMasque}. Il est valable 5 minutes.`}
      >
        {info && !error && <div className="notice"><CircleCheck size={18} className="icon" /> {info}</div>}
        {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
        <form onSubmit={submitCode}>
          <OtpInput value={code} onChange={setCode} length={LONGUEUR_CODE} />
          <button
            className="btn btn-primary btn-block"
            disabled={code.length !== LONGUEUR_CODE || loading}
            style={{ opacity: code.length === LONGUEUR_CODE ? 1 : 0.5 }}
          >
            <ShieldCheck size={18} /> {loading ? "Vérification…" : "Valider le code"}
          </button>
        </form>
        <div className="auth-links">
          <button type="button" className="btn-link" onClick={renvoyer}>Renvoyer le code</button>
          <button type="button" className="btn-link" onClick={recommencer}>Retour</button>
        </div>
        <p className="hint" style={{ marginTop: 16, textAlign: "center" }}>
          Pas reçu ? Regardez dans vos courriers indésirables (spams).
        </p>
      </AuthLayout>
    );
  }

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
      <form onSubmit={submitIdentifiants}>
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
