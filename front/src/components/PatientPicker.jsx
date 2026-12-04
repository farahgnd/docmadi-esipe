import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { apiFetch } from "../api/client.js";

/**
 * Choix des patients suivis par un médecin (admin, option A).
 * API : GET /api/admin/patients -> [{ id, nom, prenom, nbMedecins }]
 * value : identifiants (nombres) sélectionnés ; onChange(nouvelleListe).
 */
export default function PatientPicker({ value, onChange }) {
  const [patients, setPatients] = useState(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    apiFetch("/api/admin/patients").then(setPatients).catch(() => setPatients([]));
  }, []);

  if (!patients) return <p>Chargement des patients…</p>;
  const choisis = new Set(value);
  const filtre = q.trim().toLowerCase();
  const visibles = patients.filter((p) => !filtre || `${p.prenom} ${p.nom}`.toLowerCase().includes(filtre));
  const tousVisiblesCoches = visibles.length > 0 && visibles.every((p) => choisis.has(p.id));

  const basculer = (id) => onChange(choisis.has(id) ? value.filter((x) => x !== id) : [...value, id]);
  const basculerVisibles = () => {
    const ids = new Set(visibles.map((p) => p.id));
    onChange(tousVisiblesCoches ? value.filter((x) => !ids.has(x)) : [...new Set([...value, ...ids])]);
  };

  return (
    <div className="field">
      <label>Patients suivis · {value.length} sélectionné(s) sur {patients.length}</label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <div className="input-wrap" style={{ flex: 1, minWidth: 200 }}>
          <Search size={18} className="icon" />
          <input className="input" placeholder="Filtrer par nom" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer les patients" />
        </div>
        <button type="button" className="btn btn-secondary" onClick={basculerVisibles} disabled={!visibles.length}>
          <Users size={18} className="icon" /> {tousVisiblesCoches ? "Tout décocher" : filtre ? "Cocher la sélection" : "Tout cocher"}
        </button>
      </div>
      <div className="checks" style={{ maxHeight: 260, overflowY: "auto" }}>
        {visibles.map((p) => (
          <label key={p.id} className="chip" title={`${p.nbMedecins} médecin(s)`}>
            <input type="checkbox" checked={choisis.has(p.id)} onChange={() => basculer(p.id)} /> {p.prenom} {p.nom}
          </label>
        ))}
        {!visibles.length && <span className="hint">Aucun patient ne correspond.</span>}
      </div>
      <span className="hint">Le médecin voit aussitôt ces patients, leurs dossiers et leurs alertes. Un patient garde au moins 1 médecin et 5 au plus.</span>
    </div>
  );
}
