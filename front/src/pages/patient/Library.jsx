import { BookOpen, Search, FileText } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";

/**
 * BIBLIOTHÈQUE ÉDUCATIVE (UC22)
 * DONNÉES : GET /api/education/articles -> { titre, categorie, resume, contenu }
 */
export default function Library() {
  return (
    <>
      <PageHeader icon={BookOpen} title="Bibliothèque" subtitle="Des contenus pour mieux comprendre votre suivi." />
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Rechercher un article" />
        </div>
      </div>
      <Card icon={FileText} title="Articles">
        <EmptyState icon={BookOpen} title="Aucun article" text="Les contenus éducatifs s'afficheront ici." />
      </Card>
    </>
  );
}
