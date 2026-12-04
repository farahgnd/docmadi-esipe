import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send, Search, MessagesSquare, TriangleAlert, Phone } from "lucide-react";
import { EmptyState } from "./Ui.jsx";
import { apiFetch } from "../api/client.js";

/**
 * Messagerie commune patient / soignant (contrat P15 à P17, S13 à S15).
 *   base      "/api/patient/messages" ou "/api/soignant/messages"
 *   champId   "soignantId" ou "patientId"   (clé de l'interlocuteur dans la liste et à l'envoi)
 *   champNom  "soignant" ou "patient"
 * Rafraîchissement toutes les 20 s (pas de WebSocket pour le MVP).
 */
const RAFRAICHIR_MS = 20000;
const MAX = 2000;
const heure = (d) => {
  const date = new Date(d);
  const memeJour = date.toDateString() === new Date().toDateString();
  return memeJour
    ? date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

export default function Messagerie({ base, champId, champNom, rechercheServeur = false, placeholder, vide }) {
  const [conversations, setConversations] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [choisi, setChoisi] = useState(null);
  const [fil, setFil] = useState(null);
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [error, setError] = useState("");
  const bas = useRef(null);

  const chargerListe = useCallback(() => {
    const q = rechercheServeur && recherche.trim() ? `?q=${encodeURIComponent(recherche.trim())}` : "";
    return apiFetch(`${base}${q}`).then(setConversations).catch((e) => setError(e.message));
  }, [base, recherche, rechercheServeur]);

  const chargerFil = useCallback((id) => apiFetch(`${base}/${id}`).then((f) => {
    setFil((ancien) => {
      // Ne fait défiler vers le bas que s'il y a du nouveau.
      if (!ancien || ancien.messages.length !== f.messages.length) setTimeout(() => bas.current?.scrollIntoView({ block: "end" }), 0);
      return f;
    });
  }), [base]);

  useEffect(() => {
    const t = setTimeout(chargerListe, rechercheServeur ? 300 : 0);
    return () => clearTimeout(t);
  }, [chargerListe, rechercheServeur]);

  // Ouverture d'une conversation : le fil est chargé (et marqué comme lu), puis la liste mise à jour.
  useEffect(() => {
    if (choisi === null) return undefined;
    setFil(null);
    chargerFil(choisi).then(chargerListe).catch((e) => setError(e.message));
    return undefined;
  }, [choisi]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      chargerListe();
      if (choisi !== null) chargerFil(choisi).catch(() => {});
    }, RAFRAICHIR_MS);
    return () => clearInterval(t);
  }, [choisi, chargerListe, chargerFil]);

  const envoyer = async (e) => {
    e.preventDefault();
    const contenu = texte.trim();
    if (!contenu || choisi === null) return;
    setError("");
    setEnvoi(true);
    try {
      const m = await apiFetch(base, { method: "POST", body: { [champId]: choisi, contenu } });
      setTexte("");
      setFil((f) => ({ ...f, messages: [...f.messages, m] }));
      setTimeout(() => bas.current?.scrollIntoView({ block: "end" }), 0);
      chargerListe();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  const liste = (conversations || []).filter((c) =>
    rechercheServeur || !recherche.trim() || c[champNom].toLowerCase().includes(recherche.trim().toLowerCase()));

  return (
    <>
      {error && <div className="notice" role="alert"><TriangleAlert size={18} className="icon" /> {error}</div>}
      <div className="chat">
        <div className="chat-list">
          <div className="input-wrap" style={{ marginBottom: 12 }}>
            <Search size={18} className="icon" />
            <input className="input" placeholder={placeholder.recherche} value={recherche}
              onChange={(e) => setRecherche(e.target.value)} maxLength={100} aria-label="Rechercher" />
          </div>
          {!conversations ? <p>Chargement…</p> : !liste.length ? (
            <EmptyState icon={MessagesSquare} title="Aucune conversation" text={vide} />
          ) : (
            <ul className="conv-list">
              {liste.map((c) => (
                <li key={c[champId]}>
                  <button type="button" className={`conv${c[champId] === choisi ? " conv-active" : ""}`}
                    onClick={() => setChoisi(c[champId])} aria-current={c[champId] === choisi ? "true" : undefined}>
                    <span className="conv-head">
                      <b>{c[champNom]}</b>
                      {c.nonLus > 0 && <span className="tag tag-gold" aria-label={`${c.nonLus} non lu(s)`}>{c.nonLus}</span>}
                    </span>
                    {c.specialite && <span className="hint">{c.specialite}</span>}
                    <span className="hint conv-extrait">
                      {c.dernierMessage ? `${c.dernierMessage.deMoi ? "Vous : " : ""}${c.dernierMessage.extrait}` : "Aucun message"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="chat-room">
          {choisi === null ? (
            <div className="messages"><EmptyState icon={MessageCircle} title="Sélectionnez une conversation" /></div>
          ) : (
            <>
              <div className="chat-title">
                <b>{fil?.[champNom]?.nom || "…"}</b>
              </div>
              <div className="messages messages-fil" aria-live="polite">
                {!fil ? <p>Chargement…</p> : !fil.messages.length ? (
                  <EmptyState icon={MessageCircle} title="Aucun message" text={placeholder.premier} />
                ) : (
                  <ol className="bulles">
                    {fil.messages.map((m) => (
                      <li key={m.id} className={`bulle ${m.deMoi ? "bulle-moi" : "bulle-autre"}`}>
                        <div className="bulle-texte">{m.contenu}</div>
                        <div className="bulle-date">{heure(m.date)}{m.deMoi && m.lu ? " · lu" : ""}</div>
                      </li>
                    ))}
                    <li ref={bas} aria-hidden="true" />
                  </ol>
                )}
              </div>
              {champNom === "soignant" && (
                <p className="hint" style={{ margin: "8px 0 0" }}>
                  <Phone size={14} /> En cas d'urgence, appelez le <b>15</b> : la messagerie n'est pas lue en continu.
                </p>
              )}
              <form className="composer" onSubmit={envoyer}>
                <div className="input-wrap">
                  <textarea className="input" rows={2} placeholder={placeholder.message} value={texte} maxLength={MAX}
                    onChange={(e) => setTexte(e.target.value)} aria-label="Votre message"
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) envoyer(e); }} />
                </div>
                <button className="btn btn-primary" aria-label="Envoyer" disabled={envoi || !texte.trim()}><Send size={18} /></button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
