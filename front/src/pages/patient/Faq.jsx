import { useEffect, useState } from "react";
import { CircleHelp, ChevronDown, TriangleAlert } from "lucide-react";
import { PageHeader, Card, EmptyState } from "../../components/Ui.jsx";
import Markdown from "../../components/Markdown.jsx";
import { apiFetch } from "../../api/client.js";

/**
 * FAQ (UC24) — contrat E7 ; contenu géré dans le back-office admin (Contenus > FAQ)
 * API : GET /api/education/faq -> [{ id, question, reponse, ordre }]
 */
export default function Faq() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/education/faq").then(setItems).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <PageHeader icon={CircleHelp} title="Questions fréquentes" subtitle="Les réponses aux questions les plus posées." />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <Card>
        {!items ? <p>Chargement…</p> : !items.length ? <EmptyState icon={CircleHelp} title="Aucune question pour le moment" /> : (
          items.map((f) => (
            <details key={f.id} className="faq">
              <summary>{f.question}<ChevronDown size={18} className="icon" /></summary>
              <Markdown source={f.reponse} />
            </details>
          ))
        )}
      </Card>
    </>
  );
}
