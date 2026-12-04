import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, BellRing, TriangleAlert, CalendarClock, CheckCheck, ChevronRight } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDateHeure } from "../../api/format.js";

/**
 * NOTIFICATIONS (UC15 rappels, UC16 alertes) — contrat P12 à P14
 * API : GET /api/patient/notifications ; POST /api/patient/notifications/:id/lue ; POST /api/patient/notifications/tout-lire
 * Cliquer une notification la marque comme lue et ouvre la page concernée.
 */
function Liste({ items, icon: Icon, vide, texteVide, ouvrir }) {
  if (!items.length) return <EmptyState icon={Icon} title={vide} text={texteVide} />;
  return (
    <ul className="conv-list" style={{ maxHeight: "none" }}>
      {items.map((n) => (
        <li key={n.id}>
          <button type="button" className={`conv${n.lu ? "" : " conv-active"}`} onClick={() => ouvrir(n)}>
            <span className="conv-head">
              <b>{n.titre}</b>
              {!n.lu ? <Badge tone="gold">Nouveau</Badge> : n.lien && <ChevronRight size={16} />}
            </span>
            {n.texte && <span>{n.texte}</span>}
            <span className="hint">{formatDateHeure(n.date)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Notifications() {
  const [notifs, setNotifs] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    apiFetch("/api/patient/notifications").then(setNotifs).catch((e) => setError(e.message));
  }, []);

  const ouvrir = async (n) => {
    if (!n.lu) {
      await apiFetch(`/api/patient/notifications/${n.id}/lue`, { method: "POST" }).catch(() => {});
      setNotifs((ns) => ns.map((x) => (x.id === n.id ? { ...x, lu: true } : x)));
    }
    if (n.lien) navigate(n.lien);
  };

  const toutLire = async () => {
    setError("");
    try {
      await apiFetch("/api/patient/notifications/tout-lire", { method: "POST" });
      setNotifs((ns) => ns.map((x) => ({ ...x, lu: true })));
    } catch (e) {
      setError(e.message);
    }
  };

  const nonLues = (notifs || []).filter((n) => !n.lu).length;
  return (
    <>
      <PageHeader icon={Bell} title="Notifications" subtitle="Vos rappels et vos alertes."
        action={nonLues > 0 && (
          <button type="button" className="btn btn-secondary" onClick={toutLire}><CheckCheck size={18} className="icon" /> Tout marquer comme lu</button>
        )} />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      {!notifs ? <p>Chargement…</p> : (
        <div className="cards">
          <Card icon={TriangleAlert} title="Alertes">
            <Liste items={notifs.filter((n) => n.type === "alerte")} icon={TriangleAlert} ouvrir={ouvrir}
              vide="Aucune alerte" texteVide="Vous serez prévenu(e) en cas de valeur anormale." />
          </Card>
          <Card icon={CalendarClock} title="Rappels">
            <Liste items={notifs.filter((n) => n.type === "rappel")} icon={BellRing} ouvrir={ouvrir}
              vide="Aucun rappel" texteVide="Médicaments, saisie du jour, rendez-vous, messages." />
          </Card>
        </div>
      )}
    </>
  );
}
