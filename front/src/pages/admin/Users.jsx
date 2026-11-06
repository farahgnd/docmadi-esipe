import { useState } from "react";
import { Link } from "react-router-dom";
import { Users as UsersIcon, Search, UserPlus, Filter, UserRound } from "lucide-react";
import { PageHeader, Card, EmptyState, Table } from "../../components/Ui.jsx";

/**
 * GESTION DES COMPTES (UC45)
 * DONNÉES : GET /api/admin/utilisateurs?role=&statut=&q=
 *   -> { id, nom, prenom, email, role, service, statut (actif|suspendu|invité), derniereConnexion, deuxFA }
 * Ligne type (à générer pour chaque utilisateur) :
 *   <tr key={u.id}>
 *     <td>{u.nom} {u.prenom}<div className="hint">{u.email}</div></td>
 *     <td><Badge tone="cyan">{u.role}</Badge></td>
 *     <td>{u.service}</td>
 *     <td><Badge tone={u.statut === "actif" ? "cyan" : "gold"}>{u.statut}</Badge></td>
 *     <td>{u.derniereConnexion}</td>
 *     <td><Link to={`/admin/utilisateurs/${u.id}`} className="btn-link">Gérer</Link></td>
 *   </tr>
 */
const FILTERS = [
  { id: "tous", label: "Tous" },
  { id: "patient", label: "Patients" },
  { id: "soignant", label: "Soignants" },
  { id: "admin", label: "Admins" },
];

export default function Users() {
  const [tab, setTab] = useState("tous");

  return (
    <>
      <PageHeader
        icon={UsersIcon}
        title="Utilisateurs"
        subtitle="Comptes, rôles et statuts."
        action={<Link to="/admin/utilisateurs/nouveau" className="btn btn-primary"><UserPlus size={18} /> Créer un compte</Link>}
      />

      <div className="tabs">
        {FILTERS.map((f) => (
          <button key={f.id} className={tab === f.id ? "active" : ""} onClick={() => setTab(f.id)}>{f.label}</button>
        ))}
      </div>

      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Rechercher par nom ou e-mail" />
        </div>
        <select className="select" defaultValue="">
          <option value="">Tous les statuts</option>
          <option value="actif">Actif</option>
          <option value="invite">Invité</option>
          <option value="suspendu">Suspendu</option>
        </select>
        <button className="btn btn-secondary"><Filter size={18} className="icon" /> Filtrer</button>
      </div>

      <Card>
        <Table
          head={["Utilisateur", "Rôle", "Service", "Statut", "Dernière connexion", ""]}
          empty={<EmptyState icon={UserRound} title="Aucun utilisateur" text="Les comptes s'afficheront ici." />}
        >
          {/* DONNÉES : une <tr> par utilisateur (voir modèle en haut du fichier) */}
        </Table>
      </Card>
    </>
  );
}
