import { useEffect, useState } from "react";
import { ClipboardPlus, Stethoscope, Scale, Activity, Thermometer, Droplets, Save, TriangleAlert, CircleCheck } from "lucide-react";
import { PageHeader, Card } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * SAISIE DU JOUR : symptômes (UC08) et mesures (UC09), envoyés ensemble.
 * API : GET /api/patient/referentiel (listes), GET /api/patient/saisies (pré-remplissage du jour),
 *       POST /api/patient/saisies { symptomes: { codes, intensite, precisions }, mesures: { code: valeur } }
 * Un second envoi le même jour remplace les valeurs envoyées.
 */
const ICONES = { poids: Scale, temperature: Thermometer, pression_systolique: Activity, pression_diastolique: Activity, diurese: Droplets };

export default function Entry() {
  const [tab, setTab] = useState("symptoms");
  const [ref, setRef] = useState(null);
  const [codes, setCodes] = useState([]);
  const [intensite, setIntensite] = useState(0);
  const [precisions, setPrecisions] = useState("");
  const [mesures, setMesures] = useState({});
  const [symptomesTouches, setSymptomesTouches] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([apiFetch("/api/patient/referentiel"), apiFetch("/api/patient/saisies")])
      .then(([r, saisies]) => {
        setRef(r);
        // Pré-remplit avec ce qui a déjà été saisi aujourd'hui (premier élément = jour le plus récent).
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
        const s = saisies.find((x) => x.date === today);
        if (!s) return;
        if (s.symptomes) {
          setCodes(s.symptomes.codes);
          setIntensite(s.symptomes.intensite ?? 0);
          setPrecisions(s.symptomes.precisions || "");
        }
        setMesures(Object.fromEntries(Object.entries(s.mesures).map(([k, v]) => [k, String(v)])));
      })
      .catch((e) => setError(e.message));
  }, []);

  const toggle = (code) => {
    setSymptomesTouches(true);
    setCodes((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]));
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setDone(null);
    const valeurs = Object.fromEntries(
      Object.entries(mesures).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(String(v).replace(",", "."))])
    );
    const body = { mesures: valeurs };
    if (symptomesTouches || codes.length || precisions) {
      body.symptomes = { codes, intensite: codes.length ? intensite : null, precisions: precisions || undefined };
    }
    setLoading(true);
    try {
      setDone(await apiFetch("/api/patient/saisies", { method: "POST", body }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      window.scrollTo({ top: 0, behavior: "smooth" }); // le message s'affiche en haut de la page
    }
  };

  const total = done ? done.enregistre.symptomes + done.enregistre.mesures : 0;

  return (
    <>
      <PageHeader icon={ClipboardPlus} title="Saisie du jour" subtitle="Renseignez vos symptômes et vos mesures." />

      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      {done && (
        <div className="notice" role="status">
          <CircleCheck size={18} className="icon" /> Saisie enregistrée ({total} élément{total > 1 ? "s" : ""}).
          {done.analyse?.message ? ` ${done.analyse.message}` : ""} En cas de symptôme grave, appelez le 15.
        </div>
      )}

      <div className="tabs">
        <button type="button" className={tab === "symptoms" ? "active" : ""} onClick={() => setTab("symptoms")}>
          <Stethoscope size={18} className="icon" /> Symptômes{codes.length ? ` (${codes.length})` : ""}
        </button>
        <button type="button" className={tab === "measures" ? "active" : ""} onClick={() => setTab("measures")}>
          <Scale size={18} className="icon" /> Mesures
        </button>
      </div>

      <form onSubmit={submit}>
        {tab === "symptoms" ? (
          <Card icon={Stethoscope} title="Mes symptômes">
            {!ref ? <p>Chargement…</p> : (
              <div className="checks">
                {ref.symptomes.map((s) => (
                  <label key={s.code} className="chip">
                    <input type="checkbox" checked={codes.includes(s.code)} onChange={() => toggle(s.code)} /> {s.libelle}
                  </label>
                ))}
              </div>
            )}
            <div className="field">
              <label htmlFor="intensite">Intensité globale : {codes.length ? `${intensite} / 10` : "aucun symptôme"}</label>
              <input id="intensite" className="range" type="range" min="0" max="10" value={intensite} disabled={!codes.length}
                onChange={(e) => { setSymptomesTouches(true); setIntensite(Number(e.target.value)); }} />
            </div>
            <Field as="textarea" label="Précisions" placeholder="Décrivez ce que vous ressentez…" maxLength={1000}
              value={precisions} onChange={(e) => { setSymptomesTouches(true); setPrecisions(e.target.value); }} />
          </Card>
        ) : (
          <Card icon={Scale} title="Mes mesures">
            {!ref ? <p>Chargement…</p> : (
              <div className="grid-2">
                {ref.mesures.map((m) => (
                  <Field key={m.code} label={`${m.libelle} (${m.unite})`} icon={ICONES[m.code]} type="number" inputMode="decimal"
                    step={m.pas} min={m.min} max={m.max} value={mesures[m.code] ?? ""}
                    onChange={(e) => setMesures((v) => ({ ...v, [m.code]: e.target.value }))} />
                ))}
              </div>
            )}
          </Card>
        )}
        <button className="btn btn-primary" disabled={loading || !ref}>
          <Save size={18} /> {loading ? "Enregistrement…" : "Enregistrer ma saisie"}
        </button>
      </form>
    </>
  );
}
