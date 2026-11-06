import { Link } from "react-router-dom";
import { Users, Search, UserPlus, Filter } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * LISTE DES PATIENTS (UC32)
 * DONNÉES : GET /api/soignant/patients -> { id, nom, prenom, priorite, alertes, derniereSaisie }
 * Chaque ligne du tableau mène vers /soignant/patients/:id
 */
export default function Patients() {
  return (
    <>
      <PageHeader
        icon={Users}
        title="Mes patients"
        subtitle="Suivez vos patients par priorité."
        action={<Link to="/soignant/inviter" className="btn btn-primary"><UserPlus size={18} /> Inviter un patient</Link>}
      />
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Rechercher un patient" />
        </div>
        <button className="btn btn-secondary"><Filter size={18} className="icon" /> Priorité</button>
      </div>
      <Card>
        <table>
          <thead>
            <tr><th>Patient</th><th>Priorité</th><th>Alertes</th><th>Dernière saisie</th></tr>
          </thead>
          <tbody>{/* DONNÉES : une <tr> par patient */}</tbody>
        </table>
        <EmptyState icon={Users} title="Aucun patient" text="Invitez votre premier patient pour commencer." />
      </Card>
    </>
  );
}
