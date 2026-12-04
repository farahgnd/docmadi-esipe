import { useEffect, useState } from "react";
import { ScrollText, Search, Download, CalendarDays, TriangleAlert, ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, Card, EmptyState, Table, Badge } from "../../components/Ui.jsx";
import { apiFetch, apiDownload } from "../../api/client.js";
import { formatDateHeure, libelleAction } from "../../api/format.js";

/**
 * JOURNAUX D'ACCÈS – traçabilité (UC50) — contrat AD10, AD11
 *   GET /api/admin/journaux?du&au&type&q&page&parPage -> { total, page, parPage, elements: [...] }
 *   GET /api/admin/journaux/export.csv (mêmes filtres) -> fichier CSV (l'export est lui-même journalisé)
 */
const TYPES = [
  ["", "Toutes les actions"],
  ["connexion", "Connexion"],
  ["echec_connexion", "Échec de connexion"],
  ["consultation_dossier", "Consultation dossier"],
  ["modification", "Modification"],
  ["export", "Export"],
];
const ROLE = { patient: "Patient", soignant: "Soignant", admin: "Administrateur" };
const PAR_PAGE = 50;
const jourParis = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

export default function AuditLogs() {
  const [filtres, setFiltres] = useState(() => ({
    q: "", type: "", du: jourParis(new Date(Date.now() - 6 * 86400000)), au: jourParis(new Date()),
  }));
  const [recherche, setRecherche] = useState(""); // texte tapé, appliqué après une courte pause
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [export_, setExport] = useState(false);

  // Recherche appliquée 300 ms après la dernière frappe.
  useEffect(() => {
    const t = setTimeout(() => setFiltres((f) => (f.q === recherche.trim() ? f : { ...f, q: recherche.trim() })), 300);
    return () => clearTimeout(t);
  }, [recherche]);
  useEffect(() => setPage(1), [filtres]);

  const params = () => {
    const p = new URLSearchParams();
    Object.entries(filtres).forEach(([k, v]) => v && p.set(k, v));
    return p;
  };

  useEffect(() => {
    let actif = true;
    const p = params();
    p.set("page", page);
    p.set("parPage", PAR_PAGE);
    setError("");
    apiFetch(`/api/admin/journaux?${p}`)
      .then((d) => actif && setData(d))
      .catch((e) => actif && (setError(e.message), setData({ total: 0, elements: [] })));
    return () => { actif = false; };
  }, [filtres, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const exporter = async () => {
    setError("");
    setExport(true);
    try {
      await apiDownload(`/api/admin/journaux/export.csv?${params()}`, "journaux.csv");
    } catch (e) {
      setError(e.message);
    } finally {
      setExport(false);
    }
  };

  const set = (k) => (e) => setFiltres({ ...filtres, [k]: e.target.value });
  const pages = data ? Math.max(1, Math.ceil(data.total / PAR_PAGE)) : 1;

  return (
    <>
      <PageHeader
        icon={ScrollText}
        title="Journaux d'accès"
        subtitle="Traçabilité des connexions et des accès aux données (exigence HDS)."
        action={(
          <button type="button" className="btn btn-secondary" onClick={exporter} disabled={export_ || !data?.total}>
            <Download size={18} className="icon" /> {export_ ? "Export…" : "Exporter CSV"}
          </button>
        )}
      />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}

      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Nom, e-mail, adresse IP…" value={recherche}
            onChange={(e) => setRecherche(e.target.value)} maxLength={100} aria-label="Rechercher" />
        </div>
        <select className="select" value={filtres.type} onChange={set("type")} aria-label="Type d'action">
          {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <div className="input-wrap" style={{ flex: "0 0 auto", minWidth: 0 }}>
          <CalendarDays size={18} className="icon" />
          <input className="input" type="date" aria-label="Du" value={filtres.du} max={filtres.au} onChange={set("du")} />
        </div>
        <div className="input-wrap" style={{ flex: "0 0 auto", minWidth: 0 }}>
          <CalendarDays size={18} className="icon" />
          <input className="input" type="date" aria-label="Au" value={filtres.au} min={filtres.du} onChange={set("au")} />
        </div>
      </div>

      <Card title={data ? `${data.total.toLocaleString("fr-FR")} événement(s)` : "Chargement…"}>
        <Table
          head={["Date", "Utilisateur", "Action", "Cible", "Adresse IP"]}
          empty={data && !data.elements.length
            ? <EmptyState icon={ScrollText} title="Aucun événement" text="Aucun accès ne correspond à ces filtres." />
            : null}
        >
          {data?.elements.map((l) => (
            <tr key={l.id}>
              <td>{formatDateHeure(l.date)}</td>
              <td>
                {l.utilisateur || <span className="hint">Identifiant inconnu</span>}
                {l.email && <div className="hint">{l.email}{l.role ? ` · ${ROLE[l.role]}` : ""}</div>}
              </td>
              <td>
                <Badge tone={l.statut === "succes" ? "grey" : "gold"}>
                  {libelleAction(l.action)}{l.statut !== "succes" ? ` · ${l.statut === "echec" ? "échec" : "refusé"}` : ""}
                </Badge>
              </td>
              <td><code style={{ fontSize: 12 }}>{l.cible || "—"}</code></td>
              <td>{l.ip || "—"}</td>
            </tr>
          ))}
        </Table>
        {pages > 1 && (
          <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "flex-end", marginTop: 12 }}>
            <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={18} /> Précédent
            </button>
            <span className="hint">Page {page} / {pages}</span>
            <button type="button" className="btn btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Suivant <ChevronRight size={18} />
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
