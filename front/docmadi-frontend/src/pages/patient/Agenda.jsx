import { CalendarDays, Clock, MapPin, FlaskConical } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * AGENDA (UC14) – rendez-vous et prises de sang
 * DONNÉES : GET /api/patient/rendez-vous -> { date, heure, type (consultation|prise de sang|examen), lieu, medecin }
 */
export default function Agenda() {
  return (
    <>
      <PageHeader icon={CalendarDays} title="Mes rendez-vous" subtitle="Consultations, prises de sang et examens." />
      <div className="cards">
        <Card icon={Clock} title="À venir">
          <EmptyState icon={CalendarDays} title="Aucun rendez-vous" text="Vos prochains rendez-vous s'afficheront ici." />
        </Card>
        <Card icon={FlaskConical} title="Prises de sang">
          <EmptyState icon={FlaskConical} title="Aucune prise de sang prévue" />
        </Card>
        <Card icon={MapPin} title="Passés">
          <EmptyState icon={MapPin} title="Aucun historique" />
        </Card>
      </div>
    </>
  );
}
