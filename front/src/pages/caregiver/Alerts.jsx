import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { TriangleAlert, BellRing, CheckCheck, Check } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge, Table } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDate, libelle, PRIORITE } from "../../api/format.js";

/**
 * ALERTES PATIENTS (UC34)
 * DONNÉES : GET /api/soignant/alertes -> [{ id, patientId, patient, type, valeur, date, priorite, traitee }]
 * Action "Traiter" : POST /api/soignant/alertes/:id/traiter
 */
export default function Alerts() {
  const [alertes, setAlertes] = useState(null);
  const [error, setError] = useState("");
  const [enCours, setEnCours] = useState(null);

  useEffect(() => {
    apiFetch("/api/soignant/alertes").then(setAlertes).catch((e) => setError(e.message));
  }, []);

  const traiter = async (id) => {
    setEnCours(id);
    try {
      await apiFetch(`/api/soignant/alertes/${id}/traiter`, { method: "POST" });
      setAlertes((list) => list.map((a) => (a.id === id ? { ...a, traitee: true } : a)));
    } catch (e) {
      setError(e.message);
    } finally {
      setEnCours(null);
    }
  };

  const aTraiter = (alertes || []).filter((a) => !a.traitee);
  const traitees = (alertes || []).filter((a) => a.traitee);
  const ligne = (a, action) => (
    <tr key={a.id}>
      <td><Link to={`/soignant/patients/${a.patientId}`} style={{ textDecoration: "underline" }}>{a.patient}</Link></td>
      <td><Badge tone={(PRIORITE[a.priorite] || PRIORITE.info).tone}>{(PRIORITE[a.priorite] || PRIORITE.info).label}</Badge></td>
      <td>{libelle(a.type)} : {a.valeur}</td>
      <td>{formatDate(a.date)}</td>
      {action && (
        <td>
          <button className="btn btn-secondary" onClick={() => traiter(a.id)} disabled={enCours === a.id}>
            <Check size={16} className="icon" /> {enCours === a.id ? "…" : "Traiter"}
          </button>
        </td>
      )}
    </tr>
  );

  return (
    <>
      <PageHeader icon={TriangleAlert} title="Alertes"
        subtitle={alertes ? `${aTraiter.length} à traiter, ${traitees.length} traitées.` : "Alertes remontées par vos patients."} />
      {error && <div className="notice" role="alert">{error}</div>}
      {!alertes && !error && <p className="muted">Chargement…</p>}
      {alertes && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card icon={BellRing} title={`À traiter (${aTraiter.length})`}>
            <Table head={["Patient", "Priorité", "Alerte", "Date", ""]}
              empty={!aTraiter.length && <EmptyState icon={BellRing} title="Aucune alerte" />}>
              {aTraiter.map((a) => ligne(a, true))}
            </Table>
          </Card>
          <Card icon={CheckCheck} title={`Traitées (${traitees.length})`}>
            <Table head={["Patient", "Priorité", "Alerte", "Date"]}
              empty={!traitees.length && <EmptyState icon={CheckCheck} title="Aucune alerte traitée" />}>
              {traitees.map((a) => ligne(a, false))}
            </Table>
          </Card>
        </div>
      )}
    </>
  );
}
