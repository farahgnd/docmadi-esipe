import { useState } from "react";
import { CircleCheck, Copy, TriangleAlert } from "lucide-react";

/**
 * Résultat d'une création de compte sur invitation.
 * resultat = { email, emailEnvoye, lien } renvoyé par l'API.
 * Le lien reste disponible en secours (e-mail arrivé en spam, service e-mail pas encore configuré).
 */
export default function InvitationEnvoyee({ resultat, children }) {
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(resultat.lien);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };

  return (
    <div className="success-box">
      {resultat.emailEnvoye ? <CircleCheck size={48} className="big" /> : <TriangleAlert size={48} className="big" />}
      <p>
        {resultat.emailEnvoye
          ? <>Compte créé. Le lien d'activation a été envoyé à <b>{resultat.email}</b> (valable 7 jours).</>
          : <>Compte créé pour <b>{resultat.email}</b>, mais l'e-mail n'a pas pu partir. Transmettez ce lien d'activation à la personne (valable 7 jours) :</>}
      </p>
      {resultat.patientsSuivis > 0 && <p style={{ margin: 0 }}>{resultat.patientsSuivis} patient(s) rattaché(s) à ce médecin.</p>}
      {resultat.avertissement && <p className="notice" role="alert" style={{ margin: 0 }}>{resultat.avertissement}</p>}
      <details open={!resultat.emailEnvoye} style={{ width: "100%" }}>
        <summary className="hint" style={{ cursor: "pointer" }}>Lien d'activation (si l'e-mail n'arrive pas)</summary>
        <input className="input" readOnly value={resultat.lien} onFocus={(e) => e.target.select()} aria-label="Lien d'activation" style={{ width: "100%", marginTop: 8 }} />
        <button type="button" className="btn btn-secondary" onClick={copier} style={{ marginTop: 8 }}>
          <Copy size={18} className="icon" /> {copie ? "Lien copié" : "Copier le lien"}
        </button>
      </details>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 12, flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}
