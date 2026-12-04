import { useEffect, useState } from "react";
import { UserRound, Mail, Smartphone, Building2, Save, Ban, KeyRound, IdCard, CalendarDays, TriangleAlert, Stethoscope, Send, RotateCcw, CircleCheck } from "lucide-react";
import { PageHeader, Card, Badge } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import InvitationEnvoyee from "../../components/InvitationEnvoyee.jsx";
import PatientPicker from "../../components/PatientPicker.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * MODIFIER UN COMPTE (UC45) — contrat AD4 à AD9
 *   GET  /api/admin/utilisateurs/:id                            fiche
 *   PUT  /api/admin/utilisateurs/:id                            identité, e-mail (compte pas encore activé), médecins suivis
 *   POST /api/admin/utilisateurs/:id/suspendre | reactiver
 *   POST /api/admin/utilisateurs/:id/renvoyer-invitation        nouveau lien d'activation
 *   POST /api/admin/utilisateurs/:id/reinitialiser-mot-de-passe lien envoyé à la personne
 * Chaque action est enregistrée dans le journal d'accès par l'API.
 */
const STATUT = { actif: ["cyan", "Actif"], invite: ["gold", "Invité"], suspendu: ["navy", "Suspendu"], inactif: ["grey", "Inactif"] };
const ROLE = { patient: "Patient", soignant: "Soignant", admin: "Administrateur" };
const date = (d) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "jamais");

// Formulaire à partir de la fiche reçue.
const versFormulaire = (c) => ({
  prenom: c.prenom, nom: c.nom, email: c.email, telephone: c.telephone || "",
  rpps: c.soignant?.rpps || "", specialite: c.soignant?.specialite || "",
  dateNaissance: c.patient?.dateNaissance || "", medecinIds: (c.patient?.medecins || []).map((m) => String(m.id)),
  patientIds: c.soignant?.patientIds || [],
});

export default function UserEdit({ id, retour }) {
  const [compte, setCompte] = useState(null);
  const [f, setF] = useState(null);
  const [medecins, setMedecins] = useState([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const charger = (c) => { setCompte(c); setF(versFormulaire(c)); };

  useEffect(() => {
    apiFetch(`/api/admin/utilisateurs/${encodeURIComponent(id)}`).then(charger).catch((e) => setError(e.message));
    apiFetch("/api/admin/medecins").then(setMedecins).catch(() => setMedecins([]));
  }, [id]);

  // Exécute une action et affiche son résultat.
  const agir = async (fn, message) => {
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const r = await fn();
      const texte = typeof message === "function" ? message(r) : message;
      if (texte) setInfo(texte);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      window.scrollTo({ top: 0, behavior: "smooth" }); // les messages s'affichent en haut
    }
  };

  const enregistrer = (e) => {
    e.preventDefault();
    const body = { prenom: f.prenom, nom: f.nom };
    if (["invite", "inactif"].includes(compte.statut)) body.email = f.email;
    if (compte.role === "soignant") Object.assign(body, { rpps: f.rpps || null, specialite: f.specialite || null, patientIds: f.patientIds });
    if (compte.role === "patient") {
      Object.assign(body, { telephone: f.telephone || null, dateNaissance: f.dateNaissance || null, medecinIds: f.medecinIds.map(Number) });
    }
    if (compte.role === "admin") { delete body.prenom; delete body.nom; }
    agir(async () => charger(await apiFetch(`/api/admin/utilisateurs/${compte.id}`, { method: "PUT", body })), "Modifications enregistrées.");
  };

  const action = (chemin, message, apres) => agir(async () => {
    const r = await apiFetch(`/api/admin/utilisateurs/${compte.id}/${chemin}`, { method: "POST", body: {} });
    if (apres) apres(r);
    charger(await apiFetch(`/api/admin/utilisateurs/${compte.id}`));
    return r;
  }, message);

  if (!compte) {
    return (
      <>
        <PageHeader icon={UserRound} title="Modifier le compte" action={retour} showBack={false} />
        {error ? <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div> : <p>Chargement…</p>}
      </>
    );
  }

  const [tone, libelle] = STATUT[compte.statut] || STATUT.inactif;
  const toggleMedecin = (mid) => setF({
    ...f, medecinIds: f.medecinIds.includes(mid) ? f.medecinIds.filter((x) => x !== mid) : [...f.medecinIds, mid],
  });

  return (
    <>
      <PageHeader icon={UserRound} title={`${compte.prenom} ${compte.nom}`.trim()} subtitle={`${ROLE[compte.role]} · créé le ${date(compte.creation)} · dernière connexion : ${date(compte.derniereConnexion)}`} action={retour} showBack={false} />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      {info && <div className="notice" role="status"><CircleCheck size={18} className="icon" /> {info}</div>}

      <form onSubmit={enregistrer}>
        <Card icon={UserRound} title="Identité" action={<Badge tone={tone}>{libelle}</Badge>}>
          <div className="grid-2">
            <Field label="Nom" icon={UserRound} value={f.nom} onChange={set("nom")} required disabled={compte.role === "admin"} />
            <Field label="Prénom" icon={UserRound} value={f.prenom} onChange={set("prenom")} required disabled={compte.role === "admin"} />
            <Field label="E-mail" icon={Mail} type="email" value={f.email} onChange={set("email")} required
              disabled={!["invite", "inactif"].includes(compte.statut)}
              hint={["invite", "inactif"].includes(compte.statut) ? "Modifiable tant que le compte n'est pas activé." : "L'e-mail d'un compte activé ne se modifie pas."} />
            {compte.role === "patient" && <Field label="Mobile" icon={Smartphone} type="tel" value={f.telephone} onChange={set("telephone")} />}
          </div>
        </Card>
        <div style={{ height: 16 }} />

        {compte.role === "soignant" && (
          <Card icon={Stethoscope} title={`Informations professionnelles · ${compte.soignant.nbPatients} patient(s) suivi(s)`}>
            <div className="grid-2">
              <Field label="Numéro RPPS" icon={IdCard} value={f.rpps} onChange={set("rpps")} inputMode="numeric" maxLength={11} />
              <Field label="Service / spécialité" icon={Building2} value={f.specialite} onChange={set("specialite")} />
            </div>
            <PatientPicker value={f.patientIds} onChange={(ids) => setF({ ...f, patientIds: ids })} />
          </Card>
        )}
        {compte.role === "patient" && (
          <Card icon={Stethoscope} title="Suivi médical">
            <Field label="Date de naissance" icon={CalendarDays} type="date" value={f.dateNaissance} onChange={set("dateNaissance")} max={new Date().toISOString().slice(0, 10)} />
            <div className="field">
              <label>Médecins qui suivent le patient (1 à 5)</label>
              <div className="checks">
                {medecins.map((m) => (
                  <label key={m.id} className="chip">
                    <input type="checkbox" checked={f.medecinIds.includes(String(m.id))} onChange={() => toggleMedecin(String(m.id))} /> Dr {m.prenom} {m.nom}
                  </label>
                ))}
              </div>
            </div>
          </Card>
        )}
        {compte.role !== "admin" && (
          <>
            <div style={{ height: 16 }} />
            <button className="btn btn-primary" disabled={loading}><Save size={18} /> {loading ? "Enregistrement…" : "Enregistrer"}</button>
          </>
        )}
      </form>
      <div style={{ height: 16 }} />

      {invitation && (
        <Card icon={Mail} title="Nouveau lien d'activation">
          <InvitationEnvoyee resultat={invitation} />
        </Card>
      )}

      <Card icon={Ban} title="Actions sur le compte" className="card-danger">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {compte.statut === "actif" && (
            <button type="button" className="btn btn-secondary" disabled={loading}
              onClick={() => action("reinitialiser-mot-de-passe", (r) => (r.emailEnvoye
                ? `Un lien de réinitialisation a été envoyé à ${compte.email}.`
                : "Le lien de réinitialisation a été créé, mais l'e-mail n'a pas pu partir (service e-mail non configuré). La personne peut utiliser « Mot de passe oublié »."))}>
              <KeyRound size={18} className="icon" /> Réinitialiser le mot de passe
            </button>
          )}
          {["invite", "inactif"].includes(compte.statut) && (
            <button type="button" className="btn btn-secondary" disabled={loading}
              onClick={() => action("renvoyer-invitation", "", setInvitation)}>
              <Send size={18} className="icon" /> Renvoyer le lien d'activation
            </button>
          )}
          {compte.statut === "suspendu" ? (
            <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => action("reactiver", "Compte réactivé.")}>
              <RotateCcw size={18} className="icon" /> Réactiver
            </button>
          ) : (
            <button type="button" className="btn btn-dark" disabled={loading}
              onClick={() => window.confirm(`Suspendre le compte de ${compte.prenom} ${compte.nom} ? Ses sessions en cours seront coupées.`)
                && action("suspendre", "Compte suspendu.")}>
              <Ban size={18} /> Suspendre
            </button>
          )}
        </div>
        <p className="hint" style={{ marginTop: 12 }}>Chaque action est enregistrée dans le journal d'accès.</p>
      </Card>
    </>
  );
}
