import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { HOME_BY_ROLE } from "../auth/session.js";

export default function BackButton({ fallback = "/" }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const historyIndex = window.history.state && window.history.state.idx;
  const canGoBack = typeof historyIndex === "number" && historyIndex > 0;
  const isRoleHome = fallback === "/" && Object.values(HOME_BY_ROLE).includes(pathname);

  if (!canGoBack && (pathname === fallback || isRoleHome)) return null;

  const goBack = () => {
    if (canGoBack) {
      navigate(-1);
      return;
    }

    navigate(fallback, { replace: true });
  };

  return (
    <button type="button" className="btn btn-secondary back-button" onClick={goBack} aria-label="Retour">
      <ArrowLeft size={18} className="icon" />
      <span>Retour</span>
    </button>
  );
}
