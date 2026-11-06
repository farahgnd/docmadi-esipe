import { MessageCircle, Send, Search, MessagesSquare } from "lucide-react";
import { PageHeader, EmptyState } from "../../components/Ui.jsx";

/**
 * MESSAGERIE (UC18) – questions à l'équipe soignante
 * DONNÉES : GET /api/messages (conversations) ; POST /api/messages (envoi)
 */
export default function Messages() {
  return (
    <>
      <PageHeader icon={MessageCircle} title="Messagerie" subtitle="Posez une question à votre équipe soignante." />
      <div className="chat">
        <div className="chat-list">
          <div className="input-wrap" style={{ marginBottom: 12 }}>
            <Search size={18} className="icon" />
            <input className="input" placeholder="Rechercher" />
          </div>
          {/* DONNÉES : liste des conversations */}
          <EmptyState icon={MessagesSquare} title="Aucune conversation" />
        </div>
        <div className="chat-room">
          <div className="messages">
            {/* DONNÉES : messages de la conversation sélectionnée */}
            <EmptyState icon={MessageCircle} title="Aucun message" text="Écrivez votre question ci-dessous." />
          </div>
          <form className="composer" onSubmit={(e) => e.preventDefault()}>
            <div className="input-wrap">
              <input className="input" placeholder="Votre message…" />
            </div>
            <button className="btn btn-primary" aria-label="Envoyer"><Send size={18} /></button>
          </form>
        </div>
      </div>
    </>
  );
}
