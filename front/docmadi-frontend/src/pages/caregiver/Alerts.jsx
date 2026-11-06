import { TriangleAlert, BellRing, CheckCheck } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * ALERTES PATIENTS (UC34)
 * DONNÉES : GET /api/soignant/alertes -> { patient, type, valeur, date, priorite, traitee }
 * Action "Traiter" : POST /api/soignant/alertes/:id/traiter
 */
export default function Alerts() {
  return (
    <>
      <PageHeader icon={TriangleAlert} title="Alertes" subtitle="Alertes remontées par vos patients." />
      <div className="cards">
        <Card icon={BellRing} title="À traiter"><EmptyState icon={BellRing} title="Aucune alerte" /></Card>
        <Card icon={CheckCheck} title="Traitées"><EmptyState icon={CheckCheck} title="Aucune alerte traitée" /></Card>
      </div>
    </>
  );
}
