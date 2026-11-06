import { useState } from "react";
import { FileText, Brain, Plus, BookOpen, CircleHelp } from "lucide-react";
import { PageHeader, Card, EmptyState, Table } from "../../components/Ui.jsx";

/**
 * CONTENUS – back-office (UC40 articles, UC41 quiz, UC24 FAQ)
 * DONNÉES : GET /api/admin/contenus?type=article|quiz|faq
 *   -> { id, titre, type, auteur, statut (brouillon|publié), majLe }
 * Création : POST /api/admin/contenus ; publication : POST /:id/publier
 */
const TYPES = [
  { id: "article", label: "Articles", icon: BookOpen },
  { id: "quiz", label: "Quiz", icon: Brain },
  { id: "faq", label: "FAQ", icon: CircleHelp },
];

export default function Contents() {
  const [type, setType] = useState("article");
  const current = TYPES.find((t) => t.id === type);

  return (
    <>
      <PageHeader
        icon={FileText}
        title="Contenus éducatifs"
        subtitle="Articles, quiz et FAQ visibles par les patients."
        action={<button className="btn btn-primary"><Plus size={18} /> Nouveau</button>}
      />
      <div className="tabs">
        {TYPES.map((t) => (
          <button key={t.id} className={type === t.id ? "active" : ""} onClick={() => setType(t.id)}>
            <t.icon size={18} className="icon" /> {t.label}
          </button>
        ))}
      </div>
      <Card>
        <Table
          head={["Titre", "Auteur", "Statut", "Mis à jour", ""]}
          empty={<EmptyState icon={current.icon} title={`Aucun contenu (${current.label.toLowerCase()})`} text="Cliquez sur « Nouveau » pour en créer un." />}
        >
          {/* DONNÉES : une <tr> par contenu */}
        </Table>
      </Card>
    </>
  );
}
