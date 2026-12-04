import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { FolderHeart, ArrowLeft, LineChart, Pill, Stethoscope, UserRound, FlaskConical, HeartPulse } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDate, libelle, ANALYSES, MESURES } from "../../api/format.js";

/**
 * DOSSIER DE SUIVI D'UN PATIENT (UC33)
 * DONNÉES : GET /api/soignant/patients/:id (profil, mesures, symptômes, traitement)
 */
export default function PatientFile() {
  const { id } = useParams();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setD(null);
    apiFetch(`/api/soignant/patients/${encodeURIComponent(id)}`).then(setD).catch((e) => setError(e.message));
  }, [id]);

  const retour = <Link to="/soignant/patients" className="btn btn-secondary"><ArrowLeft size={18} className="icon" /> Retour</Link>;
  if (error) return (<><PageHeader icon={FolderHeart} title="Dossier patient" showBack={false} action={retour} /><div className="notice" role="alert">{error}</div></>);
  if (!d) return (<><PageHeader icon={FolderHeart} title="Dossier patient" showBack={false} action={retour} /><p className="muted">Chargement…</p></>);

  const p = d.profil;
  const c = d.derniereConsultation;
  return (
    <>
      <PageHeader
        icon={FolderHeart}
        title={`${p.prenom} ${p.nom}`}
        subtitle={`${p.age} ans · ${p.statut === "greffe" ? "Greffé(e)" : "En liste d'attente"} · ${p.centre || ""}`}
        showBack={false}
        action={retour}
      />
      {d.alertesOuvertes > 0 && (
        <div className="notice">{d.alertesOuvertes} alerte(s) à traiter — <Link to="/soignant/alertes" style={{ textDecoration: "underline" }}>voir les alertes</Link></div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16 }}>
        <Card icon={UserRound} title="Profil">
          <T head={["Élément", "Valeur"]}>
            <tr><td>Groupe sanguin</td><td>{p.groupeSanguin || "—"}</td></tr>
            <tr><td>Cause de l'insuffisance rénale</td><td>{libelle(p.cause)}</td></tr>
            <tr><td>Allergies</td><td>{libelle(p.allergies)}</td></tr>
            <tr><td>Antécédents</td><td>{libelle(p.antecedents)}</td></tr>
            {d.greffe && <tr><td>Greffe</td><td>{formatDate(d.greffe.date_greffe)} · donneur {libelle(d.greffe.type_donneur).toLowerCase()} · {d.greffe.mismatches_hla ?? "—"} incompatibilité(s) HLA</td></tr>}
            {d.dialyse && <tr><td>Dialyse</td><td>{libelle(d.dialyse.type_dialyse)}{d.dialyse.frequence_par_semaine ? ` · ${d.dialyse.frequence_par_semaine} séances/semaine` : ""}</td></tr>}
            <tr><td>Prochain rendez-vous</td><td>{d.prochainRdv ? formatDate(d.prochainRdv.date_heure) : "Aucun"}</td></tr>
          </T>
        </Card>

        <Card icon={HeartPulse} title={c ? `Dernière consultation · ${formatDate(c.date_consultation)}` : "Dernière consultation"}>
          {c ? (
            <T head={["Élément", "Valeur"]}>
              <tr><td>État général</td><td>{libelle(c.etat_general)}</td></tr>
              <tr><td>Observance du traitement</td><td>{c.observance_pct ?? "—"} %</td></tr>
              <tr><td>Oublis (14 jours)</td><td>{c.nb_oublis_14j ?? "—"}</td></tr>
              <tr><td>Épisode de rejet</td><td>{libelle(c.episode_rejet)}</td></tr>
              <tr><td>Infection</td><td>{libelle(c.infection_signalee)}</td></tr>
              <tr><td>Hospitalisation récente</td><td>{c.hospitalisation_recente ? "Oui" : "Non"}</td></tr>
            </T>
          ) : <EmptyState icon={HeartPulse} title="Aucune consultation" />}
        </Card>

        <Card icon={LineChart} title="Évolution de la créatinine">
          <Courbe points={d.evolutionCreatinine} unite="µmol/L" />
        </Card>

        <Card icon={FlaskConical} title="Dernière biologie">
          {d.biologie.length ? (
            <T head={["Analyse", "Valeur", "Date"]}>
              {d.biologie.map((b) => (
                <tr key={b.type_analyse}><td>{ANALYSES[b.type_analyse] || libelle(b.type_analyse)}</td><td>{b.valeur} {b.unite}</td><td>{formatDate(b.date_prelevement)}</td></tr>
              ))}
            </T>
          ) : <EmptyState icon={FlaskConical} title="Aucun résultat" />}
        </Card>

        <Card icon={HeartPulse} title="Dernières mesures">
          {d.mesures.length ? (
            <T head={["Mesure", "Valeur", "Date"]}>
              {d.mesures.map((m) => (
                <tr key={m.type_mesure}><td>{MESURES[m.type_mesure] || libelle(m.type_mesure)}</td><td>{m.valeur} {m.unite}</td><td>{formatDate(m.date_mesure)}</td></tr>
              ))}
            </T>
          ) : <EmptyState icon={HeartPulse} title="Aucune mesure" />}
        </Card>

        <Card icon={Stethoscope} title="Symptômes saisis">
          {d.symptomes.length ? (
            <T head={["Symptôme", "Date"]}>
              {d.symptomes.map((s, i) => (<tr key={i}><td>{libelle(s.nom_symptome)}</td><td>{formatDate(s.date_apparition)}</td></tr>))}
            </T>
          ) : <EmptyState icon={Stethoscope} title="Aucun symptôme" />}
        </Card>

        <Card icon={Pill} title="Traitement">
          <p className="hint" style={{ marginTop: 0 }}>
            {d.observanceApp && d.observanceApp.prevues
              ? <>Prises confirmées dans l'application depuis le {formatDate(d.observanceApp.depuis)} : <b>{d.observanceApp.prises} / {d.observanceApp.prevues}</b> ({d.observanceApp.taux} %).</>
              : "Le patient n'a pas encore confirmé de prise dans l'application."}
          </p>
          {d.traitement.length ? (
            <T head={["Médicament", "Durée", "Depuis"]}>
              {d.traitement.map((t, i) => (<tr key={i}><td>{t.nom}</td><td>{libelle(t.duree)}</td><td>{formatDate(t.date_prescription)}</td></tr>))}
            </T>
          ) : <EmptyState icon={Pill} title="Aucun médicament" />}
        </Card>
      </div>
      <p className="hint" style={{ marginTop: 16 }}><Badge>Données fictives</Badge> Consultation du dossier enregistrée dans le journal des accès.</p>
    </>
  );
}

/** Petit tableau sans largeur minimale (adapté aux cartes). */
function T({ head, children }) {
  return (
    <table>
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  );
}

/** Courbe simple (SVG) : valeurs dans l'ordre des dates, min et max indiqués. */
function Courbe({ points, unite }) {
  if (!points || points.length < 2) return <EmptyState icon={LineChart} title="Pas assez de résultats" />;
  const W = 320, H = 140, pad = 28;
  const vals = points.map((p) => p.valeur);
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const x = (i) => pad + (i * (W - 2 * pad)) / (points.length - 1);
  const y = (v) => H - pad - ((v - min) * (H - 2 * pad)) / span;
  const dernier = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Créatinine : ${points.length} résultats, dernier ${dernier.valeur} ${unite}`} style={{ width: "100%", height: "auto" }}>
      <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="var(--grey)" />
      <polyline fill="none" stroke="var(--cyan)" strokeWidth="2.5" points={points.map((p, i) => `${x(i)},${y(p.valeur)}`).join(" ")} />
      {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.valeur)} r="3" fill="var(--navy)" />)}
      <text x={pad} y={14} fontSize="11" fill="var(--navy)">max {max} {unite}</text>
      <text x={pad} y={H - 8} fontSize="11" fill="var(--navy)">{formatDate(points[0].date)}</text>
      <text x={W - pad} y={H - 8} fontSize="11" fill="var(--navy)" textAnchor="end">{formatDate(dernier.date)} · {dernier.valeur}</text>
    </svg>
  );
}
