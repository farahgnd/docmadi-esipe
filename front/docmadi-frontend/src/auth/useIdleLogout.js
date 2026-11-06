import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { logout } from "./session.js";

/**
 * UC55 – Déconnexion automatique après inactivité.
 * Délai par défaut : 15 min (paramétrable par l'admin, voir /admin/securite).
 */
export default function useIdleLogout(minutes = 15) {
  const navigate = useNavigate();
  const timer = useRef();

  useEffect(() => {
    const reset = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        logout();
        navigate("/connexion?expire=1", { replace: true });
      }, minutes * 60 * 1000);
    };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer.current);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes, navigate]);
}
