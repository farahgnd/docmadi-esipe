import { Navigate, Outlet } from "react-router-dom";
import { getRole, HOME_BY_ROLE } from "./session.js";

/**
 * Garde d'accès : redirige vers /connexion si personne n'est connecté,
 * ou vers l'espace du bon rôle si l'utilisateur n'a pas les droits.
 */
export default function RequireRole({ role }) {
  const current = getRole();
  if (!current) return <Navigate to="/connexion" replace />;
  if (current !== role) return <Navigate to={HOME_BY_ROLE[current]} replace />;
  return <Outlet />;
}
