import { ShieldCheck, Timer, Lock, DatabaseBackup, Save, Smartphone } from "lucide-react";
import { PageHeader, Card, Toggle } from "../../components/Ui.jsx";
import { Field } from "../../components/Field.jsx";

/**
 * PARAMÈTRES DE SÉCURITÉ (UC54 chiffrement/sauvegarde, UC55 déconnexion auto)
 * DONNÉES : GET/PUT /api/admin/securite
 *   -> { delaiInactivite, deuxFAObligatoire, longueurMinMdp, expirationMdpJours, tentativesMax, frequenceSauvegarde }
 */
export default function Security() {
  return (
    <>
      <PageHeader icon={ShieldCheck} title="Sécurité" subtitle="Règles d'accès et protection des données de santé." />
      <form onSubmit={(e) => e.preventDefault()}>
        <div className="grid-2">
          <Card icon={Timer} title="Session">
            <Field label="Déconnexion après inactivité (minutes)" icon={Timer} type="number" min="5" max="60" defaultValue="15" />
            <Field label="Tentatives de connexion avant blocage" icon={Lock} type="number" min="3" max="10" defaultValue="5" />
          </Card>
          <Card icon={Lock} title="Mots de passe">
            <Field label="Longueur minimale" icon={Lock} type="number" min="8" defaultValue="12" />
            <Field label="Expiration (jours, 0 = jamais)" icon={Lock} type="number" min="0" defaultValue="0" />
          </Card>
        </div>
        <div style={{ height: 16 }} />
        <Card icon={Smartphone} title="Double authentification">
          <Toggle label="Obligatoire pour les soignants" defaultChecked />
          <Toggle label="Obligatoire pour les administrateurs" defaultChecked />
          <Toggle label="Proposée aux patients" hint="Code par e-mail ou SMS." defaultChecked />
        </Card>
        <div style={{ height: 16 }} />
        <Card icon={DatabaseBackup} title="Sauvegardes (HDS)">
          <Toggle label="Sauvegarde chiffrée quotidienne" hint="Données chiffrées au repos et en transit." defaultChecked />
          {/* DONNÉES : date et statut de la dernière sauvegarde */}
          <p className="hint" style={{ marginTop: 8 }}>Dernière sauvegarde : —</p>
        </Card>
        <div style={{ height: 16 }} />
        <button className="btn btn-primary"><Save size={18} /> Enregistrer</button>
      </form>
    </>
  );
}
