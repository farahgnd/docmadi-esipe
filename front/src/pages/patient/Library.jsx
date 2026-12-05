import { useEffect, useState } from "react";
import { BookOpen, Search, FileText, TriangleAlert, ArrowLeft, Check } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "../../components/Ui.jsx";
import Markdown from "../../components/Markdown.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDate, CATEGORIES_CONTENU as CATEGORIES } from "../../api/format.js";

/**
 * BIBLIOTHÈQUE ÉDUCATIVE (UC22) — contrat E1, E2
 * API : GET /api/education/articles?q&categorie ; GET /api/education/articles/:id (la lecture est notée)
 * Le texte est un Markdown simple, affiché sans HTML (components/Markdown.jsx).
 */
export default function Library() {
  const [articles, setArticles] = useState(null);
  const [q, setQ] = useState("");
  const [categorie, setCategorie] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const [error, setError] = useState("");

  // Recherche relancée 300 ms après la dernière frappe.
  useEffect(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (categorie) params.set("categorie", categorie);
    const t = setTimeout(() => {
      apiFetch(`/api/education/articles${params.size ? `?${params}` : ""}`)
        .then((a) => { setArticles(a); setError(""); })
        .catch((e) => setError(e.message));
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, categorie]);

  const lire = async (id) => {
    setError("");
    try {
      const a = await apiFetch(`/api/education/articles/${id}`);
      setOuvert(a);
      setArticles((as) => as?.map((x) => (x.id === id && x.lu === false ? { ...x, lu: true } : x)));
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e.message);
    }
  };

  if (ouvert) {
    return (
      <>
        <PageHeader icon={BookOpen} title={ouvert.titre} subtitle={`${CATEGORIES[ouvert.categorie] || "Article"} · ${formatDate(ouvert.publieLe)}`} />
        <button type="button" className="btn btn-secondary" style={{ marginBottom: 16 }} onClick={() => setOuvert(null)}>
          <ArrowLeft size={18} className="icon" /> Retour à la bibliothèque
        </button>
        <Card className="article">
          {ouvert.resume && <p className="article-resume">{ouvert.resume}</p>}
          <Markdown source={ouvert.contenu} />
          <p className="hint">Ces informations ne remplacent pas l'avis de votre équipe de greffe.</p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader icon={BookOpen} title="Bibliothèque" subtitle="Des contenus pour mieux comprendre votre suivi." />
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={18} className="icon" />
          <input className="input" placeholder="Rechercher un article" value={q} maxLength={100}
            aria-label="Rechercher un article" onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={categorie} aria-label="Catégorie" onChange={(e) => setCategorie(e.target.value)}>
          <option value="">Toutes les catégories</option>
          {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <Card icon={FileText} title="Articles">
        {!articles ? <p>Chargement…</p> : !articles.length ? (
          <EmptyState icon={BookOpen} title="Aucun article"
            text={q || categorie ? "Aucun article ne correspond à votre recherche." : "Les contenus éducatifs s'afficheront ici."} />
        ) : (
          <ul className="conv-list" style={{ maxHeight: "none" }}>
            {articles.map((a) => (
              <li key={a.id}>
                <button type="button" className="conv" onClick={() => lire(a.id)}>
                  <span className="conv-head">
                    <b>{a.titre}</b>
                    {a.lu ? <span className="hint"><Check size={14} /> Lu</span> : a.lu === false && <Badge tone="gold">Nouveau</Badge>}
                  </span>
                  {a.resume && <span>{a.resume}</span>}
                  <span className="hint">{CATEGORIES[a.categorie] || "Article"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
