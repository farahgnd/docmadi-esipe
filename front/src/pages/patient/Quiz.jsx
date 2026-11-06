import { Brain, Play, Trophy } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * QUIZ ÉDUCATIFS (UC23)
 * DONNÉES : GET /api/education/quiz -> { id, titre, questions[{ enonce, choix[], bonneReponse }] }
 * Les quiz sont codés en dur pour le MVP (voir UC41).
 */
export default function Quiz() {
  return (
    <>
      <PageHeader icon={Brain} title="Quiz" subtitle="Testez vos connaissances." />
      <div className="cards">
        <Card icon={Play} title="Quiz disponibles">
          <EmptyState icon={Brain} title="Aucun quiz" />
        </Card>
        <Card icon={Trophy} title="Mes résultats">
          {/* DONNÉES : scores obtenus */}
          <EmptyState icon={Trophy} title="Aucun résultat" />
        </Card>
      </div>
    </>
  );
}
