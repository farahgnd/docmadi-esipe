import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Search, UserPlus } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge, Table } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDate, PRIORITE } from "../../api/format.js";

/**
 * LISTE DES PATIENTS (UC32)
 * DONNÉES : GET /api/soignant/patients -> [{ id, nom, prenom, priorite, alertes, derniereSaisie }]
 * Chaque ligne du tableau mène vers /soignant/patients/:id
 */
export default function Patients() {
  const [patients, setPatients] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [prio, setPrio] = useState("");

  useEffect(() => {
    apiFetch("/api/soignant/patients").then(setPatients).catch((e) => setError(e.message));
  }, []);

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (patients || []).filter((p) =>
      (!t || `${p.prenom} ${p.nom}`.toLowerCase().includes(t) || `${p.nom} ${p.prenom}`.toLowerCase().includes(t)) &&
      (!prio || p.priorite === prio));
  }, [patients, q, prio]);

  return (
    <>
      <PageHeader
        icon={Users}
        title="Mes patients"
        subtitle={patients ? `${patients.length} patients suivis, classés par priorité.` : "Suivez vos patients par priorité."}
        action={<Link to="/soignant/inviter" className="btn btn-primary"><UserPlus size={18} /> Inviter un patient</Link>}
      />
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Rechercher un patient" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="Filtrer par priorité">
          <option value="">Toutes les priorités</option>
          <option value="haute">Priorité haute</option>
          <option value="moyenne">Priorité moyenne</option>
          <option value="basse">Priorité basse</option>
        </select>
      </div>
      <Card>
        {error && <div className="notice" role="alert">{error}</div>}
        {!patients && !error && <p className="muted">Chargement…</p>}
        {patients && (
          <Table
            head={["Patient", "Priorité", "Alertes", "Dernière saisie"]}
            empty={!visibles.length && (
              <EmptyState icon={Users} title={patients.length ? "Aucun patient trouvé" : "Aucun patient"}
                text={patients.length ? "Modifiez la recherche ou le filtre." : "Invitez votre premier patient pour commencer."} />
            )}
          >
            {visibles.map((p) => (
              <tr key={p.id}>
                <td><Link to={`/soignant/patients/${p.id}`} style={{ textDecoration: "underline" }}>{p.prenom} {p.nom}</Link></td>
                <td><Badge tone={PRIORITE[p.priorite].tone}>{PRIORITE[p.priorite].label}</Badge></td>
                <td>{p.alertes ? `${p.alertes} à traiter` : "Aucune"}</td>
                <td>{formatDate(p.derniereSaisie)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
