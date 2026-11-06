import { useParams, Link } from "react-router-dom";
import { FolderHeart, ArrowLeft, LineChart, Pill, Stethoscope } from "lucide-react";
import { PageHeader, Card, EmptyState, ChartPlaceholder } from "../../components/Ui.jsx";

/**
 * DOSSIER DE SUIVI D'UN PATIENT (UC33)
 * DONNÉES : GET /api/soignant/patients/:id (profil, mesures, symptômes, traitement)
 */
export default function PatientFile() {
  const { id } = useParams();
  return (
    <>
      <PageHeader
        icon={FolderHeart}
        title="Dossier patient"
        subtitle={`Patient n° ${id}`}
        action={<Link to="/soignant/patients" className="btn btn-secondary"><ArrowLeft size={18} className="icon" /> Retour</Link>}
      />
      <div className="cards">
        <Card icon={LineChart} title="Évolution des mesures"><ChartPlaceholder icon={LineChart} label="Graphiques du patient" /></Card>
        <Card icon={Stethoscope} title="Symptômes saisis"><EmptyState icon={Stethoscope} title="Aucun symptôme" /></Card>
        <Card icon={Pill} title="Traitement"><EmptyState icon={Pill} title="Aucun médicament" /></Card>
      </div>
    </>
  );
}
