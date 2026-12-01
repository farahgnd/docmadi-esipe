/**
 * SESSION
 * Après POST /api/auth/login, on garde le jeton, le rôle et le nom en sessionStorage
 * (effacés à la fermeture de l'onglet). Le rôle vient de l'API : "patient" | "soignant" | "admin".
 * Le jeton expire au bout de 15 min (UC55) : passé ce délai, getRole() renvoie null.
 */
const KEY = "docmadi_session";

export const HOME_BY_ROLE = {
  patient: "/patient/accueil",
  soignant: "/soignant/patients",
  admin: "/admin/tableau-de-bord",
};

export const ROLE_LABEL = { patient: "Patient", soignant: "Soignant", admin: "Administrateur" };

function read() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (!s || !s.token || !s.expiresAt || Date.now() >= s.expiresAt) return null;
    return s;
  } catch {
    return null;
  }
}

export function getRole() {
  return read()?.role ?? null;
}
export function getToken() {
  return read()?.token ?? null;
}
export function getUser() {
  return read()?.utilisateur ?? null;
}

/** data = réponse de POST /api/auth/login : { token, role, expiresIn, utilisateur } */
export function login(data) {
  const session = {
    token: data.token,
    role: data.role,
    utilisateur: data.utilisateur,
    expiresAt: Date.now() + data.expiresIn * 1000,
  };
  try { sessionStorage.setItem(KEY, JSON.stringify(session)); } catch {}
}

export function logout() {
  try { sessionStorage.removeItem(KEY); } catch {}
}
