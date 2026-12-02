import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { UserRound, Mail, Smartphone, Building2, ShieldCheck, Save, Ban, KeyRound, Trash2, ArrowLeft, IdCard, CalendarDays, TriangleAlert, Stethoscope } from "lucide-react";
import { PageHeader, Card } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import InvitationEnvoyee from "../../components/InvitationEnvoyee.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * CRÉER / MODIFIER UN COMPTE (UC45)
 * Création : POST /api/admin/utilisateurs -> compte inactif + lien d'activation envoyé par e-mail.
 *   Soignant : { role: "soignant", prenom, nom, email, telephone?, rpps?, specialite? }
 *   Patient  : { role: "patient",  prenom, nom, email, telephone?, dateNaissance?, idMedecin }
 * La personne active son compte avec le lien (/inscription/:token) puis arrive sur la connexion.
 * Modification (à venir) : GET + PUT /api/admin/utilisateurs/:id, suspendre, réinitialiser, supprimer.
 */
const VIDE = { role: "soignant", prenom: "", nom: "", email: "", telephone: "", rpps: "", specialite: "", dateNaissance: "", idMedecin: "" };

export default function UserForm() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const [f, setF] = useState(VIDE);
  const [medecins, setMedecins] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resultat, setResultat] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Rechargée à chaque nouveau formulaire : un médecin qu'on vient de créer apparaît aussitôt.
  useEffect(() => {
    if (isNew && !resultat) apiFetch("/api/admin/medecins").then(setMedecins).catch(() => setMedecins([]));
  }, [isNew, resultat]);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const commun = { role: f.role, prenom: f.prenom, nom: f.nom, email: f.email, telephone: f.telephone };
      const body = f.role === "soignant"
        ? { ...commun, rpps: f.rpps, specialite: f.specialite }
        : { ...commun, dateNaissance: f.dateNaissance, idMedecin: f.idMedecin };
      setResultat(await apiFetch("/api/admin/utilisateurs", { method: "POST", body }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const retour = <button className="btn btn-secondary" onClick={() => navigate("/admin/utilisateurs")}><ArrowLeft size={18} className="icon" /> Retour</button>;

  if (isNew && resultat) {
    return (
      <>
        <PageHeader icon={UserRound} title="Compte créé" subtitle="La personne doit activer son compte avec le lien reçu." action={retour} />
        <div style={{ maxWidth: 620 }}>
          <Card icon={Mail} title="Lien d'activation">
            <InvitationEnvoyee resultat={resultat}>
              <button type="button" className="btn btn-primary" onClick={() => { setResultat(null); setF(VIDE); }}>Créer un autre compte</button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate("/admin/utilisateurs")}>Voir les utilisateurs</button>
            </InvitationEnvoyee>
          </Card>
        </div>
      </>
    );
  }

  if (!isNew) {
    return (
      <>
        <PageHeader icon={UserRound} title="Modifier le compte" subtitle="Rôle, droits et statut du compte." action={retour} />
        <Card icon={Ban} title="Actions sur le compte" className="card-danger">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button className="btn btn-secondary"><KeyRound size={18} className="icon" /> Réinitialiser le mot de passe</button>
            <button className="btn btn-secondary"><Ban size={18} className="icon" /> Suspendre</button>
            <button className="btn btn-dark"><Trash2 size={18} /> Supprimer</button>
          </div>
          <p className="hint" style={{ marginTop: 12 }}>À venir. Toute action sera enregistrée dans le journal d'accès.</p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader icon={UserRound} title="Nouveau compte" subtitle="Un lien d'activation sera envoyé par e-mail à l'utilisateur." action={retour} />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}

      <form onSubmit={submit}>
        <Card icon={ShieldCheck} title="Rôle">
          <div className="field">
            <label htmlFor="role">Type de compte</label>
            <select id="role" className="select" value={f.role} onChange={set("role")}>
              <option value="soignant">Soignant (médecin)</option>
              <option value="patient">Patient</option>
            </select>
          </div>
        </Card>
        <div style={{ height: 16 }} />

        <Card icon={UserRound} title="Identité">
          <div className="grid-2">
            <Field label="Nom" icon={UserRound} value={f.nom} onChange={set("nom")} required />
            <Field label="Prénom" icon={UserRound} value={f.prenom} onChange={set("prenom")} required />
            <Field label={f.role === "soignant" ? "E-mail professionnel" : "E-mail"} icon={Mail} type="email" value={f.email} onChange={set("email")} required />
            <Field label="Mobile (facultatif)" icon={Smartphone} type="tel" value={f.telephone} onChange={set("telephone")} />
          </div>
        </Card>
        <div style={{ height: 16 }} />

        {f.role === "soignant" ? (
          <Card icon={Stethoscope} title="Informations professionnelles">
            <div className="grid-2">
              <Field label="Numéro RPPS (facultatif)" icon={IdCard} value={f.rpps} onChange={set("rpps")} inputMode="numeric" maxLength={11} hint="11 chiffres, fictif pour le projet." />
              <Field label="Service / spécialité" icon={Building2} value={f.specialite} onChange={set("specialite")} placeholder="ex. Néphrologie – transplantation" />
            </div>
          </Card>
        ) : (
          <Card icon={Stethoscope} title="Suivi médical">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="medecin">Médecin qui suit le patient</label>
                <select id="medecin" className="select" value={f.idMedecin} onChange={set("idMedecin")} required>
                  <option value="">Choisir un médecin</option>
                  {medecins.map((m) => <option key={m.id} value={m.id}>Dr {m.prenom} {m.nom}{m.specialite ? ` · ${m.specialite}` : ""}</option>)}
                </select>
              </div>
              <Field label="Date de naissance (facultatif)" icon={CalendarDays} type="date" value={f.dateNaissance} onChange={set("dateNaissance")} max={new Date().toISOString().slice(0, 10)} />
            </div>
          </Card>
        )}
        <div style={{ height: 16 }} />

        <button className="btn btn-primary" disabled={loading}><Save size={18} /> {loading ? "Création…" : "Créer le compte et envoyer le lien"}</button>
      </form>
    </>
  );
}
