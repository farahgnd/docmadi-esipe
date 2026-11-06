import { Bell, BellRing, TriangleAlert, CalendarClock } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * NOTIFICATIONS (UC15 rappels, UC16 alertes anormales)
 * DONNÉES : GET /api/patient/notifications -> { type: "rappel" | "alerte", titre, date, lu }
 */
export default function Notifications() {
  return (
    <>
      <PageHeader icon={Bell} title="Notifications" subtitle="Vos rappels et vos alertes." />
      <div className="cards">
        <Card icon={CalendarClock} title="Rappels">
          <EmptyState icon={BellRing} title="Aucun rappel" text="Médicaments, prises de sang, rendez-vous." />
        </Card>
        <Card icon={TriangleAlert} title="Alertes">
          <EmptyState icon={TriangleAlert} title="Aucune alerte" text="Vous serez prévenu en cas de valeur anormale." />
        </Card>
      </div>
    </>
  );
}
