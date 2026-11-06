import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LogOut, Menu, X, User } from "lucide-react";
import Logo from "./Logo.jsx";
import { logout } from "../auth/session.js";
import useIdleLogout from "../auth/useIdleLogout.js";

/**
 * Structure commune (menu latéral + contenu) pour patient, soignant et admin.
 * items : [{ to, label, icon }] ou [{ section: "Titre" }] pour un intertitre.
 */
export default function AppShell({ items, roleLabel }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  useIdleLogout(15); // UC55

  const onLogout = () => {
    // DÉCONNEXION : appeler POST /api/auth/logout
    logout();
    navigate("/connexion", { replace: true });
  };

  return (
    <div className="app">
      <header className="topbar">
        <Logo />
        <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Ouvrir le menu">
          <Menu size={26} className="icon" />
        </button>
      </header>

      {open && <div className="backdrop" onClick={() => setOpen(false)} />}

      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Logo />
          <button className="icon-btn mobile-only" onClick={() => setOpen(false)} aria-label="Fermer le menu">
            <X size={22} className="icon" />
          </button>
        </div>

        <nav className="nav">
          {items.map((it, i) =>
            it.section ? (
              <div key={`s${i}`} className="nav-title">{it.section}</div>
            ) : (
              <NavLink key={it.to} to={it.to} onClick={() => setOpen(false)}>
                <it.icon size={20} />
                <span>{it.label}</span>
              </NavLink>
            )
          )}
        </nav>

        <div className="sidebar-foot">
          <div className="user-chip">
            <div className="avatar"><User size={18} /></div>
            <div>
              {/* DONNÉES : nom et prénom de l'utilisateur connecté */}
              <div>Nom Prénom</div>
              <div className="hint">{roleLabel}</div>
            </div>
          </div>
          <button onClick={onLogout} className="btn btn-secondary btn-block">
            <LogOut size={18} className="icon" /> Se déconnecter
          </button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
