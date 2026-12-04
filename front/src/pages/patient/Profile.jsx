import { useEffect, useState } from "react";
import { UserRound, Mail, Smartphone, Cake, HeartPulse, Calendar, Phone, Save, Building2, Stethoscope, TriangleAlert, CircleCheck } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * PROFIL (UC04) : informations, greffe, contacts — contrat P18, P19
 * API : GET /api/patient/profil ; PUT /api/patient/profil { telephone, contactConfiance }
 * Le patient ne modifie que ses coordonnées : l'identité est gérée par l'administration,
 * la greffe par l'équipe soignante (champs en lecture seule).
 */
const versFormulaire = (p) => ({
  telephone: p.identite.telephone || "",
  contactNom: p.contactConfiance?.nom || "",
  contactTel: p.contactConfiance?.telephone || "",
});

export default function Profile() {
  const [p, setP] = useState(null);
  const [f, setF] = useState(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const charger = (profil) => { setP(profil); setF(versFormulaire(profil)); };

  useEffect(() => {
    apiFetch("/api/patient/profil").then(charger).catch((e) => setError(e.message));
  }, []);

  const enregistrer = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    const nom = f.contactNom.trim();
    const tel = f.contactTel.trim();
    if (Boolean(nom) !== Boolean(tel)) {
      setError("Indiquez le nom et le téléphone de la personne de confiance, ou laissez les deux vides.");
      return;
    }
    setLoading(true);
    try {
      charger(await apiFetch("/api/patient/profil", {
        method: "PUT",
        body: { telephone: f.telephone.trim() || null, contactConfiance: nom ? { nom, telephone: tel } : null },
      }));
      setInfo("Vos coordonnées ont été enregistrées.");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      window.scrollTo({ top: 0, behavior: "smooth" }); // le message s'affiche en haut
    }
  };

  if (!p) {
    return (
      <>
        <PageHeader icon={UserRound} title="Mon profil" subtitle="Vos informations personnelles et médicales." />
        {error ? <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div> : <p>Chargement…</p>}
      </>
    );
  }

  const lecture = "Pour corriger cette information, adressez-vous à votre équipe soignante.";
  return (
    <>
      <PageHeader icon={UserRound} title="Mon profil" subtitle="Vos informations personnelles et médicales." />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      {info && <div className="notice" role="status"><CircleCheck size={18} className="icon" /> {info}</div>}
      <form onSubmit={enregistrer}>
        <Card icon={UserRound} title="Informations personnelles">
          <div className="grid-2">
            <Field label="Nom" icon={UserRound} value={p.identite.nom} disabled hint={lecture} />
            <Field label="Prénom" icon={UserRound} value={p.identite.prenom} disabled />
            <Field label="Date de naissance" icon={Cake} type="date" value={p.identite.dateNaissance || ""} disabled />
            <Field label="E-mail" icon={Mail} type="email" value={p.identite.email} disabled />
            <Field label="Mobile" icon={Smartphone} type="tel" value={f.telephone} onChange={set("telephone")}
              maxLength={20} placeholder="06 12 34 56 78" autoComplete="tel" />
          </div>
        </Card>
        <div style={{ height: 16 }} />
        <Card icon={HeartPulse} title="Ma greffe">
          {p.greffe ? (
            <div className="grid-2">
              <Field label="Organe greffé" icon={HeartPulse} value="Rein" disabled />
              <Field label="Date de la greffe" icon={Calendar} type="date" value={p.greffe.dateGreffe || ""} disabled />
              <Field label="Centre" icon={Building2} value={p.greffe.centre || "—"} disabled hint={lecture} />
            </div>
          ) : (
            <p className="hint" style={{ margin: 0 }}>
              {p.statutParcours === "liste_attente" ? "Vous êtes inscrit(e) sur la liste d'attente de greffe." : "Aucune greffe enregistrée."}
            </p>
          )}
        </Card>
        <div style={{ height: 16 }} />
        <Card icon={Phone} title="Personne de confiance">
          <div className="grid-2">
            <Field label="Nom et prénom" icon={UserRound} value={f.contactNom} onChange={set("contactNom")} maxLength={150} />
            <Field label="Téléphone" icon={Phone} type="tel" value={f.contactTel} onChange={set("contactTel")} maxLength={20} />
          </div>
          <p className="hint" style={{ marginBottom: 0 }}>Laissez les deux champs vides pour retirer la personne de confiance.</p>
        </Card>
        <div style={{ height: 16 }} />
        <Card icon={Stethoscope} title="Mon équipe soignante">
          {p.soignants.length ? (
            <ul className="status-list">
              {p.soignants.map((s) => (
                <li key={s.id}><Stethoscope size={18} className="icon" /> {s.nom} <span className="hint">{s.specialite || ""}</span></li>
              ))}
            </ul>
          ) : <EmptyState icon={Stethoscope} title="Aucun médecin associé" />}
        </Card>
        <div style={{ height: 16 }} />
        <button className="btn btn-primary" disabled={loading}><Save size={18} /> {loading ? "Enregistrement…" : "Enregistrer"}</button>
      </form>
    </>
  );
}
