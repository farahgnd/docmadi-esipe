import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard, HeartPulse, CalendarDays, BellRing, Siren, Pill, ClipboardPlus, MessageCircle, Phone,
  TriangleAlert, CircleCheck, CircleHelp, CircleAlert,
} from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * TABLEAU DE BORD (UC07) + bouton urgence (UC29)
 * API : GET /api/patient/tableau-de-bord (une seule requête pour tout l'écran)
 */
const ETATS = {
  ok: { icon: CircleCheck, libelle: "Tout va bien", tone: "cyan" },
  a_surveiller: { icon: CircleAlert, libelle: "À surveiller", tone: "gold" },
  alerte: { icon: TriangleAlert, libelle: "Alerte", tone: "navy" },
  inconnu: { icon: CircleHelp, libelle: "Pas encore analysé", tone: "grey" },
};
const NIVEAU_ALERTE = { critique: ["navy", "Important"], attention: ["gold", "À surveiller"], info: ["grey", "Info"] };
const dateRdv = (d) => new Date(d).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/patient/tableau-de-bord").then(setData).catch((e) => setError(e.message));
  }, []);

  const etat = data ? ETATS[data.etatDuJour.niveau] || ETATS.inconnu : null;

  return (
    <>
      <PageHeader icon={LayoutDashboard} title={data?.prenom ? `Bonjour, ${data.prenom}` : "Bonjour"} subtitle="Voici votre suivi du jour." />

      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}

      {/* UC29 : numéros d'urgence et conduite à tenir (contenu à fournir par l'équipe médicale) */}
      <Card icon={Siren} title="Urgence" className="card-urgent">
        <p>En cas de symptôme grave, appelez immédiatement le 15 (SAMU).</p>
        <a href="tel:15" className="btn btn-dark"
          onClick={() => apiFetch("/api/patient/urgence", { method: "POST" }).catch(() => {})}><Phone size={18} /> Appeler le 15</a>
      </Card>

      {data && !data.saisieDuJour && (
        <div className="notice" style={{ marginTop: 16 }}>
          <ClipboardPlus size={18} className="icon" /> Vous n'avez pas encore fait votre saisie aujourd'hui.{" "}
          <Link to="/patient/saisie">Saisir mes données</Link>
        </div>
      )}

      <div className="cards" style={{ marginTop: 16 }}>
        <Card icon={HeartPulse} title="État du jour">
          {!data ? <p>Chargement…</p> : (
            <>
              <p style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <etat.icon size={22} /> <Badge tone={etat.tone}>{etat.libelle}</Badge>
              </p>
              <p>{data.etatDuJour.message}</p>
            </>
          )}
        </Card>
        <Card icon={CalendarDays} title="Prochains rendez-vous">
          {!data ? <p>Chargement…</p> : !data.prochainsRdv.length ? <EmptyState icon={CalendarDays} title="Aucun rendez-vous" /> : (
            <ul style={{ paddingLeft: 18, margin: 0, display: "grid", gap: 8 }}>
              {data.prochainsRdv.map((r) => (
                <li key={r.id}>
                  <b>{dateRdv(r.date)}</b> — {r.medecin}{r.lieu ? `, ${r.lieu}` : ""}{" "}
                  {r.statut === "demande" && <Badge tone="gold">En attente</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card icon={BellRing} title="Alertes">
          {!data ? <p>Chargement…</p> : !data.alertes.length ? <EmptyState icon={BellRing} title="Aucune alerte" /> : (
            <ul style={{ paddingLeft: 18, margin: 0, display: "grid", gap: 8 }}>
              {data.alertes.map((a) => {
                const [tone, libelle] = NIVEAU_ALERTE[a.niveau] || NIVEAU_ALERTE.info;
                return (
                  <li key={a.id}>
                    <Badge tone={tone}>{libelle}</Badge> {a.message}{" "}
                    <span style={{ opacity: 0.7 }}>({new Date(a.date).toLocaleDateString("fr-FR")})</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Actions rapides">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link to="/patient/saisie" className="btn btn-primary"><ClipboardPlus size={18} /> Saisir mes données</Link>
          <Link to="/patient/traitement" className="btn btn-secondary">
            <Pill size={18} className="icon" /> Mes médicaments{data?.prisesDuJour?.prevues ? ` (${data.prisesDuJour.prises} / ${data.prisesDuJour.prevues} pris)` : ""}
          </Link>
          <Link to="/patient/messagerie" className="btn btn-secondary">
            <MessageCircle size={18} className="icon" /> Poser une question{data?.messagesNonLus ? ` (${data.messagesNonLus})` : ""}
          </Link>
          <Link to="/patient/notifications" className="btn btn-secondary">
            <BellRing size={18} className="icon" /> Notifications{data?.notificationsNonLues ? ` (${data.notificationsNonLues} non lues)` : ""}
          </Link>
        </div>
      </Card>
    </>
  );
}
