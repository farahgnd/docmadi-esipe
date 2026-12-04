import { useEffect, useState } from "react";
import { Pill, CheckCircle2, Clock, TriangleAlert, Undo2 } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * TRAITEMENT (UC12) + confirmation de prise (UC13)
 * API : GET  /api/patient/traitements -> médicaments en cours et prises du jour
 *       POST /api/patient/prises/:id { prise } -> « J'ai pris » (prise: false pour annuler une erreur)
 */
const heure = (d) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const AVANCE_MS = 2 * 3600 * 1000; // l'API refuse une confirmation plus de 2 h avant l'heure prévue

export default function Treatment() {
  const [traitements, setTraitements] = useState(null);
  const [error, setError] = useState("");
  const [enCours, setEnCours] = useState(null);

  useEffect(() => {
    apiFetch("/api/patient/traitements").then(setTraitements).catch((e) => setError(e.message));
  }, []);

  const confirmer = async (id, prise) => {
    setError("");
    setEnCours(id);
    try {
      const r = await apiFetch(`/api/patient/prises/${id}`, { method: "POST", body: { prise } });
      setTraitements((ts) => ts.map((t) => ({
        ...t,
        prisesDuJour: t.prisesDuJour.map((p) => (p.id === id ? { ...p, prise: r.prise, priseLe: r.priseLe } : p)),
      })));
    } catch (err) {
      setError(err.message);
    } finally {
      setEnCours(null);
    }
  };

  const prises = (traitements || []).flatMap((t) => t.prisesDuJour);
  const faites = prises.filter((p) => p.prise).length;

  return (
    <>
      <PageHeader icon={Pill} title="Mon traitement" subtitle="Vos médicaments et leurs horaires." />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}

      <Card icon={Clock} title={prises.length ? `Prises du jour · ${faites} / ${prises.length}` : "Prises du jour"}>
        {!traitements ? <p>Chargement…</p> : !traitements.length ? (
          <EmptyState icon={Pill} title="Aucun médicament" text="Votre traitement s'affichera ici." />
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {traitements.map((t) => (
              <div key={t.medicamentId} className="card" style={{ marginBottom: 0 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: t.prisesDuJour.length ? 12 : 0 }}>
                  <Pill className="icon" />
                  <div>
                    <div><b>{t.nom}</b>{t.forme ? ` · ${t.forme}` : ""}</div>
                    <div className="hint">
                      {[t.posologie || "Dose selon votre ordonnance", t.frequence].filter(Boolean).join(" · ")}
                      {" — "}prescrit par {t.prescripteur}
                    </div>
                  </div>
                </div>
                {!t.prisesDuJour.length && <p className="hint">Pas de prise à confirmer aujourd'hui (traitement donné à l'hôpital, par exemple).</p>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {t.prisesDuJour.map((p) => {
                    const tropTot = new Date(p.heurePrevue).getTime() - Date.now() > AVANCE_MS;
                    return p.prise ? (
                      <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Badge tone="cyan"><CheckCircle2 size={14} /> {heure(p.heurePrevue)} : pris à {heure(p.priseLe)}</Badge>
                        <button type="button" className="btn-link" disabled={enCours === p.id} onClick={() => confirmer(p.id, false)}>
                          <Undo2 size={14} /> Annuler
                        </button>
                      </div>
                    ) : (
                      <button key={p.id} type="button" className="btn btn-primary" disabled={tropTot || enCours === p.id}
                        title={tropTot ? "Vous pourrez confirmer cette prise 2 h avant l'heure prévue." : undefined}
                        style={{ opacity: tropTot ? 0.5 : 1 }} onClick={() => confirmer(p.id, true)}>
                        <CheckCircle2 size={18} /> {heure(p.heurePrevue)} : j'ai pris
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
