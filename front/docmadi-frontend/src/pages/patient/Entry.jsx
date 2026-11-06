import { useState } from "react";
import { ClipboardPlus, Stethoscope, Scale, Activity, Thermometer, Droplets, Save } from "lucide-react";
import { PageHeader, Card } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";

/** SAISIE : symptômes (UC08) et mesures (UC09) */
const symptoms = ["Fièvre", "Fatigue", "Douleur", "Nausées", "Essoufflement", "Gonflement"]; // DONNÉES : liste des symptômes (à fournir par l'équipe médicale)

export default function Entry() {
  const [tab, setTab] = useState("symptoms");

  return (
    <>
      <PageHeader icon={ClipboardPlus} title="Saisie du jour" subtitle="Renseignez vos symptômes et vos mesures." />

      <div className="tabs">
        <button className={tab === "symptoms" ? "active" : ""} onClick={() => setTab("symptoms")}>
          <Stethoscope size={18} className="icon" /> Symptômes
        </button>
        <button className={tab === "measures" ? "active" : ""} onClick={() => setTab("measures")}>
          <Scale size={18} className="icon" /> Mesures
        </button>
      </div>

      {tab === "symptoms" ? (
        <Card icon={Stethoscope} title="Mes symptômes">
          {/* API : POST /api/patient/symptoms */}
          <form onSubmit={(e) => e.preventDefault()}>
            <div className="checks">
              {symptoms.map((s) => (
                <label key={s} className="chip"><input type="checkbox" /> {s}</label>
              ))}
            </div>
            <div className="field">
              <label>Intensité globale</label>
              <input className="range" type="range" min="0" max="10" defaultValue="0" />
            </div>
            <Field as="textarea" label="Précisions" placeholder="Décrivez ce que vous ressentez…" />
            <button className="btn btn-primary"><Save size={18} /> Enregistrer</button>
          </form>
        </Card>
      ) : (
        <Card icon={Scale} title="Mes mesures">
          {/* API : POST /api/patient/measures */}
          <form onSubmit={(e) => e.preventDefault()}>
            <div className="grid-2">
              <Field label="Poids (kg)" icon={Scale} type="number" step="0.1" />
              <Field label="Température (°C)" icon={Thermometer} type="number" step="0.1" />
              <Field label="Tension – systolique" icon={Activity} type="number" />
              <Field label="Tension – diastolique" icon={Activity} type="number" />
            </div>
            <Field label="Diurèse (mL / 24 h)" icon={Droplets} type="number" />
            <button className="btn btn-primary"><Save size={18} /> Enregistrer</button>
          </form>
        </Card>
      )}
    </>
  );
}
