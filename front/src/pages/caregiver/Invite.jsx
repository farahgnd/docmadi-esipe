import { useEffect, useState } from "react";
import { UserPlus, Mail, Send, History, TriangleAlert, UserRound, CalendarDays } from "lucide-react";
import { PageHeader, Card, Badge, EmptyState } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import InvitationEnvoyee from "../../components/InvitationEnvoyee.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * INVITER UN PATIENT (UC31)
 * Même parcours que l'admin : le compte patient est créé (inactif) et relié à ce soignant,
 * puis le lien d'activation part par e-mail.
 * API : POST /api/soignant/invitations { prenom, nom, email, dateNaissance? }
 *       GET  /api/soignant/invitations
 */
const STATUT = {
  envoyee: { tone: "gold", label: "En attente" },
  acceptee: { tone: "cyan", label: "Compte activé" },
  expiree: { tone: "grey", label: "Expirée" },
  revoquee: { tone: "grey", label: "Annulée" },
};
const VIDE = { prenom: "", nom: "", email: "", dateNaissance: "" };

export default function Invite() {
  const [f, setF] = useState(VIDE);
  const [resultat, setResultat] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [liste, setListe] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const charger = () => apiFetch("/api/soignant/invitations").then(setListe).catch(() => setListe([]));
  useEffect(() => { charger(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      setResultat(await apiFetch("/api/soignant/invitations", { method: "POST", body: f }));
      setF(VIDE);
      charger();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHeader icon={UserPlus} title="Inviter un patient" subtitle="Le patient reçoit un lien par e-mail pour activer son compte." />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16, alignItems: "start" }}>
        <Card icon={Send} title="Nouvelle invitation">
          {resultat ? (
            <InvitationEnvoyee resultat={resultat}>
              <button type="button" className="btn btn-primary" onClick={() => setResultat(null)}>Inviter un autre patient</button>
            </InvitationEnvoyee>
          ) : (
            <form onSubmit={submit}>
              {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
              <Field label="Nom" icon={UserRound} value={f.nom} onChange={set("nom")} required />
              <Field label="Prénom" icon={UserRound} value={f.prenom} onChange={set("prenom")} required />
              <Field label="Adresse e-mail du patient" icon={Mail} type="email" value={f.email} onChange={set("email")} required />
              <Field label="Date de naissance (facultatif)" icon={CalendarDays} type="date" value={f.dateNaissance}
                onChange={set("dateNaissance")} max={new Date().toISOString().slice(0, 10)} />
              <button className="btn btn-primary btn-block" disabled={loading}>
                <Send size={18} /> {loading ? "Envoi…" : "Envoyer le lien"}
              </button>
              <p className="hint" style={{ marginTop: 12 }}>Le lien expire au bout de 7 jours et ne sert qu'une fois.</p>
            </form>
          )}
        </Card>

        <Card icon={History} title="Invitations envoyées">
          {!liste ? <p className="muted">Chargement…</p> : liste.length ? (
            <table>
              <thead><tr><th>Patient</th><th>Statut</th></tr></thead>
              <tbody>
                {liste.map((i) => (
                  <tr key={i.id}>
                    <td>{i.patient || i.email}<div className="hint" style={{ wordBreak: "break-all" }}>{i.email}</div></td>
                    <td><Badge tone={(STATUT[i.statut] || STATUT.expiree).tone}>{(STATUT[i.statut] || STATUT.expiree).label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <EmptyState icon={History} title="Aucune invitation" />}
        </Card>
      </div>
    </>
  );
}
