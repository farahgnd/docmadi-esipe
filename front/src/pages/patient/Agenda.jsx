import { useEffect, useState } from "react";
import { CalendarDays, CalendarPlus, Clock, History, MapPin, Stethoscope, X, Check } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge, Table } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDateHeure, formatHeure, formatJour, STATUT_RDV } from "../../api/format.js";

/**
 * MES RENDEZ-VOUS (UC14) – le patient choisit un créneau libre ouvert par l'un de ses soignants.
 * La demande reste « En attente » jusqu'à ce que le soignant l'accepte ou la refuse.
 * DONNÉES : GET /api/patient/creneaux -> [{ id, debut, dureeMin, lieu, medecin, specialite }]
 *           GET /api/patient/rendez-vous -> [{ id, date, dureeMin, lieu, motif, statut, medecin }]
 *           POST /api/patient/rendez-vous { creneauId, motif } ; POST /api/patient/rendez-vous/:id/annuler
 */
export default function Agenda() {
  const [creneaux, setCreneaux] = useState(null);
  const [rdvs, setRdvs] = useState(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [choisi, setChoisi] = useState(null);
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);

  const charger = () =>
    Promise.all([apiFetch("/api/patient/creneaux"), apiFetch("/api/patient/rendez-vous")])
      .then(([c, r]) => { setCreneaux(c); setRdvs(r); })
      .catch((e) => setError(e.message));

  useEffect(() => { charger(); }, []);

  const demander = async (e) => {
    e.preventDefault();
    setEnCours(true);
    setError("");
    try {
      await apiFetch("/api/patient/rendez-vous", { method: "POST", body: { creneauId: choisi.id, motif } });
      setInfo(`Demande envoyée à ${choisi.medecin} pour le ${formatDateHeure(choisi.debut)}. Vous serez fixé dès sa réponse.`);
      setChoisi(null);
      setMotif("");
    } catch (err) {
      setError(err.message);
    } finally {
      setEnCours(false);
      charger();
    }
  };

  const annuler = async (id) => {
    if (!window.confirm("Annuler ce rendez-vous ?")) return;
    setError("");
    try {
      await apiFetch(`/api/patient/rendez-vous/${id}/annuler`, { method: "POST" });
      setInfo("Rendez-vous annulé.");
    } catch (err) {
      setError(err.message);
    } finally {
      charger();
    }
  };

  const maintenant = Date.now();
  const aVenir = (rdvs || []).filter((r) => ["demande", "prevu"].includes(r.statut) && new Date(r.date) >= maintenant);
  const historique = (rdvs || []).filter((r) => !aVenir.includes(r));

  // Créneaux libres regroupés par jour.
  const parJour = (creneaux || []).reduce((acc, c) => {
    const jour = formatJour(c.debut);
    (acc[jour] ||= []).push(c);
    return acc;
  }, {});

  const ligneRdv = (r, action) => (
    <tr key={r.id}>
      <td>{formatDateHeure(r.date)}</td>
      <td>{r.medecin}</td>
      <td>{r.lieu || "—"}</td>
      <td>{r.motif || "—"}</td>
      <td><Badge tone={(STATUT_RDV[r.statut] || STATUT_RDV.annule).tone}>{(STATUT_RDV[r.statut] || STATUT_RDV.annule).label}</Badge></td>
      {action && (
        <td>
          <button className="btn btn-secondary" onClick={() => annuler(r.id)}>
            <X size={16} className="icon" /> Annuler
          </button>
        </td>
      )}
    </tr>
  );

  return (
    <>
      <PageHeader icon={CalendarDays} title="Mes rendez-vous" subtitle="Choisissez un créneau proposé par vos soignants." />
      {error && <div className="notice" role="alert">{error}</div>}
      {info && <div className="notice" role="status">{info}</div>}
      {(!creneaux || !rdvs) && !error && <p className="muted">Chargement…</p>}

      {creneaux && rdvs && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card icon={CalendarPlus} title="Prendre rendez-vous">
            {choisi ? (
              <form onSubmit={demander}>
                <p>
                  <strong>{formatDateHeure(choisi.debut)}</strong> ({choisi.dureeMin} min) avec <strong>{choisi.medecin}</strong>
                  {choisi.lieu && <> — {choisi.lieu}</>}
                </p>
                <Field label="Motif (facultatif)" icon={Stethoscope} value={motif} maxLength={255}
                  onChange={(e) => setMotif(e.target.value)} placeholder="Ex. : consultation de suivi" />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-primary" disabled={enCours}>
                    <Check size={18} /> {enCours ? "Envoi…" : "Envoyer la demande"}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setChoisi(null)}>Changer de créneau</button>
                </div>
              </form>
            ) : !creneaux.length ? (
              <EmptyState icon={CalendarDays} title="Aucun créneau disponible"
                text="Vos soignants n'ont pas encore ouvert de créneau. Revenez plus tard ou écrivez-leur." />
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {Object.entries(parJour).map(([jour, liste]) => (
                  <div key={jour}>
                    <h3 style={{ margin: "0 0 8px" }}>{jour}</h3>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {liste.map((c) => (
                        <button key={c.id} className="btn btn-secondary" onClick={() => { setChoisi(c); setInfo(""); }}
                          title={`${c.medecin}${c.lieu ? ` — ${c.lieu}` : ""}`}>
                          <Clock size={16} className="icon" /> {formatHeure(c.debut)} · {c.medecin}
                          {c.lieu && <> <MapPin size={14} className="icon" /> {c.lieu}</>}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card icon={Clock} title={`À venir (${aVenir.length})`}>
            <Table head={["Date", "Soignant", "Lieu", "Motif", "Statut", ""]}
              empty={!aVenir.length && <EmptyState icon={CalendarDays} title="Aucun rendez-vous" text="Vos prochains rendez-vous s'afficheront ici." />}>
              {aVenir.map((r) => ligneRdv(r, true))}
            </Table>
          </Card>

          <Card icon={History} title="Historique">
            <Table head={["Date", "Soignant", "Lieu", "Motif", "Statut"]}
              empty={!historique.length && <EmptyState icon={History} title="Aucun historique" />}>
              {historique.map((r) => ligneRdv(r, false))}
            </Table>
          </Card>
        </div>
      )}
    </>
  );
}
