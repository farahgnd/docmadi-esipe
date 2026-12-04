import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Users as UsersIcon, Search, UserPlus, UserRound } from "lucide-react";
import { PageHeader, Card, EmptyState, Table, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDate } from "../../api/format.js";

/**
 * GESTION DES COMPTES (UC45)
 * DONNÉES : GET /api/admin/utilisateurs
 *   -> [{ id, nom, prenom, email, role, service, statut (actif|invite|suspendu|inactif), creation, derniereConnexion }]
 */
const FILTERS = [
  { id: "tous", label: "Tous" },
  { id: "patient", label: "Patients" },
  { id: "soignant", label: "Soignants" },
  { id: "admin", label: "Admins" },
];
const ROLE = { patient: "Patient", soignant: "Soignant", admin: "Admin" };
const STATUT = {
  actif: { tone: "cyan", label: "Actif" },
  invite: { tone: "gold", label: "Invité" },
  suspendu: { tone: "grey", label: "Suspendu" },
  inactif: { tone: "grey", label: "Inactif" },
};

export default function Users() {
  const [tab, setTab] = useState("tous");
  const [q, setQ] = useState("");
  const [statut, setStatut] = useState("");
  const [users, setUsers] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/admin/utilisateurs").then(setUsers).catch((e) => setError(e.message));
  }, []);

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (users || []).filter((u) =>
      (tab === "tous" || u.role === tab) && (!statut || u.statut === statut) &&
      (!t || `${u.prenom} ${u.nom} ${u.email}`.toLowerCase().includes(t)));
  }, [users, tab, q, statut]);

  return (
    <>
      <PageHeader
        icon={UsersIcon}
        title="Utilisateurs"
        subtitle={users ? `${users.length} comptes.` : "Comptes, rôles et statuts."}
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
          <input className="input" placeholder="Rechercher par nom ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Filtrer par statut">
          <option value="">Tous les statuts</option>
          <option value="actif">Actif</option>
          <option value="invite">Invité</option>
          <option value="suspendu">Suspendu</option>
        </select>
      </div>

      <Card>
        {error && <div className="notice" role="alert">{error}</div>}
        {!users && !error && <p className="muted">Chargement…</p>}
        {users && (
          <Table
            head={["Utilisateur", "Rôle", "Service", "Statut", "Dernière connexion"]}
            empty={!visibles.length && <EmptyState icon={UserRound} title="Aucun utilisateur" text="Modifiez la recherche ou les filtres." />}
          >
            {visibles.map((u) => (
              <tr key={u.id}>
                <td><Link to={`/admin/utilisateurs/${u.id}`}>{u.prenom} {u.nom}</Link><div className="hint">{u.email}</div></td>
                <td><Badge tone="cyan">{ROLE[u.role]}</Badge></td>
                <td>{u.service || "—"}</td>
                <td><Badge tone={(STATUT[u.statut] || STATUT.inactif).tone}>{(STATUT[u.statut] || STATUT.inactif).label}</Badge></td>
                <td>{formatDate(u.derniereConnexion)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
