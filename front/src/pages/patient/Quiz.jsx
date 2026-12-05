import { useEffect, useState } from "react";
import { Brain, Play, Trophy, TriangleAlert, ArrowLeft, CircleCheck, CircleX, RotateCcw } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "../../components/Ui.jsx";
import { apiFetch } from "../../api/client.js";
import { formatDate } from "../../api/format.js";

/**
 * QUIZ ÉDUCATIFS (UC23) — contrat E3 à E6
 * API : GET /api/education/quiz ; GET /api/education/quiz/:id (sans les bonnes réponses) ;
 *       POST /api/education/quiz/:id/reponses -> { score, sur, correction[] } ; GET /api/education/quiz/resultats
 * La bonne réponse n'arrive qu'avec la correction, après l'envoi des réponses.
 */
function Passage({ quiz, retour, termine }) {
  const [choix, setChoix] = useState({});
  const [resultat, setResultat] = useState(null);
  const [error, setError] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const complet = quiz.questions.every((q) => choix[q.id] !== undefined);

  const envoyer = async (e) => {
    e.preventDefault();
    setError("");
    setEnvoi(true);
    try {
      const r = await apiFetch(`/api/education/quiz/${quiz.id}/reponses`, {
        method: "POST",
        body: { reponses: quiz.questions.map((q) => ({ questionId: q.id, choix: choix[q.id] })) },
      });
      setResultat(r);
      termine();
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnvoi(false);
    }
  };
  const correction = (id) => resultat?.correction.find((c) => c.questionId === id);

  return (
    <>
      <PageHeader icon={Brain} title={quiz.titre} subtitle={`${quiz.questions.length} questions`} />
      <button type="button" className="btn btn-secondary" style={{ marginBottom: 16 }} onClick={retour}>
        <ArrowLeft size={18} className="icon" /> Retour aux quiz
      </button>
      {resultat && (
        <Card icon={Trophy} title={`Votre score : ${resultat.score} / ${resultat.sur}`} className="card-accent">
          <p>{resultat.score === resultat.sur ? "Bravo, sans faute !" : "Relisez les explications ci-dessous pour retenir l'essentiel."}</p>
          <button type="button" className="btn btn-secondary" onClick={() => { setChoix({}); setResultat(null); }}>
            <RotateCcw size={18} className="icon" /> Recommencer
          </button>
        </Card>
      )}
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <form onSubmit={envoyer}>
        {quiz.questions.map((q, i) => {
          const c = correction(q.id);
          return (
            <fieldset key={q.id} className="card quiz-question" disabled={!!resultat}>
              <legend className="sr-only">Question {i + 1}</legend>
              <p><b>{i + 1}. {q.enonce}</b></p>
              <div className="quiz-choix">
                {q.choix.map((libelle, k) => {
                  const etat = c ? (k === c.bonneReponse ? " quiz-bon" : k === choix[q.id] ? " quiz-faux" : "") : "";
                  return (
                    <label key={k} className={`chip${etat}`}>
                      <input type="radio" name={`q${q.id}`} checked={choix[q.id] === k}
                        onChange={() => setChoix((x) => ({ ...x, [q.id]: k }))} />
                      {libelle}
                    </label>
                  );
                })}
              </div>
              {c && (
                <p className="quiz-explication">
                  {c.correct
                    ? <><CircleCheck size={18} className="icon" /> <b>Bonne réponse.</b></>
                    : <><CircleX size={18} className="icon" /> <b>Réponse attendue : {q.choix[c.bonneReponse]}.</b></>}
                  {c.explication && <> {c.explication}</>}
                </p>
              )}
            </fieldset>
          );
        })}
        {!resultat && (
          <button type="submit" className="btn btn-primary" disabled={!complet || envoi}>
            {envoi ? "Correction…" : complet ? "Valider mes réponses" : "Répondez à toutes les questions"}
          </button>
        )}
      </form>
    </>
  );
}

export default function Quiz() {
  const [liste, setListe] = useState(null);
  const [resultats, setResultats] = useState([]);
  const [quiz, setQuiz] = useState(null);
  const [error, setError] = useState("");

  const charger = () => {
    apiFetch("/api/education/quiz").then(setListe).catch((e) => setError(e.message));
    apiFetch("/api/education/quiz/resultats").then(setResultats).catch(() => {});
  };
  useEffect(charger, []);

  const ouvrir = async (id) => {
    setError("");
    try {
      setQuiz(await apiFetch(`/api/education/quiz/${id}`));
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e.message);
    }
  };

  if (quiz) return <Passage quiz={quiz} retour={() => setQuiz(null)} termine={charger} />;

  return (
    <>
      <PageHeader icon={Brain} title="Quiz" subtitle="Testez vos connaissances." />
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <div className="cards">
        <Card icon={Play} title="Quiz disponibles">
          {!liste ? <p>Chargement…</p> : !liste.length ? <EmptyState icon={Brain} title="Aucun quiz" /> : (
            <ul className="conv-list" style={{ maxHeight: "none" }}>
              {liste.map((q) => (
                <li key={q.id}>
                  <button type="button" className="conv" onClick={() => ouvrir(q.id)}>
                    <span className="conv-head">
                      <b>{q.titre}</b>
                      {q.dernierScore
                        ? <Badge tone={q.dernierScore.score === q.dernierScore.sur ? "cyan" : "grey"}>{q.dernierScore.score} / {q.dernierScore.sur}</Badge>
                        : <Badge tone="gold">À faire</Badge>}
                    </span>
                    <span className="hint">{q.nbQuestions} questions</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card icon={Trophy} title="Mes résultats">
          {!resultats.length ? <EmptyState icon={Trophy} title="Aucun résultat" text="Vos scores s'afficheront ici." /> : (
            <ul className="conv-list">
              {resultats.map((r, i) => (
                <li key={i} className="conv">
                  <span className="conv-head"><b>{r.titre}</b><span>{r.score} / {r.sur}</span></span>
                  <span className="hint">{formatDate(r.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
