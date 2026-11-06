import { Link } from "react-router-dom";
import { LayoutDashboard, HeartPulse, CalendarDays, BellRing, Siren, Pill, ClipboardPlus, MessageCircle, Phone } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/** TABLEAU DE BORD (UC07) + bouton urgence (UC29) */
export default function Dashboard() {
  return (
    <>
      {/* DONNÉES : prénom du patient */}
      <PageHeader icon={LayoutDashboard} title="Bonjour, Prénom" subtitle="Voici votre suivi du jour." />

      {/* UC29 : numéros d'urgence et conduite à tenir (contenu à fournir par l'équipe médicale) */}
      <Card icon={Siren} title="Urgence" className="card-urgent">
        <p>En cas de symptôme grave, appelez immédiatement le 15 (SAMU).</p>
        <a href="tel:15" className="btn btn-dark"><Phone size={18} /> Appeler le 15</a>
      </Card>

      <div className="cards" style={{ marginTop: 16 }}>
        <Card icon={HeartPulse} title="État du jour">
          {/* DONNÉES : statut du jour calculé à partir des saisies (OK / à surveiller / alerte) */}
          <EmptyState icon={HeartPulse} title="Aucune donnée" text="Votre état du jour s'affichera ici." />
        </Card>
        <Card icon={CalendarDays} title="Prochains rendez-vous">
          {/* DONNÉES : liste des rendez-vous (date, lieu, médecin) */}
          <EmptyState icon={CalendarDays} title="Aucun rendez-vous" />
        </Card>
        <Card icon={BellRing} title="Alertes">
          {/* DONNÉES : alertes actives du patient */}
          <EmptyState icon={BellRing} title="Aucune alerte" />
        </Card>
      </div>

      <Card title="Actions rapides">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link to="/patient/saisie" className="btn btn-primary"><ClipboardPlus size={18} /> Saisir mes données</Link>
          <Link to="/patient/traitement" className="btn btn-secondary"><Pill size={18} className="icon" /> Mes médicaments</Link>
          <Link to="/patient/messagerie" className="btn btn-secondary"><MessageCircle size={18} className="icon" /> Poser une question</Link>
        </div>
      </Card>
    </>
  );
}
