import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard, Users, Stethoscope, UserRound, Activity, TriangleAlert, Mail, ShieldCheck,
  DatabaseBackup, ScrollText, UserPlus, LineChart, ClipboardList,
} from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { PageHeader, Card, Stat, EmptyState, Table, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDateHeure, libelleAction } from "../../api/format.js";

/**
 * TABLEAU DE BORD ADMIN – statistiques d'utilisation (UC49) — contrat AD12
 * API : GET /api/admin/stats -> compteurs agrégés, séries de 30 jours, 5 derniers événements du journal.
 * Couleur des barres : même palette validée que les courbes patient (Results.jsx).
 */
const SERIE = "#257de0";
const TEXTE = "#172a3a";
const GRILLE = "#e6e8ee";

const jourCourt = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const jourLong = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const nombre = (v) => (typeof v === "number" ? v.toLocaleString("fr-FR") : "—");

// Barres par jour (une seule série : pas de légende, le titre de la carte la nomme).
function ParJour({ points, cle, unite }) {
  if (!points) return <p>Chargement…</p>;
  const total = points.reduce((t, p) => t + p[cle], 0);
  if (!total) return <EmptyState icon={Activity} title="Rien sur 30 jours" />;
  return (
    <>
      <div style={{ width: "100%", height: 220 }} role="img" aria-label={`${total} ${unite} sur 30 jours`}>
        <ResponsiveContainer>
          <BarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barCategoryGap={2}>
            <CartesianGrid stroke={GRILLE} vertical={false} />
            <XAxis dataKey="date" tickFormatter={jourCourt} tick={{ fill: TEXTE, fontSize: 12 }} stroke={GRILLE} minTickGap={24} />
            <YAxis allowDecimals={false} tick={{ fill: TEXTE, fontSize: 12 }} stroke={GRILLE} width={40} />
            <Tooltip labelFormatter={jourLong} formatter={(v) => [`${nombre(v)} ${unite}`, ""]} separator=""
              contentStyle={{ borderRadius: 12, color: TEXTE }} cursor={{ fill: GRILLE, opacity: 0.6 }} />
            <Bar dataKey={cle} fill={SERIE} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details style={{ marginTop: 8 }}>
        <summary>Voir les valeurs ({nombre(total)} {unite} sur 30 jours)</summary>
        <div style={{ marginTop: 8 }}>
          <Table head={["Jour", unite.charAt(0).toUpperCase() + unite.slice(1)]}>
            {points.filter((p) => p[cle]).reverse().map((p) => (
              <tr key={p.date}><td>{jourLong(p.date)}</td><td>{nombre(p[cle])}</td></tr>
            ))}
          </Table>
        </div>
      </details>
    </>
  );
}

export default function AdminDashboard() {
  const [s, setS] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/admin/stats").then(setS).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <PageHeader
        icon={LayoutDashboard}
        title="Administration"
        subtitle="Vue d'ensemble de la plateforme."
        action={<Link to="/admin/utilisateurs/nouveau" className="btn btn-primary"><UserPlus size={18} /> Créer un compte</Link>}
      />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}

      <div className="stats">
        <Stat icon={UserRound} label="Patients" value={nombre(s?.patients)} />
        <Stat icon={Stethoscope} label="Soignants" value={nombre(s?.soignants)} />
        <Stat icon={Activity} label="Actifs (7 jours)" value={nombre(s?.actifs7j)} hint="comptes connectés" />
        <Stat icon={ClipboardList} label="Saisies (7 jours)" value={nombre(s?.saisies7j)} />
        <Stat icon={TriangleAlert} label="Alertes ouvertes" value={nombre(s?.alertesOuvertes)} />
        <Stat icon={Mail} label="Invitations en attente" value={nombre(s?.invitationsEnAttente)} />
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <Card icon={LineChart} title="Connexions par jour">
          <ParJour points={s?.connexionsParJour} cle="connexions" unite="connexions" />
        </Card>
        <Card icon={Activity} title="Saisies patients par jour">
          <ParJour points={s?.saisiesParJour} cle="saisies" unite="saisies" />
        </Card>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <Card icon={ShieldCheck} title="Sécurité & conformité">
          {/* GET /api/admin/securite/etat (AD15, A8) pas encore disponible : on n'affiche que ce qui est sûr. */}
          <ul className="status-list">
            <li><Users size={18} className="icon" /> Double authentification <span className="hint">code par e-mail à chaque connexion, pour tous les comptes</span></li>
            <li><ScrollText size={18} className="icon" /> Journal des accès <span className="hint">actif (connexions, dossiers, modifications)</span></li>
            <li><DatabaseBackup size={18} className="icon" /> Dernière sauvegarde chiffrée <span className="hint">suivi à venir</span></li>
          </ul>
          <Link to="/admin/securite" className="btn btn-secondary">Paramètres de sécurité</Link>
        </Card>
        <Card icon={ScrollText} title="Derniers événements" action={<Link to="/admin/journaux" className="btn-link">Tout voir</Link>}>
          {!s ? <p>Chargement…</p> : !s.derniersEvenements.length ? <EmptyState icon={ScrollText} title="Aucun événement" /> : (
            <ul className="status-list">
              {s.derniersEvenements.map((e, i) => (
                <li key={i}>
                  <Badge tone={e.statut === "succes" ? "grey" : "gold"}>{libelleAction(e.action)}{e.statut !== "succes" ? " · échec" : ""}</Badge>
                  <span>{e.utilisateur || "Identifiant inconnu"}</span>
                  <span className="hint">{formatDateHeure(e.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
