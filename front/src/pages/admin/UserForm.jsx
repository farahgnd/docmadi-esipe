import { useParams, useNavigate } from "react-router-dom";
import { UserRound, Mail, Smartphone, Building2, ShieldCheck, Save, Ban, KeyRound, Trash2, ArrowLeft } from "lucide-react";
import { PageHeader, Card, Toggle } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";

/**
 * CRÉER / MODIFIER UN COMPTE (UC45)
 * Création : POST /api/admin/utilisateurs      (un lien d'activation est envoyé par e-mail)
 * Modification : GET + PUT /api/admin/utilisateurs/:id
 * Actions : POST /:id/suspendre, POST /:id/reinitialiser-mdp, DELETE /:id
 * Les patients sont normalement invités par leur soignant (UC31) : l'admin crée surtout les soignants et admins.
 */
export default function UserForm() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();

  return (
    <>
      <PageHeader
        icon={UserRound}
        title={isNew ? "Nouveau compte" : "Modifier le compte"}
        subtitle={isNew ? "Un lien d'activation sera envoyé à l'utilisateur." : "Rôle, droits et statut du compte."}
        showBack={false}
        action={<button className="btn btn-secondary" onClick={() => navigate("/admin/utilisateurs")}><ArrowLeft size={18} className="icon" /> Retour</button>}
      />

      <form onSubmit={(e) => { e.preventDefault(); navigate("/admin/utilisateurs"); }}>
        <Card icon={UserRound} title="Identité">
          <div className="grid-2">
            <Field label="Nom" icon={UserRound} required />
            <Field label="Prénom" icon={UserRound} required />
            <Field label="E-mail professionnel" icon={Mail} type="email" required />
            <Field label="Mobile" icon={Smartphone} type="tel" />
          </div>
        </Card>
        <div style={{ height: 16 }} />

        <Card icon={ShieldCheck} title="Rôle et rattachement">
          <div className="grid-2">
            <div className="field">
              <label>Rôle</label>
              <select className="select" defaultValue="soignant">
                <option value="soignant">Soignant</option>
                <option value="admin">Administrateur</option>
                <option value="patient">Patient</option>
              </select>
            </div>
            <Field label="Service hospitalier" icon={Building2} placeholder="ex. Néphrologie – transplantation" />
          </div>
          <Toggle label="Double authentification obligatoire" hint="Code envoyé par e-mail ou SMS à chaque connexion." defaultChecked />
        </Card>
        <div style={{ height: 16 }} />

        <button className="btn btn-primary"><Save size={18} /> {isNew ? "Créer le compte" : "Enregistrer"}</button>
      </form>

      {!isNew && (
        <>
          <div style={{ height: 24 }} />
          <Card icon={Ban} title="Actions sur le compte" className="card-danger">
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <button className="btn btn-secondary"><KeyRound size={18} className="icon" /> Réinitialiser le mot de passe</button>
              <button className="btn btn-secondary"><Ban size={18} className="icon" /> Suspendre</button>
              <button className="btn btn-dark"><Trash2 size={18} /> Supprimer</button>
            </div>
            <p className="hint" style={{ marginTop: 12 }}>Toute action est enregistrée dans le journal d'accès.</p>
          </Card>
        </>
      )}
    </>
  );
}
