import { CalendarDays, Plus, UserRound, Clock, MapPin } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";

/**
 * PLANIFIER RDV ET EXAMENS (UC39) – alimente l'agenda patient (UC14) et les rappels (UC15)
 * DONNÉES : GET /api/soignant/rendez-vous ; POST /api/soignant/rendez-vous { patientId, date, heure, type, lieu }
 */
export default function CaregiverAgenda() {
  return (
    <>
      <PageHeader icon={CalendarDays} title="Agenda" subtitle="Planifiez rendez-vous et examens." />
      <div className="grid-2">
        <Card icon={Plus} title="Nouveau rendez-vous">
          <form onSubmit={(e) => e.preventDefault()}>
            <Field label="Patient" icon={UserRound} placeholder="Rechercher un patient" />
            <div className="field">
              <label>Type</label>
              <select className="select" defaultValue="consultation">
                <option value="consultation">Consultation</option>
                <option value="prise-de-sang">Prise de sang</option>
                <option value="examen">Examen</option>
              </select>
            </div>
            <div className="grid-2">
              <Field label="Date" icon={CalendarDays} type="date" />
              <Field label="Heure" icon={Clock} type="time" />
            </div>
            <Field label="Lieu" icon={MapPin} />
            <button className="btn btn-primary btn-block"><Plus size={18} /> Planifier et prévenir le patient</button>
          </form>
        </Card>
        <Card icon={Clock} title="Cette semaine">
          {/* DONNÉES : rendez-vous de la semaine */}
          <EmptyState icon={CalendarDays} title="Aucun rendez-vous" />
        </Card>
      </div>
    </>
  );
}
