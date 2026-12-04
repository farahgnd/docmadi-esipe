import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CalendarPlus, Clock, MapPin, Inbox, CalendarCheck, Check, X, Trash2, Plus } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge, Table } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDateHeure } from "../../api/format.js";

/**
 * AGENDA SOIGNANT (UC39)
 * Le soignant ouvre des créneaux libres ; ses patients en choisissent un ;
 * il accepte ou refuse chaque demande (un refus libère le créneau).
 * DONNÉES : GET/POST /api/soignant/creneaux ; DELETE /api/soignant/creneaux/:id
 *           GET /api/soignant/rendez-vous ; POST /api/soignant/rendez-vous/:id/accepter | /refuser
 */
export default function CaregiverAgenda() {
  const [creneaux, setCreneaux] = useState(null);
  const [rdvs, setRdvs] = useState(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [enCours, setEnCours] = useState(null);
  const [form, setForm] = useState({ date: "", heure: "", dureeMin: "30", lieu: "" });

  const charger = () =>
    Promise.all([apiFetch("/api/soignant/creneaux"), apiFetch("/api/soignant/rendez-vous")])
      .then(([c, r]) => { setCreneaux(c); setRdvs(r); })
      .catch((e) => setError(e.message));

  useEffect(() => { charger(); }, []);

  const agir = async (cle, appel, message) => {
    setEnCours(cle);
    setError("");
    setInfo("");
    try {
      await appel();
      setInfo(message);
    } catch (e) {
      setError(e.message);
    } finally {
      setEnCours(null);
      charger();
    }
  };

  const ouvrir = (e) => {
    e.preventDefault();
    if (!form.date || !form.heure) return setError("Indiquez la date et l'heure du créneau.");
    const debut = new Date(`${form.date}T${form.heure}`); // heure locale du soignant
    return agir("creer", async () => {
      await apiFetch("/api/soignant/creneaux", {
        method: "POST",
        body: { debut: debut.toISOString(), dureeMin: Number(form.dureeMin), lieu: form.lieu },
      });
      setForm((f) => ({ ...f, heure: "" }));
    }, `Créneau ouvert le ${formatDateHeure(debut)}.`);
  };

  const repondre = (r, decision) =>
    agir(`${decision}-${r.id}`,
      () => apiFetch(`/api/soignant/rendez-vous/${r.id}/${decision}`, { method: "POST" }),
      decision === "accepter"
        ? `Rendez-vous avec ${r.patient} confirmé.`
        : `Demande de ${r.patient} refusée : le créneau est de nouveau libre.`);

  const supprimer = (c) =>
    agir(`suppr-${c.id}`, () => apiFetch(`/api/soignant/creneaux/${c.id}`, { method: "DELETE" }), "Créneau supprimé.");

  const demandes = (rdvs || []).filter((r) => r.statut === "demande");
  const confirmes = (rdvs || []).filter((r) => r.statut === "prevu");
  const lienPatient = (id, nom) => <Link to={`/soignant/patients/${id}`} style={{ textDecoration: "underline" }}>{nom}</Link>;
  const maj = (cle) => (e) => setForm((f) => ({ ...f, [cle]: e.target.value }));

  const etatCreneau = (c) => {
    if (!c.rdv) return <Badge tone="grey">Libre</Badge>;
    return c.rdv.statut === "demande"
      ? <><Badge tone="cyan">Demandé</Badge> {lienPatient(c.rdv.patientId, c.rdv.patient)}</>
      : <><Badge tone="navy">Réservé</Badge> {lienPatient(c.rdv.patientId, c.rdv.patient)}</>;
  };

  return (
    <>
      <PageHeader icon={CalendarDays} title="Agenda"
        subtitle={rdvs ? `${demandes.length} demande(s) à valider, ${confirmes.length} rendez-vous confirmé(s).` : "Ouvrez des créneaux, vos patients les réservent."} />
      {error && <div className="notice" role="alert">{error}</div>}
      {info && <div className="notice" role="status">{info}</div>}
      {(!creneaux || !rdvs) && !error && <p className="muted">Chargement…</p>}

      {creneaux && rdvs && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card icon={Inbox} title={`Demandes à valider (${demandes.length})`}>
            <Table head={["Patient", "Date", "Motif", ""]}
              empty={!demandes.length && <EmptyState icon={Inbox} title="Aucune demande en attente" />}>
              {demandes.map((r) => (
                <tr key={r.id}>
                  <td>{lienPatient(r.patientId, r.patient)}</td>
                  <td>{formatDateHeure(r.date)}{r.dureeMin ? ` (${r.dureeMin} min)` : ""}</td>
                  <td>{r.motif || "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn btn-primary" onClick={() => repondre(r, "accepter")} disabled={!!enCours}>
                      <Check size={16} /> {enCours === `accepter-${r.id}` ? "…" : "Accepter"}
                    </button>{" "}
                    <button className="btn btn-secondary" onClick={() => repondre(r, "refuser")} disabled={!!enCours}>
                      <X size={16} className="icon" /> {enCours === `refuser-${r.id}` ? "…" : "Refuser"}
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>

          <Card icon={CalendarCheck} title={`Rendez-vous confirmés (${confirmes.length})`}>
            <Table head={["Date", "Patient", "Lieu", "Motif"]}
              empty={!confirmes.length && <EmptyState icon={CalendarCheck} title="Aucun rendez-vous à venir" />}>
              {confirmes.map((r) => (
                <tr key={r.id}>
                  <td>{formatDateHeure(r.date)}</td>
                  <td>{lienPatient(r.patientId, r.patient)}</td>
                  <td>{r.lieu || "—"}</td>
                  <td>{r.motif || "—"}</td>
                </tr>
              ))}
            </Table>
          </Card>

          <div className="grid-2" style={{ gap: 16 }}>
            <Card icon={CalendarPlus} title="Ouvrir un créneau">
              <form onSubmit={ouvrir}>
                <div className="grid-2">
                  <Field label="Date" icon={CalendarDays} type="date" value={form.date} onChange={maj("date")} required />
                  <Field label="Heure" icon={Clock} type="time" value={form.heure} onChange={maj("heure")} required />
                </div>
                <div className="field">
                  <label htmlFor="duree">Durée</label>
                  <select id="duree" className="select" value={form.dureeMin} onChange={maj("dureeMin")}>
                    {[15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
                  </select>
                </div>
                <Field label="Lieu (facultatif)" icon={MapPin} value={form.lieu} onChange={maj("lieu")} maxLength={150}
                  placeholder="Ex. : Hôpital Henri-Mondor, bureau 12" />
                <button className="btn btn-primary btn-block" disabled={enCours === "creer"}>
                  <Plus size={18} /> {enCours === "creer" ? "Ouverture…" : "Ouvrir ce créneau"}
                </button>
              </form>
            </Card>

            <Card icon={Clock} title={`Mes créneaux à venir (${creneaux.length})`}>
              <Table head={["Date", "Durée", "État", ""]}
                empty={!creneaux.length && <EmptyState icon={Clock} title="Aucun créneau ouvert" text="Vos patients ne peuvent pas encore prendre rendez-vous." />}>
                {creneaux.map((c) => (
                  <tr key={c.id}>
                    <td>{formatDateHeure(c.debut)}{c.lieu && <div className="hint">{c.lieu}</div>}</td>
                    <td>{c.dureeMin} min</td>
                    <td>{etatCreneau(c)}</td>
                    <td>
                      {!c.rdv && (
                        <button className="btn btn-secondary" onClick={() => supprimer(c)} disabled={!!enCours}
                          aria-label={`Supprimer le créneau du ${formatDateHeure(c.debut)}`}>
                          <Trash2 size={16} className="icon" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
