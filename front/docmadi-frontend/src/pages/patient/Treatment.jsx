import { Pill, CheckCircle2, Clock } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * TRAITEMENT (UC12) + confirmation de prise (UC13)
 * DONNÉES : GET /api/patient/treatments -> liste { nom, posologie, horaire, prisAujourdhui }
 * Pour chaque médicament, afficher une ligne comme dans l'exemple ci-dessous :
 *
 * <div className="card" key={med.id} style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}}>
 *   <div style={{display:"flex", gap:12, alignItems:"center"}}>
 *     <Pill className="icon" /> <div><div>{med.nom}</div><div className="hint">{med.posologie}</div></div>
 *   </div>
 *   <button className="btn btn-primary"><CheckCircle2 size={18} /> J'ai pris</button>   // POST /api/patient/treatments/:id/intake
 * </div>
 */
export default function Treatment() {
  return (
    <>
      <PageHeader icon={Pill} title="Mon traitement" subtitle="Vos médicaments et leurs horaires." />
      <Card icon={Clock} title="Prises du jour">
        <EmptyState icon={Pill} title="Aucun médicament" text="Votre traitement s'affichera ici." />
      </Card>
    </>
  );
}
