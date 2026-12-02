import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail, Smartphone, ArrowLeft, Send } from "lucide-react";
import AuthLayout from "./AuthLayout.jsx";
import { Field } from "../../components/Field.jsx";

/**
 * MOT DE PASSE OUBLIÉ (UC03)
 * Le lien de réinitialisation est envoyé STRICTEMENT par e-mail ou SMS.
 * API : POST /api/auth/forgot-password { canal: "email" | "sms", valeur }
 * Le lien reçu ouvre /reinitialiser/:token
 */
export default function ForgotPassword() {
  const [channel, setChannel] = useState("email");
  const [value, setValue] = useState("");
  const [sent, setSent] = useState(false);

  const submit = (e) => {
    e.preventDefault();
    setSent(true);
  };

  if (sent) {
    return (
      <AuthLayout title="Lien envoyé" showBack={false}>
        <div className="success-box">
          <Send size={56} className="big" />
          <p>
            Si un compte existe, un lien de réinitialisation vient d'être envoyé
            par {channel === "email" ? "e-mail" : "SMS"}.
          </p>
          <Link to="/connexion" className="btn btn-secondary btn-block">Retour à la connexion</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Mot de passe oublié" subtitle="Recevez un lien pour en choisir un nouveau." showBack={false}>
      <div className="segmented">
        <button type="button" className={channel === "email" ? "active" : ""} onClick={() => setChannel("email")}>
          <Mail size={18} className="icon" /> E-mail
        </button>
        <button type="button" className={channel === "sms" ? "active" : ""} onClick={() => setChannel("sms")}>
          <Smartphone size={18} className="icon" /> SMS
        </button>
      </div>
      <form onSubmit={submit}>
        {channel === "email" ? (
          <Field label="Adresse e-mail" icon={Mail} type="email" placeholder="nom@exemple.fr" value={value} onChange={(e) => setValue(e.target.value)} />
        ) : (
          <Field label="Numéro de mobile" icon={Smartphone} type="tel" placeholder="06 00 00 00 00" value={value} onChange={(e) => setValue(e.target.value)} />
        )}
        <button className="btn btn-primary btn-block">Envoyer le lien</button>
      </form>
      <div className="auth-links">
        <Link to="/connexion"><ArrowLeft size={14} className="icon" /> Retour</Link>
      </div>
    </AuthLayout>
  );
}
