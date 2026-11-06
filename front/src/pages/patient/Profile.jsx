import { UserRound, Mail, Smartphone, Cake, HeartPulse, Calendar, Phone, Save } from "lucide-react";
import { PageHeader, Card } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";

/**
 * PROFIL (UC04) : informations, greffe, contacts
 * DONNÉES : GET /api/patient/profile ; PUT /api/patient/profile
 */
export default function Profile() {
  return (
    <>
      <PageHeader icon={UserRound} title="Mon profil" subtitle="Vos informations personnelles et médicales." />
      <form onSubmit={(e) => e.preventDefault()}>
        <Card icon={UserRound} title="Informations personnelles">
          <div className="grid-2">
            <Field label="Nom" icon={UserRound} />
            <Field label="Prénom" icon={UserRound} />
            <Field label="Date de naissance" icon={Cake} type="date" />
            <Field label="E-mail" icon={Mail} type="email" />
            <Field label="Mobile" icon={Smartphone} type="tel" />
          </div>
        </Card>
        <div style={{ height: 16 }} />
        <Card icon={HeartPulse} title="Ma greffe">
          <div className="grid-2">
            <Field label="Organe greffé" icon={HeartPulse} />
            <Field label="Date de la greffe" icon={Calendar} type="date" />
          </div>
        </Card>
        <div style={{ height: 16 }} />
        <Card icon={Phone} title="Contacts">
          <div className="grid-2">
            <Field label="Personne de confiance" icon={UserRound} />
            <Field label="Téléphone" icon={Phone} type="tel" />
          </div>
        </Card>
        <div style={{ height: 16 }} />
        <button className="btn btn-primary"><Save size={18} /> Enregistrer</button>
      </form>
    </>
  );
}
