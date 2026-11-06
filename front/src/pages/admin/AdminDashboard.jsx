import { Link } from "react-router-dom";
import {
  LayoutDashboard, Users, Stethoscope, UserRound, Activity, TriangleAlert, Mail, ShieldCheck,
  DatabaseBackup, ScrollText, UserPlus, LineChart,
} from "lucide-react";
import { PageHeader, Card, Stat, ChartPlaceholder, EmptyState } from "../../components/Ui.jsx";

/**
 * TABLEAU DE BORD ADMIN – statistiques d'utilisation (UC49)
 * DONNÉES : GET /api/admin/stats -> { patients, soignants, actifs7j, saisies7j, alertesOuvertes, invitationsEnAttente }
 */
export default function AdminDashboard() {
  return (
    <>
      <PageHeader
        icon={LayoutDashboard}
        title="Administration"
        subtitle="Vue d'ensemble de la plateforme."
        action={<Link to="/admin/utilisateurs/nouveau" className="btn btn-primary"><UserPlus size={18} /> Créer un compte</Link>}
      />

      <div className="stats">
        {/* DONNÉES : remplacer value="—" par les chiffres de l'API */}
        <Stat icon={UserRound} label="Patients" />
        <Stat icon={Stethoscope} label="Soignants" />
        <Stat icon={Activity} label="Actifs (7 jours)" />
        <Stat icon={TriangleAlert} label="Alertes ouvertes" />
        <Stat icon={Mail} label="Invitations en attente" />
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <Card icon={LineChart} title="Connexions par jour">
          {/* DONNÉES : série { date, connexions } sur 30 jours */}
          <ChartPlaceholder icon={LineChart} label="Graphique des connexions" />
        </Card>
        <Card icon={Activity} title="Saisies patients par jour">
          {/* DONNÉES : série { date, saisies } sur 30 jours */}
          <ChartPlaceholder icon={Activity} label="Graphique des saisies" />
        </Card>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <Card icon={ShieldCheck} title="Sécurité & conformité">
          {/* DONNÉES : GET /api/admin/securite/etat */}
          <ul className="status-list">
            <li><DatabaseBackup size={18} className="icon" /> Dernière sauvegarde chiffrée <span className="hint">—</span></li>
            <li><ShieldCheck size={18} className="icon" /> Hébergement HDS <span className="hint">—</span></li>
            <li><Users size={18} className="icon" /> Comptes sans double authentification <span className="hint">—</span></li>
          </ul>
          <Link to="/admin/securite" className="btn btn-secondary">Paramètres de sécurité</Link>
        </Card>
        <Card icon={ScrollText} title="Derniers événements" action={<Link to="/admin/journaux" className="btn-link">Tout voir</Link>}>
          {/* DONNÉES : 5 derniers événements du journal d'accès */}
          <EmptyState icon={ScrollText} title="Aucun événement" />
        </Card>
      </div>
    </>
  );
}
