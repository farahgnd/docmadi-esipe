import { useEffect, useState } from "react";
import { LineChart as LineIcon, Scale, Activity, Thermometer, Droplets, TriangleAlert } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { PageHeader, Card, EmptyState, Table } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * ÉVOLUTION DES DONNÉES (UC11)
 * API : GET /api/patient/mesures?type=poids|tension|temperature|diurese&du&au
 * Couleurs des courbes : palette validée (daltonisme, contraste) ; textes dans les couleurs de la charte.
 */
const SERIE_1 = "#257de0";
const SERIE_2 = "#f47230";
const TEXTE = "#172a3a";
const GRILLE = "#e6e8ee";

const GRAPHIQUES = [
  { type: "poids", titre: "Poids", icon: Scale },
  { type: "tension", titre: "Tension", icon: Activity },
  { type: "temperature", titre: "Température", icon: Thermometer },
  { type: "diurese", titre: "Diurèse", icon: Droplets },
];
const PERIODES = [
  { jours: 30, libelle: "30 jours" },
  { jours: 90, libelle: "3 mois" },
  { jours: 365, libelle: "1 an" },
];

const jourParis = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const dateCourte = (t) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const dateLongue = (t) => new Date(t).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const nombre = (v) => (v === null || v === undefined ? "—" : v.toLocaleString("fr-FR"));

function Graphique({ type, jours }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const au = new Date();
    const du = new Date(au.getTime() - (jours - 1) * 86400000);
    setData(null);
    apiFetch(`/api/patient/mesures?type=${type}&du=${jourParis(du)}&au=${jourParis(au)}`)
      .then((d) => setData({ ...d, points: d.points.map((p) => ({ ...p, t: new Date(p.date).getTime() })) }))
      .catch((e) => setError(e.message));
  }, [type, jours]);

  if (error) return <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>;
  if (!data) return <p>Chargement…</p>;
  if (!data.points.length) return <EmptyState icon={LineIcon} title="Aucune mesure sur cette période" text="Vos saisies apparaîtront ici." />;

  const tension = type === "tension";
  const series = tension
    ? [{ cle: "systolique", nom: "Systolique", couleur: SERIE_1 }, { cle: "diastolique", nom: "Diastolique", couleur: SERIE_2 }]
    : [{ cle: "valeur", nom: data.unite, couleur: SERIE_1 }];
  const dernier = data.points[data.points.length - 1];

  return (
    <>
      <p style={{ margin: "0 0 8px" }}>
        Dernière valeur : <b>{tension ? `${nombre(dernier.systolique)} / ${nombre(dernier.diastolique)}` : nombre(dernier.valeur)} {data.unite}</b>
        <span style={{ opacity: 0.7 }}> · {dateLongue(dernier.t)}</span>
      </p>
      <div style={{ width: "100%", height: 220 }}>
        <ResponsiveContainer>
          <LineChart data={data.points} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
            <CartesianGrid stroke={GRILLE} vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={dateCourte}
              tick={{ fill: TEXTE, fontSize: 12 }} stroke={GRILLE} minTickGap={24} />
            <YAxis domain={["auto", "auto"]} tick={{ fill: TEXTE, fontSize: 12 }} stroke={GRILLE} width={48}
              tickFormatter={(v) => v.toLocaleString("fr-FR")} />
            <Tooltip labelFormatter={dateLongue} formatter={(v, nom) => [`${nombre(v)} ${data.unite}`, tension ? nom : ""]}
              contentStyle={{ borderRadius: 12, color: TEXTE }} cursor={{ stroke: TEXTE, strokeDasharray: "3 3" }} />
            {tension && <Legend wrapperStyle={{ color: TEXTE, fontSize: 13 }} />}
            {series.map((s) => (
              <Line key={s.cle} dataKey={s.cle} name={s.nom} stroke={s.couleur} strokeWidth={2} connectNulls
                dot={data.points.length <= 31 ? { r: 4, strokeWidth: 2, stroke: "#fff", fill: s.couleur } : false}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details style={{ marginTop: 8 }}>
        <summary>Voir les valeurs</summary>
        <div style={{ marginTop: 8 }}>
          <Table head={["Date", ...series.map((s) => `${tension ? s.nom : "Valeur"} (${data.unite})`)]}>
            {[...data.points].reverse().slice(0, 60).map((p) => (
              <tr key={p.t}><td>{dateLongue(p.t)}</td>{series.map((s) => <td key={s.cle}>{nombre(p[s.cle])}</td>)}</tr>
            ))}
          </Table>
        </div>
      </details>
    </>
  );
}

export default function Results() {
  const [jours, setJours] = useState(90);
  return (
    <>
      <PageHeader icon={LineIcon} title="Mes résultats" subtitle="L'évolution de vos données dans le temps." />
      <div className="tabs" role="group" aria-label="Période">
        {PERIODES.map((p) => (
          <button key={p.jours} type="button" className={jours === p.jours ? "active" : ""} aria-pressed={jours === p.jours}
            onClick={() => setJours(p.jours)}>{p.libelle}</button>
        ))}
      </div>
      <div className="cards">
        {GRAPHIQUES.map((g) => (
          <Card key={g.type} icon={g.icon} title={g.titre}><Graphique type={g.type} jours={jours} /></Card>
        ))}
      </div>
    </>
  );
}
