import { MessageCircle } from "lucide-react";
import { PageHeader } from "../../components/Ui.jsx";
import Messagerie from "../../components/Messagerie.jsx";

/**
 * MESSAGERIE SOIGNANT (UC37) – répondre aux questions des patients
 * API : GET /api/soignant/messages?q=, GET /api/soignant/messages/:patientId, POST /api/soignant/messages
 * Conversations commencées uniquement, non lues d'abord.
 */
export default function CaregiverMessages() {
  return (
    <>
      <PageHeader icon={MessageCircle} title="Messagerie" subtitle="Questions de vos patients." />
      <Messagerie
        base="/api/soignant/messages"
        champId="patientId"
        champNom="patient"
        rechercheServeur
        vide="Les questions de vos patients s'afficheront ici."
        placeholder={{ recherche: "Rechercher un patient", message: "Votre réponse…", premier: "Écrivez votre réponse ci-dessous." }}
      />
    </>
  );
}
