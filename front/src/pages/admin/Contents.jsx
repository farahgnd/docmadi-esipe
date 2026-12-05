import { useCallback, useEffect, useState } from "react";
import {
  FileText, Brain, Plus, BookOpen, CircleHelp, TriangleAlert, ArrowLeft, Save, Eye, EyeOff, Trash2, Pencil, X,
} from "lucide-react";
import { PageHeader, Card, EmptyState, Table, Badge } from "../../components/Ui.jsx";
import Markdown from "../../components/Markdown.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDateHeure, CATEGORIES_CONTENU } from "../../api/format.js";

/**
 * CONTENUS – back-office (UC40 articles, UC41 quiz, UC24 FAQ) — contrat AD17 à AD23
 * API : GET /api/admin/contenus?type ; GET /:id ; POST ; PUT /:id ; POST /:id/publier|depublier ; DELETE /:id
 * Un contenu est créé en brouillon ; seul un brouillon jamais publié peut être supprimé.
 */
const TYPES = [
  { id: "article", label: "Articles", icon: BookOpen },
  { id: "quiz", label: "Quiz", icon: Brain },
  { id: "faq", label: "FAQ", icon: CircleHelp },
];

const VIDE = {
  article: { titre: "", categorie: "traitement", resume: "", contenu: "" },
  quiz: { titre: "", questions: [{ enonce: "", choix: ["", ""], bonneReponse: 0, explication: "" }] },
  faq: { titre: "", reponse: "", ordre: "" },
};

// Corps envoyé à POST / PUT selon le type.
function corps(type, f) {
  if (type === "article") return { titre: f.titre, categorie: f.categorie, resume: f.resume, contenu: f.contenu };
  if (type === "faq") return { titre: f.titre, reponse: f.reponse, ordre: f.ordre === "" || f.ordre == null ? null : Number(f.ordre) };
  return {
    titre: f.titre,
    questions: f.questions.map((q) => ({ enonce: q.enonce, choix: q.choix, bonneReponse: q.bonneReponse, explication: q.explication || "" })),
  };
}

function EditeurQuiz({ questions, onChange }) {
  const maj = (i, champ, v) => onChange(questions.map((q, k) => (k === i ? { ...q, [champ]: v } : q)));
  const majChoix = (i, c, v) => maj(i, "choix", questions[i].choix.map((x, k) => (k === c ? v : x)));
  const retirerChoix = (i, c) => {
    const q = questions[i];
    const bonne = q.bonneReponse === c ? 0 : q.bonneReponse > c ? q.bonneReponse - 1 : q.bonneReponse;
    onChange(questions.map((x, k) => (k === i ? { ...x, choix: x.choix.filter((_, j) => j !== c), bonneReponse: bonne } : x)));
  };
  return (
    <>
      {questions.map((q, i) => (
        <fieldset key={i} className="quiz-question card">
          <legend className="hint">Question {i + 1}</legend>
          <div className="field">
            <label htmlFor={`enonce-${i}`}>Énoncé</label>
            <div className="input-wrap"><input id={`enonce-${i}`} className="input" maxLength={500} value={q.enonce}
              onChange={(e) => maj(i, "enonce", e.target.value)} /></div>
          </div>
          <p className="hint">Choix (cochez la bonne réponse)</p>
          {q.choix.map((c, k) => (
            <div key={k} className="quiz-choix-edit">
              <input type="radio" name={`bonne-${i}`} checked={q.bonneReponse === k} aria-label={`Choix ${k + 1} : bonne réponse`}
                onChange={() => maj(i, "bonneReponse", k)} />
              <div className="input-wrap"><input className="input" maxLength={200} value={c} aria-label={`Choix ${k + 1}`}
                onChange={(e) => majChoix(i, k, e.target.value)} /></div>
              {q.choix.length > 2 && (
                <button type="button" className="icon-btn" aria-label={`Retirer le choix ${k + 1}`} onClick={() => retirerChoix(i, k)}>
                  <X size={18} className="icon" />
                </button>
              )}
            </div>
          ))}
          {q.choix.length < 6 && (
            <button type="button" className="btn-link" onClick={() => maj(i, "choix", [...q.choix, ""])}>Ajouter un choix</button>
          )}
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor={`explication-${i}`}>Explication (affichée après la réponse)</label>
            <div className="input-wrap"><textarea id={`explication-${i}`} className="input" maxLength={1000} value={q.explication || ""}
              onChange={(e) => maj(i, "explication", e.target.value)} /></div>
          </div>
          {questions.length > 1 && (
            <button type="button" className="btn btn-secondary" onClick={() => onChange(questions.filter((_, k) => k !== i))}>
              <Trash2 size={16} className="icon" /> Retirer la question
            </button>
          )}
        </fieldset>
      ))}
      {questions.length < 20 && (
        <button type="button" className="btn btn-secondary" style={{ marginBottom: 16 }}
          onClick={() => onChange([...questions, { enonce: "", choix: ["", ""], bonneReponse: 0, explication: "" }])}>
          <Plus size={16} className="icon" /> Ajouter une question
        </button>
      )}
    </>
  );
}

function Editeur({ type, initial, retour }) {
  const [f, setF] = useState(initial || VIDE[type]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [apercu, setApercu] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const set = (champ) => (e) => setF((x) => ({ ...x, [champ]: e.target.value }));
  const existe = !!f.id;

  const enregistrer = async (e) => {
    e.preventDefault();
    setError(""); setInfo(""); setEnvoi(true);
    try {
      const r = await apiFetch(existe ? `/api/admin/contenus/${f.id}` : "/api/admin/contenus", {
        method: existe ? "PUT" : "POST",
        body: existe ? corps(type, f) : { type, ...corps(type, f) },
      });
      setF({ ...r, ordre: r.ordre ?? "" });
      setInfo(existe ? "Modifications enregistrées." : "Brouillon créé. Publiez-le pour le rendre visible aux patients.");
    } catch (err) {
      setError(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  const basculer = async () => {
    setError(""); setInfo("");
    try {
      const r = await apiFetch(`/api/admin/contenus/${f.id}/${f.statut === "publie" ? "depublier" : "publier"}`, { method: "POST" });
      setF((x) => ({ ...x, statut: r.statut }));
      setInfo(r.statut === "publie" ? "Contenu publié : visible par les patients et les soignants." : "Contenu dépublié (repassé en brouillon).");
    } catch (err) {
      setError(err.message);
    }
  };

  const libelle = TYPES.find((t) => t.id === type).label.replace(/s$/, "").toLowerCase();
  return (
    <>
      <PageHeader icon={FileText} title={existe ? f.titre || "Contenu" : `Nouveau contenu (${libelle})`}
        subtitle={existe ? (f.statut === "publie" ? "Publié" : "Brouillon") : "Créé en brouillon"} />
      <div className="toolbar">
        <button type="button" className="btn btn-secondary" onClick={retour}><ArrowLeft size={18} className="icon" /> Retour à la liste</button>
        {existe && (
          <button type="button" className={`btn ${f.statut === "publie" ? "btn-secondary" : "btn-dark"}`} onClick={basculer}>
            {f.statut === "publie" ? <><EyeOff size={18} className="icon" /> Dépublier</> : <><Eye size={18} /> Publier</>}
          </button>
        )}
      </div>
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      {info && <div className="notice notice-ok" role="status">{info}</div>}
      <form onSubmit={enregistrer}>
        <Card>
          <div className="field">
            <label htmlFor="titre">{type === "faq" ? "Question" : "Titre"}</label>
            <div className="input-wrap"><input id="titre" className="input" maxLength={200} required value={f.titre} onChange={set("titre")} /></div>
          </div>
          {type === "article" && (
            <>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="categorie">Catégorie</label>
                  <select id="categorie" className="select" value={f.categorie || "traitement"} onChange={set("categorie")}>
                    {Object.entries(CATEGORIES_CONTENU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="resume">Résumé (500 caractères au plus)</label>
                  <div className="input-wrap"><input id="resume" className="input" maxLength={500} value={f.resume || ""} onChange={set("resume")} /></div>
                </div>
              </div>
              <div className="toolbar" style={{ marginBottom: 8 }}>
                <span className="hint">Texte : « ## Titre », « - élément de liste », « **gras** ». Pas de HTML.</span>
                <button type="button" className="btn-link" onClick={() => setApercu(!apercu)}>{apercu ? "Modifier le texte" : "Aperçu"}</button>
              </div>
              {apercu ? <div className="card article-apercu"><Markdown source={f.contenu} /></div> : (
                <div className="field">
                  <label htmlFor="contenu" className="sr-only">Texte de l'article</label>
                  <div className="input-wrap"><textarea id="contenu" className="input" rows={16} maxLength={50000} required
                    value={f.contenu || ""} onChange={set("contenu")} /></div>
                </div>
              )}
            </>
          )}
          {type === "faq" && (
            <>
              <div className="field">
                <label htmlFor="reponse">Réponse</label>
                <div className="input-wrap"><textarea id="reponse" className="input" rows={6} maxLength={5000} required
                  value={f.reponse || ""} onChange={set("reponse")} /></div>
              </div>
              <div className="field" style={{ maxWidth: 200 }}>
                <label htmlFor="ordre">Ordre d'affichage</label>
                <div className="input-wrap"><input id="ordre" className="input" type="number" min={1} value={f.ordre ?? ""} onChange={set("ordre")} /></div>
              </div>
            </>
          )}
        </Card>
        {type === "quiz" && <div style={{ marginTop: 16 }}><EditeurQuiz questions={f.questions} onChange={(questions) => setF((x) => ({ ...x, questions }))} /></div>}
        <button type="submit" className="btn btn-primary" style={{ marginTop: 16 }} disabled={envoi}>
          <Save size={18} /> {envoi ? "Enregistrement…" : existe ? "Enregistrer" : "Créer le brouillon"}
        </button>
      </form>
    </>
  );
}

export default function Contents() {
  const [type, setType] = useState("article");
  const [liste, setListe] = useState(null);
  const [edition, setEdition] = useState(null); // null | { initial }
  const [error, setError] = useState("");
  const current = TYPES.find((t) => t.id === type);

  const charger = useCallback(() => {
    setListe(null);
    apiFetch(`/api/admin/contenus?type=${type}`).then(setListe).catch((e) => setError(e.message));
  }, [type]);
  useEffect(() => { if (!edition) charger(); }, [charger, edition]);

  const ouvrir = async (id) => {
    setError("");
    try {
      const c = await apiFetch(`/api/admin/contenus/${id}`);
      setEdition({ initial: { ...c, ordre: c.ordre ?? "" } });
    } catch (e) {
      setError(e.message);
    }
  };

  const supprimer = async (c) => {
    if (!window.confirm(`Supprimer définitivement le brouillon « ${c.titre} » ?`)) return;
    setError("");
    try {
      await apiFetch(`/api/admin/contenus/${c.id}`, { method: "DELETE" });
      charger();
    } catch (e) {
      setError(e.message);
    }
  };

  if (edition) return <Editeur type={type} initial={edition.initial} retour={() => setEdition(null)} />;

  return (
    <>
      <PageHeader
        icon={FileText}
        title="Contenus éducatifs"
        subtitle="Articles, quiz et FAQ visibles par les patients."
        action={<button className="btn btn-primary" onClick={() => setEdition({ initial: null })}><Plus size={18} /> Nouveau</button>}
      />
      <div className="tabs">
        {TYPES.map((t) => (
          <button key={t.id} className={type === t.id ? "active" : ""} onClick={() => setType(t.id)}>
            <t.icon size={18} className="icon" /> {t.label}
          </button>
        ))}
      </div>
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <p className="hint" style={{ marginBottom: 12 }}>Contenus de départ à faire valider par l'équipe médicale avant la mise en service.</p>
      <Card>
        <Table
          head={["Titre", "Auteur", "Statut", "Mis à jour", ""]}
          empty={liste && !liste.length && <EmptyState icon={current.icon} title={`Aucun contenu (${current.label.toLowerCase()})`} text="Cliquez sur « Nouveau » pour en créer un." />}
        >
          {(liste || []).map((c) => (
            <tr key={c.id}>
              <td><button type="button" className="btn-link" onClick={() => ouvrir(c.id)}>{c.titre}</button></td>
              <td>{c.auteur}</td>
              <td>{c.statut === "publie" ? <Badge tone="cyan">Publié</Badge> : <Badge tone="grey">Brouillon</Badge>}</td>
              <td>{formatDateHeure(c.majLe)}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                <button type="button" className="icon-btn" style={{ display: "inline-flex" }} aria-label={`Modifier « ${c.titre} »`} onClick={() => ouvrir(c.id)}>
                  <Pencil size={18} className="icon" />
                </button>
                {c.statut === "brouillon" && !c.dejaPublie && (
                  <button type="button" className="icon-btn" style={{ display: "inline-flex" }} aria-label={`Supprimer « ${c.titre} »`} onClick={() => supprimer(c)}>
                    <Trash2 size={18} className="icon" />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
        {!liste && <p>Chargement…</p>}
      </Card>
    </>
  );
}
