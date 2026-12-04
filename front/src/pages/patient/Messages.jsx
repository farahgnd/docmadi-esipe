import { MessageCircle } from "lucide-react";
import { PageHeader } from "../../components/Ui.jsx";
import Messagerie from "../../components/Messagerie.jsx";

/**
 * MESSAGERIE (UC18) – questions à l'équipe soignante
 * API : GET /api/patient/messages, GET /api/patient/messages/:soignantId, POST /api/patient/messages
 * Une conversation par médecin qui suit le patient.
 */
export default function Messages() {
  return (
    <>
      <PageHeader icon={MessageCircle} title="Messagerie" subtitle="Posez une question à votre équipe soignante." />
      <Messagerie
        base="/api/patient/messages"
        champId="soignantId"
        champNom="soignant"
        vide="Aucun médecin ne vous suit encore."
        placeholder={{ recherche: "Rechercher un médecin", message: "Votre question…", premier: "Écrivez votre question ci-dessous." }}
      />
    </>
  );
}
