import { MessageCircle, Send, Search, MessagesSquare } from "lucide-react";
import { PageHeader, EmptyState } from "../../components/Ui.jsx";

/**
 * MESSAGERIE SOIGNANT (UC37) – répondre aux questions des patients
 * DONNÉES : GET /api/soignant/messages (conversations triées : non lues d'abord) ; POST /api/soignant/messages
 */
export default function CaregiverMessages() {
  return (
    <>
      <PageHeader icon={MessageCircle} title="Messagerie" subtitle="Questions de vos patients." />
      <div className="chat">
        <div className="chat-list">
          <div className="input-wrap" style={{ marginBottom: 12 }}>
            <Search size={18} className="icon" />
            <input className="input" placeholder="Rechercher un patient" />
          </div>
          {/* DONNÉES : liste des conversations (badge non lu) */}
          <EmptyState icon={MessagesSquare} title="Aucune conversation" />
        </div>
        <div className="chat-room">
          <div className="messages">
            <EmptyState icon={MessageCircle} title="Sélectionnez une conversation" />
          </div>
          <form className="composer" onSubmit={(e) => e.preventDefault()}>
            <div className="input-wrap">
              <input className="input" placeholder="Votre réponse…" />
            </div>
            <button className="btn btn-primary" aria-label="Envoyer"><Send size={18} /></button>
          </form>
        </div>
      </div>
    </>
  );
}
