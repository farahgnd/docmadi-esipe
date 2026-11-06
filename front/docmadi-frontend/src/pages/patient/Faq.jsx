import { CircleHelp, ChevronDown } from "lucide-react";
import { PageHeader, Card } from "../../components/Ui.jsx";

/**
 * FAQ (UC24) – contenu statique géré dans le back-office admin (Contenus > FAQ)
 * DONNÉES : GET /api/faq -> [{ question, reponse }]
 * Questions ci-dessous = exemples de structure, réponses à fournir par l'équipe médicale.
 */
const ITEMS = [
  "Que faire si j'oublie une prise de médicament ?",
  "Quand dois-je appeler mon équipe de greffe ?",
  "Comment modifier mes informations personnelles ?",
  "Qui peut voir mes données ?",
];

export default function Faq() {
  return (
    <>
      <PageHeader icon={CircleHelp} title="Questions fréquentes" subtitle="Les réponses aux questions les plus posées." />
      <Card>
        {ITEMS.map((q) => (
          <details key={q} className="faq">
            <summary>{q}<ChevronDown size={18} className="icon" /></summary>
            {/* DONNÉES : réponse validée par l'équipe médicale */}
            <p className="muted">Réponse à compléter par l'équipe soignante.</p>
          </details>
        ))}
      </Card>
    </>
  );
}
