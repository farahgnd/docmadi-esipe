import { useState } from "react";
import { UserPlus, Mail, Smartphone, Send, UserRound, CircleCheck } from "lucide-react";
import { PageHeader, Card } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";

/**
 * INVITER UN PATIENT (UC31)
 * Le patient reçoit un lien STRICTEMENT par e-mail OU par SMS.
 * Le lien ouvre /inscription/:token (définition du mot de passe).
 * API : POST /api/soignant/invitations { canal: "email" | "sms", valeur, nom, prenom }
 */
export default function Invite() {
  const [channel, setChannel] = useState("email");
  const [sent, setSent] = useState(false);

  return (
    <>
      <PageHeader icon={UserPlus} title="Inviter un patient" subtitle="Il recevra un lien d'inscription." />
      <div style={{ maxWidth: 520 }}>
        <Card icon={Send} title="Envoyer l'invitation">
          {sent ? (
            <div className="success-box">
              <CircleCheck size={48} className="big" />
              <p>Invitation envoyée par {channel === "email" ? "e-mail" : "SMS"}.</p>
              <button className="btn btn-secondary" onClick={() => setSent(false)}>Inviter un autre patient</button>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); setSent(true); }}>
              <div className="segmented">
                <button type="button" className={channel === "email" ? "active" : ""} onClick={() => setChannel("email")}>
                  <Mail size={18} className="icon" /> E-mail
                </button>
                <button type="button" className={channel === "sms" ? "active" : ""} onClick={() => setChannel("sms")}>
                  <Smartphone size={18} className="icon" /> SMS
                </button>
              </div>
              <div className="grid-2">
                <Field label="Nom" icon={UserRound} />
                <Field label="Prénom" icon={UserRound} />
              </div>
              {channel === "email"
                ? <Field label="Adresse e-mail du patient" icon={Mail} type="email" />
                : <Field label="Mobile du patient" icon={Smartphone} type="tel" />}
              <button className="btn btn-primary btn-block"><Send size={18} /> Envoyer le lien</button>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
