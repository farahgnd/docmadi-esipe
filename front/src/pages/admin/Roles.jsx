import { KeyRound, Save, Check, X } from "lucide-react";
import { PageHeader, Card, Table } from "../../components/Ui.jsx";

/**
 * RÔLES ET DROITS (UC45)
 * DONNÉES : GET/PUT /api/admin/roles -> matrice { permission: { patient, soignant, admin } }
 * Valeurs par défaut ci-dessous = proposition à valider avec l'équipe.
 */
const ROLES = ["Patient", "Soignant", "Admin"];
const PERMS = [
  ["Saisir ses symptômes et mesures", [1, 0, 0]],
  ["Voir ses propres données", [1, 0, 0]],
  ["Voir les données de ses patients", [0, 1, 0]],
  ["Inviter un patient", [0, 1, 0]],
  ["Traiter les alertes", [0, 1, 0]],
  ["Adapter une posologie", [0, 1, 0]],
  ["Envoyer / répondre aux messages", [1, 1, 0]],
  ["Publier des contenus et quiz", [0, 1, 1]],
  ["Gérer les comptes et rôles", [0, 0, 1]],
  ["Consulter les journaux d'accès", [0, 0, 1]],
  ["Voir les statistiques globales", [0, 0, 1]],
];

export default function Roles() {
  return (
    <>
      <PageHeader icon={KeyRound} title="Rôles et droits" subtitle="Qui peut faire quoi sur la plateforme." />
      <Card>
        <Table head={["Permission", ...ROLES]}>
          {PERMS.map(([label, vals]) => (
            <tr key={label}>
              <td>{label}</td>
              {vals.map((v, i) => (
                <td key={i}>
                  <label className="perm">
                    <input type="checkbox" defaultChecked={!!v} aria-label={`${label} – ${ROLES[i]}`} />
                    {v ? <Check size={16} className="icon" /> : <X size={16} className="muted" />}
                  </label>
                </td>
              ))}
            </tr>
          ))}
        </Table>
        <p className="hint" style={{ marginTop: 12 }}>
          Principe du moindre privilège : un administrateur n'a pas accès aux données médicales des patients.
        </p>
        <button className="btn btn-primary" style={{ marginTop: 8 }}><Save size={18} /> Enregistrer</button>
      </Card>
    </>
  );
}
