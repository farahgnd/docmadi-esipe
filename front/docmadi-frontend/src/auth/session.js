/**
 * SESSION (maquette)
 * Le rôle est gardé en sessionStorage pour la démo.
 * API : remplacer login()/logout() par les appels POST /api/auth/login et /api/auth/logout
 * (le back-end renvoie le rôle : "patient" | "soignant" | "admin").
 */
const KEY = "docmadi_role";

export const HOME_BY_ROLE = {
  patient: "/patient/accueil",
  soignant: "/soignant/patients",
  admin: "/admin/tableau-de-bord",
};

export const ROLE_LABEL = { patient: "Patient", soignant: "Soignant", admin: "Administrateur" };

export function getRole() {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}
export function login(role) {
  try { sessionStorage.setItem(KEY, role); } catch {}
}
export function logout() {
  try { sessionStorage.removeItem(KEY); } catch {}
}
