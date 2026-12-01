/**
 * CLIENT API
 * Toutes les pages appellent l'API via apiFetch(). L'adresse de l'API vient de VITE_API_URL
 * (fichier .env du Front), sinon http://localhost:3000 pour le développement.
 */
import { getToken, logout } from "../auth/session.js";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * apiFetch("/api/auth/me") ou apiFetch("/api/auth/login", { method: "POST", body: { ... } })
 * Ajoute le jeton de session, envoie et lit du JSON. Une réponse 401 sur une route protégée
 * ferme la session et renvoie vers la connexion.
 */
export async function apiFetch(path, { method = "GET", body, auth = true } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = auth ? getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Serveur injoignable. Vérifiez votre connexion et réessayez.");
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 && auth && token) {
      logout();
      window.location.assign("/connexion?expire=1");
    }
    throw new ApiError(res.status, data?.error || "Une erreur est survenue.");
  }
  return data;
}
