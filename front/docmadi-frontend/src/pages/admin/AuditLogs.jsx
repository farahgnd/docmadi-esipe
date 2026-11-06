import { ScrollText, Search, Download, CalendarDays } from "lucide-react";
import { PageHeader, Card, EmptyState, Table } from "../../components/Ui.jsx";

/**
 * JOURNAUX D'ACCÈS – traçabilité (UC50)
 * DONNÉES : GET /api/admin/journaux?du=&au=&type=&q=
 *   -> { date, utilisateur, role, action (connexion|consultation dossier|modification|export|échec connexion), cible, ip }
 * Export : GET /api/admin/journaux/export.csv
 * Ligne type :
 *   <tr><td>{l.date}</td><td>{l.utilisateur}<div className="hint">{l.role}</div></td>
 *       <td><Badge tone={l.action === "échec connexion" ? "gold" : "grey"}>{l.action}</Badge></td>
 *       <td>{l.cible}</td><td>{l.ip}</td></tr>
 */
export default function AuditLogs() {
  return (
    <>
      <PageHeader
        icon={ScrollText}
        title="Journaux d'accès"
        subtitle="Traçabilité des connexions et des accès aux données (exigence HDS)."
        action={<button className="btn btn-secondary"><Download size={18} className="icon" /> Exporter CSV</button>}
      />

      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Utilisateur, patient, adresse IP…" />
        </div>
        <select className="select" defaultValue="">
          <option value="">Toutes les actions</option>
          <option>Connexion</option>
          <option>Échec de connexion</option>
          <option>Consultation dossier</option>
          <option>Modification</option>
          <option>Export</option>
        </select>
        <div className="input-wrap" style={{ flex: "0 0 auto", minWidth: 0 }}>
          <CalendarDays size={18} className="icon" />
          <input className="input" type="date" aria-label="Du" />
        </div>
        <div className="input-wrap" style={{ flex: "0 0 auto", minWidth: 0 }}>
          <CalendarDays size={18} className="icon" />
          <input className="input" type="date" aria-label="Au" />
        </div>
      </div>

      <Card>
        <Table
          head={["Date", "Utilisateur", "Action", "Cible", "Adresse IP"]}
          empty={<EmptyState icon={ScrollText} title="Aucun événement" text="Les accès s'afficheront ici." />}
        >
          {/* DONNÉES : une <tr> par événement (voir modèle en haut du fichier) */}
        </Table>
      </Card>
    </>
  );
}
